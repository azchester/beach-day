"""Stage approved FLUX 3 weights and run the offline worker on a bundled fictional character."""

import hashlib
import io
import json
import os
from pathlib import Path
import re
import resource
import shutil
import subprocess
import sys
import time
from urllib.request import urlopen


FLUX_REPO = "black-forest-labs/flux-3-image-klein"
PUP_REPO = "black-forest-labs/flux-3-image-klein-pup"
TOKEN_PARAMETER = "/snapdly/rehearsal/flux3-hf-token"
U2NET_URL = "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net.onnx"
U2NET_SHA256 = "8d10d2f3bb75ae3b6d527c77944fc5e7dcd94b29809d47a739a7a728a912b491"
RENDER_TIMEOUT = 165


def download_models(model_root):
    import boto3
    from huggingface_hub import HfApi, snapshot_download

    token = boto3.client("ssm", region_name="us-east-1").get_parameter(
        Name=TOKEN_PARAMETER, WithDecryption=True
    )["Parameter"]["Value"]
    api = HfApi()
    flux_revision = api.model_info(FLUX_REPO, token=token).sha
    pup_revision = api.model_info(PUP_REPO, token=False).sha
    snapshot_download(
        FLUX_REPO,
        revision=flux_revision,
        local_dir=model_root / "flux3",
        ignore_patterns=["model.safetensors", "transformer/*.safetensors", "variants/nvfp4/*"],
        token=token,
        max_workers=4,
    )
    del token
    snapshot_download(PUP_REPO, revision=pup_revision, local_dir=model_root / "flux3-pup", token=False)
    required_files = (
        "flux3/modular_model_index.json",
        "flux3/transformer/config.json",
        "flux3/variants/fp8r/model.safetensors",
        "flux3-pup/model.safetensors",
    )
    for name in required_files:
        if not (model_root / name).is_file():
            print(f"FLUX 3 missing staged asset: {name}", flush=True)
            raise FileNotFoundError(name)

    foreground_file = model_root / "u2net.onnx"
    with urlopen(U2NET_URL, timeout=90) as response, foreground_file.open("wb") as output:
        shutil.copyfileobj(response, output)
    with foreground_file.open("rb") as foreground:
        if hashlib.file_digest(foreground, "sha256").hexdigest() != U2NET_SHA256:
            raise RuntimeError("U2-Net checksum mismatch.")
    return {"flux3Revision": flux_revision, "upsamplerRevision": pup_revision}


def stage(model_root, runtime_path):
    import boto3

    revisions = download_models(model_root)
    (model_root / "revisions.json").write_text(json.dumps(revisions), encoding="utf-8")
    bucket = os.environ["SNAPDLY_REHEARSAL_BUCKET"]
    prefix = os.environ["SNAPDLY_WEIGHTS_PREFIX"]
    s3 = boto3.client("s3", region_name="us-east-1")
    for path in sorted(model_root.rglob("*")):
        relative = path.relative_to(model_root)
        if path.is_file() and not path.is_symlink() and ".cache" not in relative.parts and relative.parts[0] != "hf":
            s3.upload_file(str(path), bucket, f"{prefix}/{relative.as_posix()}")
    s3.upload_file(str(runtime_path), bucket, f"{prefix}/runtime.tar")
    print("FLUX 3 model and runtime artifacts staged in private S3.", flush=True)


def rehearse(bundle, model_root):
    from PIL import Image, ImageOps

    # This file is bundled with the test harness. The job accepts no user image input.
    with Image.open(bundle / "kid.png") as fixture:
        fixture = ImageOps.contain(fixture.convert("RGBA"), (512, 512))
        backdrop = Image.new("RGB", fixture.size, "#fff8ee")
        backdrop.paste(fixture, mask=fixture.getchannel("A"))
        source = io.BytesIO()
        backdrop.save(source, format="JPEG")

    offline_env = {
        "PATH": os.environ["PATH"],
        "HF_HOME": str(model_root / "hf"),
        "HF_HUB_OFFLINE": "1",
        "TRANSFORMERS_OFFLINE": "1",
        "PYTHONDONTWRITEBYTECODE": "1",
    }
    for name in ("HOME", "PYTHONPATH", "LD_LIBRARY_PATH", "CUDA_VISIBLE_DEVICES", "NVIDIA_VISIBLE_DEVICES"):
        if name in os.environ:
            offline_env[name] = os.environ[name]
    started = time.monotonic()
    rendered = subprocess.run(
        [sys.executable, bundle / "diffusers-avatar.py", "--backend", "flux3", "--device", "cuda",
         "--model", model_root / "flux3", "--prompt-upsampler", model_root / "flux3-pup",
         "--foreground-onnx", model_root / "u2net.onnx"],
        input=source.getvalue(), capture_output=True, env=offline_env, timeout=RENDER_TIMEOUT, check=True,
    )
    with Image.open(io.BytesIO(rendered.stdout)) as result:
        if result.format != "PNG" or result.mode != "RGBA" or result.size != (512, 512):
            raise RuntimeError("Unexpected preview format.")
        low, high = result.getchannel("A").getextrema()
        if low != 0 or high < 192:
            raise RuntimeError("The rendered preview lacks usable foreground or transparency.")
    return {"width": 512, "height": 512, "renderMs": round((time.monotonic() - started) * 1000)}


def main():
    os.umask(0o077)
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    bundle = Path(__file__).resolve().parent
    step = "model staging"
    try:
        if sys.argv[1:] == ["stage"]:
            model_root = Path("/opt/ml/flux3-weights")
            model_root.mkdir(mode=0o700)
            os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
            os.environ["HF_XET_CHUNK_CACHE_SIZE_BYTES"] = "0"
            os.environ["HF_HOME"] = str(model_root / "hf")
            stage(model_root, Path("/opt/ml/flux3-runtime.tar"))
            return
        if sys.argv[1:]:
            raise ValueError("Unexpected rehearsal argument.")
        model_root = Path("/opt/ml/input/data/weights")
        revisions = json.loads((model_root / "revisions.json").read_text())
        step = "offline synthetic render"
        metrics = rehearse(bundle, model_root)
    except Exception as error:
        # Provider and worker exception contents can contain credentials or private payloads.
        diagnosis = type(error).__name__
        if isinstance(error, ModuleNotFoundError) and re.fullmatch(r"[a-zA-Z0-9_.]+", error.name or ""):
            diagnosis += f": {error.name}"
        if isinstance(error, subprocess.CalledProcessError):
            diagnosis += f": exit {error.returncode}"
            classes = re.findall(rb"(?m)^([A-Za-z0-9_.]+(?:Error|Exception)):", error.stderr or b"")
            if classes:
                diagnosis += f": {classes[-1].decode('ascii')}"
            modules = re.findall(rb"ModuleNotFoundError: No module named '([A-Za-z0-9_.]+)'", error.stderr or b"")
            if modules:
                diagnosis += f": {modules[-1].decode('ascii')}"
            validation = re.findall(rb"(?m)^diffusers-avatar.py: error: (FLUX [A-Za-z0-9 ._-]+)\.?$", error.stderr or b"")
            if validation:
                diagnosis += f": {validation[-1].decode('ascii')}"
        raise SystemExit(f"FLUX 3 rehearsal failed during {step} ({diagnosis}).") from None
    receipt = {"model": FLUX_REPO, **revisions, **metrics}
    (Path("/opt/ml/model") / "rehearsal.json").write_text(json.dumps(receipt), encoding="utf-8")
    print(json.dumps(receipt), flush=True)


if __name__ == "__main__":
    main()
