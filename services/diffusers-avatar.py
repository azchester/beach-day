"""Optional local image-to-image worker. Reads a JPEG from stdin and emits a transparent PNG."""

import argparse
from contextlib import redirect_stdout
import io
import os
from pathlib import Path
import secrets
import sys

from PIL import Image, ImageFilter, ImageOps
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


def stable_diffusion(image, model, device):
    from diffusers import AutoPipelineForImage2Image

    dtype = torch.float32 if device == "cpu" else torch.float16
    pipeline = AutoPipelineForImage2Image.from_pretrained(
        str(model), local_files_only=True, torch_dtype=dtype, use_safetensors=True
    ).to(device)
    pipeline.set_progress_bar_config(disable=True)
    generator = torch.Generator(device="cpu").manual_seed(secrets.randbits(32))
    with torch.inference_mode():
        return pipeline(
            prompt=PROMPT, image=image, strength=0.58, num_inference_steps=24, generator=generator
        ).images[0]


def flux3(image, model, upsampler):
    from diffusers import BFLQuantizationConfig, Flux3Transformer2DModel
    from diffusers.modular_pipelines import Flux3DistilledAutoBlocks
    from diffusers.modular_pipelines.flux3.prompt_upsampler import prepare_references, upsample_prompt
    from transformers import AutoProcessor, Qwen3_5ForConditionalGeneration

    # Load the two models in sequence so they never share GPU memory.
    processor = AutoProcessor.from_pretrained(str(upsampler), local_files_only=True, trust_remote_code=False)
    caption_model = Qwen3_5ForConditionalGeneration.from_pretrained(
        str(upsampler), local_files_only=True, use_safetensors=True, dtype=torch.bfloat16
    ).to("cuda").eval()
    with torch.inference_mode():
        caption = upsample_prompt(caption_model, processor, PROMPT, prepare_references(image), max_new_tokens=768)
    del caption_model
    torch.cuda.empty_cache()

    blocks = Flux3DistilledAutoBlocks()
    blocks.sub_blocks.pop("prompt_upsampler")
    pipeline = blocks.init_pipeline(str(model))
    transformer = Flux3Transformer2DModel.from_single_file(
        str(model / "variants/fp8r/model.safetensors"),
        config=str(model), subfolder="transformer", local_files_only=True,
        quantization_config=BFLQuantizationConfig(compute_dtype=torch.bfloat16),
        dtype=torch.bfloat16
    )
    pipeline.update_components(transformer=transformer)
    pipeline.load_components(
        pretrained_model_name_or_path=str(model), dtype={"vae": torch.float32, "default": torch.bfloat16},
        local_files_only=True, use_safetensors=True
    )
    pipeline.to("cuda")
    generator = torch.Generator(device="cpu").manual_seed(secrets.randbits(32))
    with torch.inference_mode():
        return pipeline(
            prompt=caption, image=image, height=512, width=512, num_inference_steps=16,
            generator=generator, output="images"
        )[0]


def person_mask(drawing, person_weights):
    segmenter = deeplabv3_resnet50(weights=None, weights_backbone=None, num_classes=21, aux_loss=True)
    segmenter.load_state_dict(torch.load(person_weights, map_location="cpu", weights_only=True))
    segmenter.eval()
    with torch.inference_mode():
        classes = segmenter(NORMALIZE(drawing).unsqueeze(0))["out"][0].argmax(0)
    return Image.frombytes("L", drawing.size, ((classes == 15).to(torch.uint8) * 255).numpy().tobytes())


def foreground_mask(drawing, foreground_onnx):
    import onnxruntime as ort

    ort.disable_telemetry_events()
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    session = ort.InferenceSession(str(foreground_onnx), sess_options=options, providers=["CPUExecutionProvider"])
    canvas = drawing.resize((320, 320), Image.Resampling.LANCZOS)
    pixels = NORMALIZE(canvas).unsqueeze(0).numpy()
    foreground = session.run(None, {session.get_inputs()[0].name: pixels})[0][0, 0]
    mask = Image.fromarray((foreground.clip(0, 1) * 255).astype("uint8"))
    return mask.resize(drawing.size, Image.Resampling.LANCZOS)


def write_preview(drawing, mask):
    if sum(mask.histogram()[128:]) < drawing.width * drawing.height * 0.08:
        raise RuntimeError("No usable subject silhouette.")
    drawing.putalpha(mask.filter(ImageFilter.GaussianBlur(radius=1.2)))
    drawing.thumbnail((512, 512))
    drawing.save(sys.stdout.buffer, format="PNG")


def main():
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"

    parser = argparse.ArgumentParser()
    parser.add_argument("--backend", choices=["stable-diffusion", "flux3"], default="stable-diffusion")
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--person-weights", type=Path)
    parser.add_argument("--device", choices=["cpu", "mps", "cuda"], default="cpu")
    parser.add_argument("--prompt-upsampler", type=Path)
    parser.add_argument("--foreground-onnx", type=Path)
    args = parser.parse_args()

    if not args.model.is_dir():
        parser.error("An approved local Diffusers model directory is required.")
    if args.backend == "flux3":
        if not args.prompt_upsampler or not (args.prompt_upsampler / "model.safetensors").is_file():
            parser.error("FLUX requires a staged local prompt upsampler.")
        if not (args.model / "variants/fp8r/model.safetensors").is_file():
            parser.error("FLUX requires the distilled FP8 checkpoint.")
        if not args.foreground_onnx or not args.foreground_onnx.is_file():
            parser.error("FLUX requires a staged local U2-Net ONNX model.")
        if args.device != "cuda" or not torch.cuda.is_available() or torch.cuda.get_device_capability() < (8, 9):
            parser.error("FLUX FP8 requires a CUDA GPU with compute capability 8.9 or newer.")
    elif not args.person_weights or not args.person_weights.is_file():
        parser.error("Stable Diffusion requires staged local DeepLabV3 weights.")

    limit = 2 * 1024 * 1024
    source = sys.stdin.buffer.read(limit + 1)
    if len(source) > limit:
        raise ValueError("The normalized JPEG exceeds the size limit.")
    with Image.open(io.BytesIO(source)) as photo:
        if photo.format != "JPEG" or max(photo.size) > 1024:
            raise ValueError("Expected a normalized JPEG.")
        image = ImageOps.pad(photo.convert("RGB"), (512, 512), color="#fff8ee")

    # Keep stdout reserved for the PNG even if a model dependency prints a status message.
    with redirect_stdout(sys.stderr):
        if args.backend == "flux3":
            drawing = flux3(image, args.model.resolve(), args.prompt_upsampler.resolve()).convert("RGB")
            mask = foreground_mask(drawing, args.foreground_onnx)
        else:
            drawing = stable_diffusion(image, args.model.resolve(), args.device).convert("RGB")
            mask = person_mask(drawing, args.person_weights)
    write_preview(drawing, mask)


if __name__ == "__main__":
    main()
