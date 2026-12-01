"""Optional local image-to-image worker. Reads a JPEG from stdin and emits a transparent PNG."""

import argparse
import io
import os
from pathlib import Path
import secrets
import sys

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"

from PIL import Image, ImageFilter, ImageOps
from diffusers import AutoPipelineForImage2Image
import torch
from torchvision.models.segmentation import deeplabv3_resnet50
from torchvision.transforms import Compose, Normalize, ToTensor


PROMPT = (
    "A single front-facing child with a gentle smile, the facial features, skin tone "
    "and hair of the reference child, in comfortable beach clothes and sneakers. "
    "Simple full-body preschool game character, hand-painted flat shapes with strong outlines, "
    "shoes and hair fully visible, centered with clear margins, plain solid background."
)
NORMALIZE = Compose([
    ToTensor(),
    Normalize(mean=(0.485, 0.456, 0.406), std=(0.229, 0.224, 0.225)),
])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--person-weights", type=Path, required=True)
    parser.add_argument("--device", choices=["cpu", "mps", "cuda"], default="cpu")
    args = parser.parse_args()

    if not args.model.is_dir() or not args.person_weights.is_file():
        parser.error("An approved local Diffusers model directory and local foreground weights are required.")

    image = Image.open(io.BytesIO(sys.stdin.buffer.read(2 * 1024 * 1024 + 1)))
    if image.format != "JPEG" or max(image.size) > 1024:
        raise ValueError("Expected a normalized JPEG.")
    image = ImageOps.pad(image.convert("RGB"), (512, 512), color="#fff8ee")

    dtype = torch.float32 if args.device == "cpu" else torch.float16
    pipeline = AutoPipelineForImage2Image.from_pretrained(
        str(args.model.resolve()), local_files_only=True, torch_dtype=dtype, use_safetensors=True
    ).to(args.device)
    pipeline.set_progress_bar_config(disable=True)
    generator = torch.Generator(device="cpu").manual_seed(secrets.randbits(32))

    with torch.inference_mode():
        drawing = pipeline(
            prompt=PROMPT, image=image, strength=0.58, num_inference_steps=24, generator=generator
        ).images[0].convert("RGB")
    del pipeline

    segmenter = deeplabv3_resnet50(weights=None, weights_backbone=None, num_classes=21, aux_loss=True)
    segmenter.load_state_dict(torch.load(args.person_weights, map_location="cpu", weights_only=True))
    segmenter.eval()
    with torch.inference_mode():
        classes = segmenter(NORMALIZE(drawing).unsqueeze(0))["out"][0].argmax(0)
    mask = Image.frombytes("L", drawing.size, ((classes == 15).to(torch.uint8) * 255).numpy().tobytes())
    bounds = mask.getbbox()
    if bounds is None or mask.histogram()[255] < drawing.width * drawing.height * 0.08:
        raise RuntimeError("No usable subject silhouette.")
    drawing.putalpha(mask.filter(ImageFilter.GaussianBlur(radius=1.2)))
    drawing.thumbnail((512, 512))
    drawing.save(sys.stdout.buffer, format="PNG")


if __name__ == "__main__":
    main()
