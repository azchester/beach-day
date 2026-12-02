# Private inference and off-host backups on AWS

These CloudFormation stacks target a Snapdly-owned AWS account. They are independent of the synthetic pilot server. A live deployment needs an account, an approved region and budget, private networking, and a named owner. The model template serves open-weight text inference. The existing local avatar renderer has a separate model and quality approval process.

For general curriculum drafting, provision the dedicated text-only Bedrock project and workstation role. [Bedrock authoring setup](bedrock/README.md)

## Build the model image

1. On an image builder, review and record the license, provenance, version and SHA-256 of the official x86_64 Ollama Linux archive, the model manifest and its license. Choose a model the CPU instance can run within the report deadline. The operations guide records the synthetic Qwen2.5 benchmark. Obtain the reviewed weights on a staging host before enabling the isolated service. [Pilot operations](../../docs/pilot-operations.md#use-local-models-on-the-approved-inference-host)
2. Use a clean Amazon Linux 2023 x86_64 image with systemd, OpenSSH, Python 3.11 and support for the archive's compression. On the builder, run the command below. It copies just the selected model and checks every layer against the pinned manifest. The model service starts only after the private instance receives its forwarding key.
3. Create the encrypted AMI from a clean image. Remove installer credentials, any staging caches and instance-specific SSH host keys, then run the distribution's image-generalization procedure before capture. The deployment expects a fresh host key per instance, the root disk at `/dev/xvda`, and the model and runtime on that disk. Keep the approved image ID, source digests, model license and build record together.

```sh
sudo ./infra/aws/inference/prepare-image.sh OLLAMA_LINUX_ARCHIVE ARCHIVE_SHA256 \
  LOCAL_OLLAMA_MODELS_DIRECTORY MODEL:TAG REVIEWED_MANIFEST_SHA256
```

## Start private inference

Use a private IPv4 subnet and an application host in the same VPC. Use a dedicated Ed25519 SSH keypair for the model tunnel. Keep its private key on the application host. Supply its public key without a comment. Choose the instance size for the approved model. Review a CloudFormation change set and billable resources before execution.

```sh
aws cloudformation deploy --stack-name snapdly-model \
  --template-file infra/aws/inference/stack.yaml --no-execute-changeset \
  --parameter-overrides VpcId=VPC_ID PrivateSubnetId=SUBNET_ID \
  ApplicationSecurityGroupId=APP_SECURITY_GROUP ModelImageId=REVIEWED_AMI_ID \
  "ForwardingPublicKey=$(cut -d' ' -f1,2 /path/to/model-forward.pub)"
```

The instance has a private address, encrypted root storage, no attached IAM role and no public listener for Ollama. The SSH account permits only local forwarding to the model's loopback port. Verify the fresh host key fingerprint through authenticated EC2 console output, then pin that key in the tunnel account's known-hosts file. Supervise this command on the app host using the private IP from the stack output.

```sh
ssh -NT -o BatchMode=yes -o ExitOnForwardFailure=yes -o StrictHostKeyChecking=yes \
  -o ServerAliveInterval=15 -o ServerAliveCountMax=3 -i /path/to/model-forward \
  -L 127.0.0.1:11435:127.0.0.1:11434 model-forward@PRIVATE_MODEL_IP
```

Run the existing authenticated inference gateway on the app host with `SNAPDLY_OLLAMA_ORIGIN=http://127.0.0.1:11435`, the pinned `SNAPDLY_OLLAMA_MODEL`, and its own `SNAPDLY_INFERENCE_TOKEN`. The report and lesson services send the bounded options defined in the gateway. A model outage leaves the factual report and ordinary progression available.

## Verify retention on the deployed system

On a separately managed synthetic acceptance instance made from the same image, run `sudo ./infra/aws/inference/verify-runtime.sh`. It exercises real generation, checks the listening socket, and checks that model process logging, core dumps and swap are disabled. The model daemon works in memory-backed runtime and temporary directories, with read-only model files and loopback-only service networking.

For release acceptance, exercise the actual gateway and tunnel with a unique synthetic marker. Check the host after a successful request, interrupted request, service crash and reboot. Inspect journald, audit/observability agents, crash and swap configuration, model caches, persistent volumes and backup policies for the marker. Verify mounted tmpfs and the process's effective network policy. Verify that the app, inference gateway, SSH tunnel, TLS ingress and any monitoring or backup service exclude prompt and response bodies. Restrict AMI and snapshot permissions. Capture only configuration, timestamps, version identifiers, pass/fail findings and the approved deployment sign-off. Source settings and a synthetic response alone cannot establish production zero retention.

## Run off-host backups

The backup stack creates a private encrypted EFS filesystem, one mount target, and a restricted access point. Prepare an IAM role for the backup client and permit TLS NFS access from the source host. Use the source host's subnet availability zone for the mount target, or add a mount target for each approved client zone. Review the stack using the same change-set procedure with `infra/aws/backup/stack.yaml` and the parameters listed there. The filesystem is retained on stack deletion or replacement.

Mount the access point with the EFS mount helper using `tls,iam,accesspoint=ACCESS_POINT_ID,_netdev` at `/srv/snapdly-backups`. Set the access point UID/GID to the backup service identity. Install the timer and service in `/etc/systemd/system`. The units assume Node 24 at `/usr/bin/node`, the checked-out app at `/opt/snapdly/app`, and the existing `snapdly` service identity. The root-owned files `/etc/snapdly/pilot.env` and `/etc/snapdly/backup.env` supply production settings and the dedicated backup key. A missing mount stops the job. The backup uses SQLite's online snapshot API and copies sealed backups to EFS. The timer also prunes expired backups. Disable independent backup policies and replication that would retain copies beyond the approved retention period.

Run a synthetic restore using the independent removal authority, witness and current provider receipts before enabling the timer. Confirm the actual recovery point and recipient mail behavior with the release owner. The example runs hourly. Monitor backup age, failed prune jobs and storage availability. [Restore and rollout procedure](../../docs/pilot-operations.md)
