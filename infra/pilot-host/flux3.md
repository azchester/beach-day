# FLUX 3 Image Klein for pilot avatars

Run the distilled FLUX 3 Image Klein checkpoint and its prompt upsampler on a Snapdly-controlled Linux x86-64 host. The worker loads them in succession to fit them on one GPU. It uses the existing offline launcher and streams photos and previews through stdin and stdout. A local U²-Net model extracts the foreground of each illustration. Model downloads happen during staging. The running worker has no account token. [FLUX model](https://huggingface.co/black-forest-labs/flux-3-image-klein) · [Diffusers documentation](https://huggingface.co/docs/diffusers/main/en/api/pipelines/flux3) · [U²-Net source and license](https://github.com/xuebinqin/U-2-Net)

## Stage the model and runtime

Start with an NVIDIA L4 or newer supported GPU with at least 24 GB VRAM, a driver compatible with CUDA 13.0, and at least 60 GB of free staging disk space. Size host RAM and verify cold starts against the 165-second gateway deadline. The FP8 worker requires CUDA compute capability 8.9 or newer. For an EC2 test host, a `g6.4xlarge` provides one 24 GB L4, 64 GiB RAM and 16 vCPUs. It requires an eligible AWS account and sufficient **Running On-Demand G and VT instances** quota in the selected region. [G6 instances](https://aws.amazon.com/ec2/instance-types/g6/) · [EC2 Free Tier](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html)

Review the FLUX Kommunity License and accept download access on the model page using the operator's Hugging Face account. Record the full commit SHAs for the reviewed FLUX and upsampler revisions. Run these commands from the repository root under the staging account. Set `FLUX_VENV` to an absolute path outside the checkout and `MODEL_ROOT` to a new staging directory. Both should be writable by the staging account. [FLUX license](https://huggingface.co/black-forest-labs/flux-3-image-klein/blob/main/LICENSE.md) · [Prompt upsampler](https://huggingface.co/black-forest-labs/flux-3-image-klein-pup) · [PyTorch CUDA builds](https://pytorch.org/get-started/previous-versions/)

```sh
: "${FLUX_VENV:?Set the virtual environment path outside the checkout}"
python3.12 -m venv "$FLUX_VENV"
"$FLUX_VENV/bin/python" -m pip install torch==2.12.1 torchvision==0.27.1 \
  --index-url https://download.pytorch.org/whl/cu130
"$FLUX_VENV/bin/python" -m pip install -r services/requirements-flux3.txt
"$FLUX_VENV/bin/python" -m pip check
npm ci
```

Set `FLUX_REVISION`, `PUP_REVISION`, and `MODEL_ROOT` before downloading. Stage one copy of the renderer checkpoint. Verify and record the U²-Net ONNX checksum with the Hugging Face revisions. [Published ONNX conversion](https://github.com/danielgatis/rembg/blob/main/rembg/sessions/u2net.py)

```sh
: "${FLUX_REVISION:?Set the reviewed FLUX commit SHA}"
: "${PUP_REVISION:?Set the reviewed upsampler commit SHA}"
: "${MODEL_ROOT:?Set the staging directory}"
mkdir -p "$MODEL_ROOT"
"$FLUX_VENV/bin/hf" auth login
"$FLUX_VENV/bin/hf" download black-forest-labs/flux-3-image-klein \
  --revision "$FLUX_REVISION" --local-dir "$MODEL_ROOT/flux3" \
  --exclude 'model.safetensors' --exclude 'transformer/*.safetensors' --exclude 'variants/nvfp4/*'
"$FLUX_VENV/bin/hf" download black-forest-labs/flux-3-image-klein-pup \
  --revision "$PUP_REVISION" --local-dir "$MODEL_ROOT/flux3-pup"
curl --fail --silent --show-error --location \
  https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net.onnx \
  -o "$MODEL_ROOT/u2net.onnx"
printf '%s  %s\n' 8d10d2f3bb75ae3b6d527c77944fc5e7dcd94b29809d47a739a7a728a912b491 \
  "$MODEL_ROOT/u2net.onnx" | sha256sum -c -
```

Copy the reviewed weights to the GPU host if staging took place separately. Install the same dependency versions in a virtual environment on the GPU host. Keep the staging token outside the service account. Keep the model, application checkout and Python environment read-only to the gateway service user. Use the [offline launcher installation](../../docs/pilot-operations.md#use-local-models-on-the-approved-inference-host) and run its socket test as that service user. Keep swap, core dumps and request-body logging disabled on the inference host.

## Rehearse over loopback

Set `SNAPDLY_INFERENCE_TOKEN` from the approved secret store. Use absolute paths matching the installed directories. Run the gateway with the ordinary local-model configuration, since synthetic gateway mode substitutes its own renderer. The following example uses `/opt/snapdly/app` for the repository, `/opt/snapdly/flux3-env` for the virtual environment, and `/opt/models` for the model root.

```sh
export SNAPDLY_IMAGE_COMMAND='["/opt/snapdly/bin/offline-image-worker","/opt/snapdly/flux3-env/bin/python","/opt/snapdly/app/services/diffusers-avatar.py","--backend","flux3","--device","cuda","--model","/opt/models/flux3","--prompt-upsampler","/opt/models/flux3-pup","--foreground-onnx","/opt/models/u2net.onnx"]'
node services/inference.js
```

From the same checkout in a second shell with the same token, send the bundled fictional character through the authenticated loopback endpoint. The only file written here is the synthetic preview, which you can open to check the result.

```sh
umask 077
rehearsal_dir=$(mktemp -d)
node - "$rehearsal_dir/preview.png" <<'JS'
const { writeFile } = require("node:fs/promises");
const sharp = require("sharp");

async function rehearse() {
  const token = process.env.SNAPDLY_INFERENCE_TOKEN;
  if (!token) throw new Error("Set SNAPDLY_INFERENCE_TOKEN to the local gateway token.");
  const source = await sharp("assets/kid.png").resize(512, 512, { fit: "inside" })
    .flatten({ background: "#fff8ee" }).jpeg().toBuffer();
  const started = performance.now();
  const response = await fetch("http://127.0.0.1:8769/v1/avatar", {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "image/jpeg" },
    body: source, signal: AbortSignal.timeout(170_000)
  });
  if (!response.ok) throw new Error(`Avatar rehearsal returned HTTP ${response.status}.`);
  const preview = Buffer.from(await response.arrayBuffer());
  const { format, hasAlpha, width, height } = await sharp(preview).metadata();
  if (format !== "png" || !hasAlpha || Math.max(width, height) > 512) {
    throw new Error("Expected a transparent avatar PNG within 512 pixels.");
  }
  await writeFile(process.argv[2], preview, { flag: "wx", mode: 0o600 });
  console.log(`Avatar rehearsal took ${Math.round(performance.now() - started)} ms. Preview at ${process.argv[2]}`);
}

rehearse().catch(error => { console.error(error.message); process.exitCode = 1; });
JS
```

Repeat with synthetic portraits to check likeness, full-body framing, transparency and cold-start latency. Run the pilot consent, preview, approval, retry and cancellation checks on the target deployment. Verify that input and intermediate images stay out of logs, disk and backups. On the approved app host, connect to the authenticated gateway over loopback, using a pinned private tunnel if the GPU is on a separate host. Enable `SNAPDLY_AVATARS=local` for families after these checks. The existing public Render pilot needs a deployment that connects it to this private inference path before the family avatar feature can be enabled. [Pilot acceptance checks](../../docs/pilot-operations.md#synthetic-rehearsal)

## Rehearse on SageMaker

The SageMaker rehearsal stages the reviewed model snapshots and pinned runtime in the private rehearsal bucket using a temporary SecureString in Parameter Store. A separate, time-limited GPU job uses SageMaker network isolation and receives the staged files through its managed inputs. It runs the bundled fictional character through the renderer and reports model revisions, image dimensions, and render time. The generated preview stays in memory. The bucket expires code and metrics receipts after two days. Set `RetainModelAssets=true` on the staging stack when a live endpoint needs the model artifacts. [Rehearsal entrypoint](../aws/inference/rehearse-flux3.sh) · [Rehearsal AWS stack](../aws/inference/flux3-rehearsal.yaml)

## Connect the Render pilot

1. Stage `Dockerfile.avatar`, `sagemaker-avatar.py`, and `services/diffusers-avatar.py` under a revision-specific `code/` prefix in the private bucket. Deploy the image stack with that prefix and build with a unique `IMAGE_TAG`. Record the resulting ECR image digest. [Image stack](../aws/inference/flux3-image.yaml)
2. Deploy the endpoint stack in the serving region with the artifact bucket, pinned model prefix, and image digest. To check GPU availability first, create the stack with `DeployAvatarModel=false`. Verify an active instance before copying the model assets to private buckets and ECR in the serving region. After the copy, update the stack with the regional bucket and digest and `DeployAvatarModel=true`. Confirm network isolation, disabled data capture, and an idle GPU count of zero. Check the Free plan and available credits before testing. [Endpoint stack](../aws/inference/flux3-endpoint.yaml) · [Regional asset copy](../aws/inference/flux3-region-assets.yaml) · [SageMaker scale to zero](https://docs.aws.amazon.com/sagemaker/latest/dg/endpoint-auto-scaling-zero-instances.html)
3. Give the Render illustrator permission to invoke only the deployed SageMaker endpoint. Use a service-scoped OIDC role through `AWS_ROLE_ARN` if the Render workspace supports it. Otherwise set a dedicated IAM service credential in `SNAPDLY_AVATAR_AWS_ACCESS_KEY_ID` and `SNAPDLY_AVATAR_AWS_SECRET_ACCESS_KEY`. Rotate the credential by deploying the replacement before revoking the old key. [Render OIDC](https://render.com/docs/oidc)
4. Set `SNAPDLY_SAGEMAKER_ENDPOINT` and `SNAPDLY_SAGEMAKER_COMPONENT` to the deployed names and `SNAPDLY_AVATAR_AWS_REGION` to the serving region. Deploy with `SNAPDLY_RENDER_AVATARS=sagemaker-check`. Check for `SageMaker avatar rehearsal passed` in the Render logs and confirm the idle endpoint has zero active instances, then verify the next probe brings it back.
5. Set `SNAPDLY_RENDER_AVATARS=sagemaker` and redeploy to enable caregiver uploads. Switch the setting to `off` and redeploy to stop new uploads while keeping saved avatars accessible.

Caregivers can close the avatar dialog while Snapdly draws the preview. The app retains pending drafts in memory while its process is running. The illustrator wakes SageMaker with a fixed health probe and sends the normalized JPEG only when the model is ready. The synchronous SageMaker request keeps inference data out of S3. The inference role reads only model artifacts. The renderer uses network isolation and keeps photos and generated previews out of its logs and filesystem. [SageMaker network isolation](https://docs.aws.amazon.com/sagemaker/latest/dg/mkt-algo-model-internet-free.html)
