#!/usr/bin/env bash
# Exercise only synthetic input on an acceptance instance with the prepared image.
set -euo pipefail
unit=snapdly-model.service
systemctl is-active --quiet "$unit"
test "$(wc -l < /proc/swaps)" -eq 1
test "$(findmnt -no FSTYPE /run)" = tmpfs
test "$(systemctl show -p StandardOutput --value "$unit")" = null
test "$(systemctl show -p StandardError --value "$unit")" = null
test "$(systemctl show -p LimitCORE --value "$unit")" = 0
ss -ltnH 'sport = :11434' | awk 'END { exit !(NR == 1 && $4 == "127.0.0.1:11434") }'
model_tag=$(cat /etc/snapdly/model.tag)
receipt_dir=$(mktemp -d /run/snapdly-acceptance.XXXXXXXX)
trap 'rm -rf -- "$receipt_dir"' EXIT
python3 - "$model_tag" <<'PY' | curl --silent --show-error --fail --max-time 180 --json @- http://127.0.0.1:11434/api/generate > "$receipt_dir/reply"
import json, sys, uuid
print(json.dumps({"model": sys.argv[1], "prompt": f"Synthetic service check {uuid.uuid4()}. Reply OK.",
                  "stream": False, "keep_alive": 0, "options": {"num_predict": 12}}))
PY
python3 - "$receipt_dir/reply" <<'PY'
import json, sys
with open(sys.argv[1]) as f:
    result = json.load(f)
if result.get("done") is not True or not isinstance(result.get("response"), str):
    raise SystemExit("Local generation did not complete")
PY
echo 'Synthetic generation passed on loopback with swap, core dumps and model stdout/stderr disabled.'
