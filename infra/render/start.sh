#!/bin/bash
set -euo pipefail
umask 077
ulimit -c 0
cd /opt/snapdly

# Render supplies the initial environment to the supervisor. Each child gets
# only its role's variables. The proxy does not receive mail credentials.
while IFS= read -r name; do export -n "$name"; done < <(compgen -e)
export PATH=/usr/local/bin:/usr/bin:/bin
fail() { echo "$1" >&2; exit 1; }

public_port=${PORT:-10000}
valid_port() { [[ $1 =~ ^[1-9][0-9]{0,4}$ ]] && (( $1 <= 65535 )); }
valid_port "$public_port" && (( public_port >= 1024 )) || fail "Invalid Render service port."
[[ $public_port != 8766 ]] || fail "Render service port conflicts with the app listener."

for name in SNAPDLY_ORIGIN SNAPDLY_ACCOUNT_MAIL_KEY RESEND_API_KEY; do
    [[ -n ${!name:-} ]] || fail "Configure $name before starting the pilot."
done

as_user() {
    local user=$1
    shift
    exec setpriv --reuid="$user" --regid="$user" --clear-groups --no-new-privs -- "$@"
}
as_app() {
    export NODE_ENV=production SNAPDLY_PILOT=1 SNAPDLY_AVATARS=off SNAPDLY_CONSENT_METHOD=signed-form
    export HOST=127.0.0.1 PORT=8766 SNAPDLY_DB=/var/data/households.sqlite SNAPDLY_LOCAL_REMOVALS=1
    export SNAPDLY_RESEND_DATABASE=/var/data/mail-receipts.sqlite
    export SNAPDLY_RESEND_FROM="${SNAPDLY_RESEND_FROM:-Snapdly <pilot@notify.snapdly.com>}"
    export SNAPDLY_ORIGIN SNAPDLY_ACCOUNT_MAIL_KEY RESEND_API_KEY
    as_user snapdly "$@"
}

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

wait_ready() {
    as_app node infra/render/readiness.js &
    probe_pid=$!
    wait "$probe_pid"
    probe_pid=""
}

if [[ ! -e /var/data/mail-receipts.sqlite && ! -e /var/data/households.sqlite ]]; then
    (as_app node services/resend-mail.js initialize)
fi

# Only the application process needs the server-side teaching selector.
serve_app() {
    export SNAPDLY_TUTOR_REMOTE SNAPDLY_BEDROCK_REGION SNAPDLY_BEDROCK_PROJECT_ID SNAPDLY_BEDROCK_MODEL SNAPDLY_BEDROCK_ROLE_ARN
    if [[ -n ${SNAPDLY_BEDROCK_PROJECT_ID:-} && ${SNAPDLY_TUTOR_REMOTE:-on} != off ]]; then
        export AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN
    fi
    as_app node server/index.js
}
serve_app &
children+=("$!")
wait_ready
as_user www-data /usr/sbin/nginx -e /dev/null -p /run/snapdly/proxy -c /run/snapdly/nginx.conf -g 'daemon off;' &
children+=("$!")

# Any unexpected process exit invalidates this instance. Render restarts it.
wait -n "${children[@]}" || true
fail "A supervised pilot process exited."
