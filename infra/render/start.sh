#!/bin/bash
set -euo pipefail
umask 077
ulimit -c 0
cd /opt/snapdly

# Render supplies the initial environment to the supervisor. Each child gets
# only its role's variables. In particular, SSH private keys never enter argv.
while IFS= read -r name; do export -n "$name"; done < <(compgen -e)
export PATH=/usr/local/bin:/usr/bin:/bin
fail() { echo "$1" >&2; exit 1; }

public_port=${PORT:-10000}
valid_port() { [[ $1 =~ ^[1-9][0-9]{0,4}$ ]] && (( $1 <= 65535 )); }
valid_port "$public_port" && (( public_port >= 1024 )) || fail "Invalid Render service port."
case "$public_port" in 8766|8770|8771) fail "Render service port conflicts with a private listener." ;; esac

for name in SNAPDLY_ORIGIN SNAPDLY_ACCOUNT_MAIL_KEY SNAPDLY_REMOVAL_ID SNAPDLY_REMOVAL_READ_TOKEN SNAPDLY_MAIL_TOKEN; do
    [[ -n ${!name:-} ]] || fail "Configure $name before starting the pilot."
done
for name in SNAPDLY_REMOVAL_WRITE_TOKEN SNAPDLY_BACKUP_KEY SNAPDLY_RELAY_UPSTREAM_TOKEN MAIL_PREVIEW_DIR SMTP_URL; do
    [[ -z ${!name:-} ]] || fail "$name does not belong in the public service."
done

[[ ${NODE_ENV:-production} == production && ${SNAPDLY_PILOT:-1} == 1 && ${SNAPDLY_SYNTHETIC:-0} == 0 ]] || fail "Production pilot mode is required."
[[ ${SNAPDLY_AVATARS:-off} == off && ${SNAPDLY_CONSENT_METHOD:-signed-form} == signed-form ]] || fail "This service requires default avatars and signed-form consent."
[[ ${SNAPDLY_DB:-/var/data/households.sqlite} == /var/data/households.sqlite ]] || fail "Use the mounted household database."
[[ ${SNAPDLY_MAIL_ORIGIN:-http://127.0.0.1:8770} == http://127.0.0.1:8770 && ${SNAPDLY_REMOVAL_ORIGIN:-http://127.0.0.1:8771} == http://127.0.0.1:8771 ]] || fail "Use the private SSH forwards for mail and removals."

as_user() {
    local user=$1
    shift
    exec setpriv --reuid="$user" --regid="$user" --clear-groups --no-new-privs -- "$@"
}
as_app() {
    export NODE_ENV=production SNAPDLY_PILOT=1 SNAPDLY_AVATARS=off SNAPDLY_CONSENT_METHOD=signed-form
    export HOST=127.0.0.1 PORT=8766 SNAPDLY_DB=/var/data/households.sqlite
    export SNAPDLY_MAIL_ORIGIN=http://127.0.0.1:8770 SNAPDLY_REMOVAL_ORIGIN=http://127.0.0.1:8771
    export SNAPDLY_ORIGIN SNAPDLY_MAIL_TOKEN SNAPDLY_ACCOUNT_MAIL_KEY SNAPDLY_REMOVAL_ID SNAPDLY_REMOVAL_READ_TOKEN
    as_user snapdly "$@"
}
(as_app node infra/pilot-host/check.js app)

mountpoint -q /var/data || fail "Mount the persistent disk at /var/data."
chown snapdly:snapdly /var/data
chmod 0700 /var/data
install -d -m 0755 -o root -g root /run/snapdly
install -d -m 0700 -o www-data -g www-data /run/snapdly/proxy
sed "s/@PORT@/$public_port/g" infra/render/nginx.conf.template > /run/snapdly/nginx.conf
chmod 0644 /run/snapdly/nginx.conf

children=()
probe_pid=""
stop() {
    trap - EXIT TERM INT
    local pids=("${children[@]}")
    if [[ -n $probe_pid ]]; then pids+=("$probe_pid"); fi
    if (( ${#pids[@]} )); then
        kill -TERM "${pids[@]}" 2>/dev/null || true
        wait "${pids[@]}" 2>/dev/null || true
    fi
}
trap stop EXIT
trap 'exit 0' TERM INT

start_tunnel() {
    local role=$1 local_port=$2 user=$3
    local prefix="SNAPDLY_${role}_SSH_" host login port name
    for name in HOST USER PRIVATE_KEY KNOWN_HOSTS; do
        local variable="${prefix}${name}"
        [[ -n ${!variable:-} ]] || fail "Configure $variable before starting the pilot."
    done
    local host_var="${prefix}HOST" user_var="${prefix}USER" port_var="${prefix}PORT"
    local key_var="${prefix}PRIVATE_KEY" known_var="${prefix}KNOWN_HOSTS"
    host=${!host_var} login=${!user_var} port=${!port_var:-22}
    [[ $host =~ ^[a-zA-Z0-9][a-zA-Z0-9.:-]*$ && $login =~ ^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$ ]] || fail "Invalid $role SSH destination."
    valid_port "$port" || fail "Invalid $role SSH port."
    local directory="/run/snapdly/$user"
    install -d -m 0750 -o root -g "$user" "$directory"
    printf '%s\n' "${!key_var}" > "$directory/identity"
    printf '%s\n' "${!known_var}" > "$directory/known_hosts"
    chown "$user:$user" "$directory/identity"
    chmod 0400 "$directory/identity"
    chown "root:$user" "$directory/known_hosts"
    chmod 0440 "$directory/known_hosts"
    unset "$key_var" "$known_var"
    as_user "$user" ssh -N -T -F /dev/null -p "$port" -l "$login" -i "$directory/identity" \
        -o "UserKnownHostsFile=$directory/known_hosts" -o GlobalKnownHostsFile=/dev/null \
        -o StrictHostKeyChecking=yes -o UpdateHostKeys=no -o IdentitiesOnly=yes -o BatchMode=yes \
        -o ExitOnForwardFailure=yes -o ConnectTimeout=8 -o ServerAliveInterval=10 -o ServerAliveCountMax=3 \
        -L "127.0.0.1:$local_port:127.0.0.1:$local_port" -- "$host" &
    children+=("$!")
}

wait_ready() {
    as_app node infra/render/readiness.js "$1" &
    probe_pid=$!
    wait "$probe_pid"
    probe_pid=""
}

start_tunnel MAIL 8770 mail-tunnel
start_tunnel REMOVAL 8771 removal-tunnel
wait_ready upstreams
as_app node server/index.js &
children+=("$!")
wait_ready app
as_user www-data /usr/sbin/nginx -e /dev/null -p /run/snapdly/proxy -c /run/snapdly/nginx.conf -g 'daemon off;' &
children+=("$!")

# Any unexpected process exit invalidates this instance. Render restarts it.
wait -n "${children[@]}" || true
fail "A supervised pilot process exited."
