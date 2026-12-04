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
[[ $public_port != 8766 && $public_port != 8769 ]] || fail "Render service port conflicts with an internal listener."

for name in SNAPDLY_ORIGIN SNAPDLY_ACCOUNT_MAIL_KEY RESEND_API_KEY; do
    [[ -n ${!name:-} ]] || fail "Configure $name before starting the pilot."
done

as_user() {
    local user=$1
    shift
    exec setpriv --reuid="$user" --regid="$user" --clear-groups --no-new-privs -- "$@"
}
avatar_mode=${SNAPDLY_RENDER_AVATARS:-off}
case "$avatar_mode" in
    off) ;;
    sagemaker|sagemaker-check)
        [[ -n ${SNAPDLY_SAGEMAKER_ENDPOINT:-} && -n ${SNAPDLY_SAGEMAKER_COMPONENT:-} ]] || fail "Configure the SageMaker avatar endpoint."
        if [[ -n ${SNAPDLY_AVATAR_AWS_ACCESS_KEY_ID:-} && -n ${SNAPDLY_AVATAR_AWS_SECRET_ACCESS_KEY:-} ]]; then
            avatar_auth=access-key
        elif [[ -n ${AWS_ROLE_ARN:-} ]]; then
            avatar_auth=oidc
            [[ -n ${AWS_WEB_IDENTITY_TOKEN_FILE:-} ]] || fail "The AWS web identity token is missing."
            (as_user illustrator test -r "$AWS_WEB_IDENTITY_TOKEN_FILE") || fail "The illustrator cannot read its AWS web identity token."
        else
            fail "Configure AWS credentials for the illustrator."
        fi
        SNAPDLY_INFERENCE_TOKEN=$(node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))')
        ;;
    *) fail "Invalid SNAPDLY_RENDER_AVATARS mode." ;;
esac

as_app() {
    export NODE_ENV=production SNAPDLY_PILOT=1 SNAPDLY_AVATARS=off SNAPDLY_CONSENT_METHOD=signed-form
    export HOST=127.0.0.1 PORT=8766 SNAPDLY_DB=/var/data/households.sqlite SNAPDLY_LOCAL_REMOVALS=1
    export SNAPDLY_RESEND_DATABASE=/var/data/mail-receipts.sqlite
    export SNAPDLY_RESEND_FROM="${SNAPDLY_RESEND_FROM:-Snapdly <pilot@notify.snapdly.com>}"
    export SNAPDLY_ORIGIN SNAPDLY_ACCOUNT_MAIL_KEY RESEND_API_KEY
    if [[ $avatar_mode == sagemaker ]]; then
        export SNAPDLY_AVATARS=local SNAPDLY_AVATAR_ORIGIN=http://127.0.0.1:8769
        export SNAPDLY_AVATAR_RENDER_TIMEOUT_MS=2160000 SNAPDLY_INFERENCE_TOKEN
    fi
    as_user snapdly "$@"
}
as_illustrator() {
    export NODE_ENV=production SNAPDLY_IMAGE_BACKEND=sagemaker SNAPDLY_INFERENCE_TOKEN
    export AWS_REGION="${SNAPDLY_AVATAR_AWS_REGION:-us-east-1}" AWS_EC2_METADATA_DISABLED=true
    export SNAPDLY_SAGEMAKER_ENDPOINT SNAPDLY_SAGEMAKER_COMPONENT
    if [[ $avatar_auth == oidc ]]; then
        export AWS_ROLE_ARN AWS_WEB_IDENTITY_TOKEN_FILE
    else
        export AWS_ACCESS_KEY_ID="$SNAPDLY_AVATAR_AWS_ACCESS_KEY_ID"
        export AWS_SECRET_ACCESS_KEY="$SNAPDLY_AVATAR_AWS_SECRET_ACCESS_KEY"
    fi
    as_user illustrator "$@"
}

mountpoint -q /var/data || fail "Mount the persistent disk at /var/data."
chown snapdly:snapdly /var/data
chmod 0700 /var/data
install -d -m 0755 -o root -g root /run/snapdly
# sudo resets the environment. Supply only the settings needed for audited invitations.
install -m 0640 -o root -g snapdly /dev/null /run/snapdly/operator.env
printf '%s\n' NODE_ENV=production SNAPDLY_PILOT=1 SNAPDLY_LOCAL_REMOVALS=1 \
    SNAPDLY_DB=/var/data/households.sqlite SNAPDLY_OPERATOR_AUDIT=/var/data/operator-audit.sqlite \
    SNAPDLY_OPERATOR_POLICY=/etc/snapdly-operator-policy.json "SNAPDLY_ORIGIN=$SNAPDLY_ORIGIN" \
    "SNAPDLY_ACCOUNT_MAIL_KEY=$SNAPDLY_ACCOUNT_MAIL_KEY" > /run/snapdly/operator.env
install -d -m 0700 -o www-data -g www-data /run/snapdly/proxy
sed "s/@PORT@/$public_port/g" infra/render/nginx.conf.template > /run/snapdly/nginx.conf
chmod 0644 /run/snapdly/nginx.conf

children=()
probe_pid=""
rehearsal_pid=""
stop() {
    trap - EXIT TERM INT
    local pids=("${children[@]}")
    if [[ -n $probe_pid ]]; then pids+=("$probe_pid"); fi
    if [[ -n $rehearsal_pid ]]; then pids+=("$rehearsal_pid"); fi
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

if [[ $avatar_mode != off ]]; then
    as_illustrator node services/inference.js &
    children+=("$!")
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
if [[ $avatar_mode == sagemaker-check ]]; then
    as_illustrator node infra/render/check-avatar.js &
    rehearsal_pid=$!
fi
as_user www-data /usr/sbin/nginx -e /dev/null -p /run/snapdly/proxy -c /run/snapdly/nginx.conf -g 'daemon off;' &
children+=("$!")

# Any unexpected process exit invalidates this instance. Render restarts it.
wait -n "${children[@]}" || true
fail "A supervised pilot process exited."
