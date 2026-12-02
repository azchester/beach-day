#!/usr/bin/env bash
# Entrypoint for the short-lived SageMaker job.
set -euo pipefail
umask 077
source_dir=/opt/ml/input/data/rehearsal
run_dir=$(mktemp -d /tmp/snapdly-rehearsal.XXXXXXXX)
cp "$source_dir/rehearse-flux3.py" "$source_dir/diffusers-avatar.py" "$run_dir/"
base64 -d "$source_dir/kid.png.b64" > "$run_dir/kid.png"
mkdir -p /opt/ml/model
if [[ ${1:-} == stage ]]; then
  python3 -m venv "$run_dir/venv"
  "$run_dir/venv/bin/python" -m pip install --disable-pip-version-check --no-cache-dir --quiet \
    --index-url https://download.pytorch.org/whl/cu130 torch==2.12.1 torchvision==0.27.1
  "$run_dir/venv/bin/python" -m pip install --disable-pip-version-check --no-cache-dir --quiet \
    -r "$source_dir/requirements-flux3.txt" boto3==1.44.17
  tar -cf /opt/ml/flux3-runtime.tar -C "$run_dir/venv/lib/python3.12/site-packages" .
  exec "$run_dir/venv/bin/python" "$run_dir/rehearse-flux3.py" stage
fi
mkdir "$run_dir/deps"
tar -xf /opt/ml/input/data/weights/runtime.tar -C "$run_dir/deps"
export PYTHONPATH="$run_dir/deps"
python3 - <<'PY'
import onnxruntime
import torch
import torchvision
from diffusers import BFLQuantizationConfig, Flux3Transformer2DModel
from diffusers.modular_pipelines import Flux3DistilledAutoBlocks
from diffusers.modular_pipelines.flux3.prompt_upsampler import prepare_references, upsample_prompt
from transformers import AutoProcessor, Qwen3_5ForConditionalGeneration

assert torch.cuda.is_available()
assert torch.cuda.get_device_capability() >= (8, 9)
print("FLUX 3 CUDA runtime and renderer imports passed.", flush=True)
PY
exec python3 "$run_dir/rehearse-flux3.py"
