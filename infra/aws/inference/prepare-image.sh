#!/usr/bin/env bash
# Run as root on a clean Amazon Linux 2023 x86_64 image builder with Python 3.11+.
set -euo pipefail
umask 022
if [[ $# != 5 || $EUID != 0 ]]; then
  echo "Usage (root): prepare-image.sh OLLAMA_LINUX_ARCHIVE ARCHIVE_SHA256 MODEL_CACHE MODEL:TAG MANIFEST_SHA256" >&2
  exit 2
fi
here=$(cd -- "$(dirname -- "$0")" && pwd)
[[ $2 =~ ^[a-f0-9]{64}$ ]] && [[ $(sha256sum < "$1" | cut -d' ' -f1) == "$2" ]] || { echo 'Ollama release checksum failed' >&2; exit 1; }
install -d -m 0755 /opt/snapdly/ollama /etc/snapdly
tar -xf "$1" -C /opt/snapdly/ollama --no-same-owner
test -x /opt/snapdly/ollama/bin/ollama
python3.11 "$here/stage-model.py" "$3" /opt/snapdly/models "$4" "$5"
printf '%s\n' "$4" > /etc/snapdly/model.tag
install -m 0644 "$here/snapdly-model.service" /etc/systemd/system/
# Restrict access before first inference. The stack enables the service after installing the forwarding key.
systemctl disable --now ollama.service 2>/dev/null || true
install -d -m 0755 /etc/systemd/coredump.conf.d
printf '[Coredump]\nStorage=none\nProcessSizeMax=0\n' > /etc/systemd/coredump.conf.d/90-snapdly.conf
if systemctl is-active --quiet kdump.service; then systemctl stop kdump.service; fi
systemctl mask kdump.service
swapoff -a
if findmnt --fstab --types swap --noheadings | read -r _; then
  echo 'Remove persistent swap configuration from the image before capturing it' >&2
  exit 1
fi
systemctl daemon-reload
