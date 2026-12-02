"""Network-isolated SageMaker container for the Snapdly avatar renderer."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import resource
import subprocess
import sys
import tarfile
import tempfile
import threading


MODEL_ROOT = Path("/opt/ml/model")
RENDERER = Path(__file__).with_name("diffusers-avatar.py")
PROBE_TYPE = "application/vnd.snapdly.avatar-probe"
PROBE_BODY = b"ping"
MAX_INPUT = 2 * 1024 * 1024
MAX_OUTPUT = 8 * 1024 * 1024
RENDER_TIMEOUT = 55  # SageMaker real-time invocation has a 60-second deadline.


class AvatarHandler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def setup(self):
        super().setup()
        self.connection.settimeout(10)

    def reply(self, status, content_type="text/plain", body=b""):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.reply(200 if self.path == "/ping" else 404)

    def do_POST(self):
        if self.path != "/invocations":
            return self.reply(404)
        content_type = self.headers.get("Content-Type")
        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return self.reply(400)
        if content_type == PROBE_TYPE:
            if size != len(PROBE_BODY) or self.rfile.read(size) != PROBE_BODY:
                return self.reply(400)
            return self.reply(200, body=b"ready")
        if content_type != "image/jpeg" or not 0 < size <= MAX_INPUT:
            return self.reply(400)
        if not self.server.rendering.acquire(blocking=False):
            return self.reply(503)
        try:
            photo = self.rfile.read(size)
            if len(photo) != size:
                return self.reply(400)
            preview = self.server.render_image(photo)
            if not preview.startswith(b"\x89PNG\r\n\x1a\n") or len(preview) > MAX_OUTPUT:
                return self.reply(500)
            return self.reply(200, "image/png", preview)
        except (OSError, subprocess.SubprocessError):
            return self.reply(500)
        finally:
            self.server.rendering.release()


class AvatarServer(ThreadingHTTPServer):
    # Exception messages and access logs could contain request information.
    def handle_error(self, *_):
        pass

    def __init__(self, address, worker_env):
        self.rendering = threading.Lock()
        self.worker_env = worker_env
        super().__init__(address, AvatarHandler)

    def render_image(self, photo):
        result = subprocess.run(
            [sys.executable, RENDERER, "--backend", "flux3", "--device", "cuda", "--model", MODEL_ROOT / "flux3",
             "--prompt-upsampler", MODEL_ROOT / "flux3-pup", "--foreground-onnx", MODEL_ROOT / "u2net.onnx"],
            input=photo, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=self.worker_env,
            timeout=RENDER_TIMEOUT, check=True,
        )
        return result.stdout


def main():
    os.umask(0o077)
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    if sys.argv[1:] not in ([], ["serve"]):
        raise SystemExit("Unexpected container command.")
    with tempfile.TemporaryDirectory(prefix="snapdly-model-") as runtime:
        # Only pinned packages are extracted here. Photos and outputs stay in memory.
        with tarfile.open(MODEL_ROOT / "runtime.tar") as archive:
            archive.extractall(runtime, filter="data")
        env = {name: os.environ[name] for name in ("PATH", "LD_LIBRARY_PATH", "CUDA_VISIBLE_DEVICES",
               "NVIDIA_VISIBLE_DEVICES") if name in os.environ}
        env.update(PYTHONPATH=runtime, HF_HOME=runtime, HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1",
                   HF_HUB_DISABLE_TELEMETRY="1", PYTHONDONTWRITEBYTECODE="1", TMPDIR=runtime)
        subprocess.run([sys.executable, "-c", "import torch; assert torch.cuda.is_available(); "
                        "assert torch.cuda.get_device_capability() >= (8, 9)"],
                       env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
        with AvatarServer(("0.0.0.0", 8080), env) as server:
            print("Snapdly FLUX avatar container is ready.", flush=True)
            server.serve_forever()


if __name__ == "__main__":
    main()
