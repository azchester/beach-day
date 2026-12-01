# Bedrock for curriculum authors

Use the workstation CLI to draft general lesson text for educator review. It sends one text prompt to Amazon Nova Micro (`amazon.nova-micro-v1:0`) in Northern Virginia (`us-east-1`) and prints the draft to stdout. Use curriculum materials intended for authoring. Child photos, play history and individual reports belong in the pilot's local inference workflow. [Nova Micro model card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-nova-micro.html) · [Local model setup](../README.md)

## Provision the authoring project

Use AWS CloudShell in US East (N. Virginia), or AWS CLI 2.42.0 or newer with a signed-in deployment profile. On a workstation, select that profile with `AWS_PROFILE`. CloudShell uses your console identity. The deployment identity needs permission to create a Bedrock project, read its regional invocation logging configuration and deploy a CloudFormation stack containing an IAM role with an inline policy. Run the examples from the repository root.

```sh
export AWS_REGION=us-east-1
aws sts get-caller-identity --query '{Account:Account,Arn:Arn}'
aws --region us-east-1 bedrock get-model-invocation-logging-configuration
```

Confirm the returned account is the intended deployment account. Set `TRUSTED_ROLE_ARN` to the existing IAM role your curriculum authors use to sign in. If `get-caller-identity` shows an STS assumed-role session for the intended author, use `aws iam get-role --role-name ROLE_NAME --query Role.Arn --output text` to resolve its IAM ARN, including its path. The source role needs access to assume the new workstation role.

The CLI requires regional invocation logging to be unconfigured (an empty JSON object from the logging command). If another workload uses it in this account and region, provision curriculum in a separate account. Bedrock can deliver prompts and outputs to customer-owned log destinations independently of the project's retention mode. [Bedrock invocation logging](https://docs.aws.amazon.com/bedrock/latest/userguide/model-invocation-logging.html)

Create the project once and record its returned ID. Reuse the ID for subsequent deployments because Bedrock allows duplicate project names. Setting `mode=none` at creation makes Bedrock reject models that require retention. [Bedrock projects](https://docs.aws.amazon.com/bedrock/latest/userguide/projects.html) · [Data retention](https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html)

```sh
SNAPDLY_BEDROCK_PROJECT_ID=$(aws --region us-east-1 bedrock create-project \
  --name snapdly-curriculum --data-retention mode=none --query id --output text)
export SNAPDLY_BEDROCK_PROJECT_ID

aws --region us-east-1 cloudformation deploy \
  --stack-name snapdly-curriculum-role --template-file infra/aws/bedrock/curriculum-role.yaml \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides "ProjectId=${SNAPDLY_BEDROCK_PROJECT_ID:?}" "TrustedRoleArn=${TRUSTED_ROLE_ARN:?}"
aws --region us-east-1 cloudformation describe-stacks \
  --stack-name snapdly-curriculum-role --query 'Stacks[0].Outputs[?OutputKey==`RoleArn`].OutputValue' --output text
```

Use the returned role ARN in the workstation's AWS configuration. For example, if `snapdly-author-sso` is the author's existing sign-in profile, add this profile to `~/.aws/config` and log in with `aws sso login --profile snapdly-author-sso`.

```ini
[profile snapdly-curriculum]
source_profile = snapdly-author-sso
role_arn = <RoleArn from the stack>
region = us-east-1
```

The workstation role may read the project and regional logging configuration and invoke Nova Micro in that project. Keep permissions to update the project and regional logging with the deployment administrators. Coordinate changes with running authoring jobs because the settings check and inference call are separate AWS requests. The pilot server and image worker do not need this role. [IAM template](curriculum-role.yaml)

## Check the setup and draft a lesson

Use Python 3.10 or newer on the author's workstation. Set `SNAPDLY_BEDROCK_PROJECT_ID` to the recorded ID in each new shell.

```sh
python3 -m venv ~/.venvs/snapdly-curriculum
. ~/.venvs/snapdly-curriculum/bin/activate
python -m pip install -r scripts/requirements-bedrock.txt
export AWS_PROFILE=snapdly-curriculum
python scripts/bedrock_author.py check
printf '%s\n' 'Draft a three-step preschool lesson about sorting seashells by shape.' | python scripts/bedrock_author.py curriculum
```

`check` reads the AWS settings without invoking a model. Each `curriculum` call repeats the checks and includes the verified project ID in the Converse request. The example prompt exercises model access and incurs an on-demand inference charge. Review drafts before adding them to the curriculum. Bedrock ZDR covers inference content. Shell history, terminal capture, and files an author chooses to save have their own retention. [Converse API](https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_Converse.html)
