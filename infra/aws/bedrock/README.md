# Bedrock for curriculum and synthetic pilot inference

Use the workstation CLI to draft general lesson text for educator review. It sends one text prompt and prints the draft to stdout. The default is Amazon Nova Micro in Northern Virginia (`us-east-1`). The author can select Claude Sonnet 5.5 through its US inference profile after the account and role have access. Child photos, play history and individual reports belong in the pilot's local inference workflow. [Nova Micro model card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-nova-micro.html) · [Sonnet 5.5 model card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-sonnet-5-5.html) · [Local model setup](../README.md)

The synthetic pilot exercises caregiver progress briefs and adaptive play with the US Ergo profile and zero-retention project. The gateway sends allowed lesson choices and counts from test gameplay. It checks returned choices against the same rules as local inference. [Synthetic pilot setup](#rehearse-progress-and-adaptive-play-with-ergo)

## Start with a standalone Free account

Keep the account standalone. AWS lists Bedrock on its Free plan. Creating an AWS Organization to enable IAM Identity Center changes the billing plan and affects Free Tier credits. This setup uses ordinary IAM. [AWS Free Tier](https://aws.amazon.com/free/) · [AWS Free Tier terms](https://aws.amazon.com/free/terms/)

First, use the owner's console session to open CloudShell in US East (N. Virginia). These read-only commands check the plan and access to this specific model without invoking it.

```sh
aws freetier get-account-plan-state --region us-east-1 --query accountPlanType --output text
aws bedrock get-foundation-model-availability --region us-east-1 --model-id amazon.nova-micro-v1:0 \
  --query '{authorization:authorizationStatus,region:regionAvailability,entitlement:entitlementAvailability}'
```

For a Free-plan rollout, confirm `FREE`, `AUTHORIZED` and both availability fields `AVAILABLE`. If the service is unavailable or gated by a plan upgrade, leave the rollout pending. Actual inference can consume credits. [Plan lookup](https://docs.aws.amazon.com/cli/latest/reference/freetier/get-account-plan-state.html) · [Model availability](https://docs.aws.amazon.com/cli/latest/reference/bedrock/get-foundation-model-availability.html)

If root is your only login, enable root MFA. In **IAM → Users**, create a named console user for the author, assign an MFA device, and allow CloudShell use if the author will run the CLI there. Record the IAM user ARN. The author will use the curriculum role for Bedrock. The named user can operate entirely through MFA-backed console sessions without access keys. [IAM users](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_users_create.html) · [CloudShell permissions](https://docs.aws.amazon.com/cloudshell/latest/userguide/sec-auth-with-identities.html)

## Provision the authoring project

Bedrock projects require AWS CLI 2.42.0 or newer, including in CloudShell. Check support with `aws bedrock create-project --generate-cli-skeleton input`. This only prints the local request format. If it reports an invalid command, install the current AWS CLI in a temporary directory for this CloudShell session. [AWS CLI Linux installer](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)

```sh
cli_dir=$(mktemp -d) &&
  curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-$(uname -m).zip" -o "$cli_dir/cli.zip" &&
  unzip -q "$cli_dir/cli.zip" -d "$cli_dir" &&
  "$cli_dir/aws/install" --install-dir "$cli_dir/install" --bin-dir "$cli_dir/bin" &&
  export PATH="$cli_dir/bin:$PATH" &&
  aws --version &&
  aws bedrock create-project --generate-cli-skeleton input >/dev/null
```

Use CloudShell in US East (N. Virginia) with your console identity. On a workstation, select a signed-in deployment profile with `AWS_PROFILE`. The deployment identity needs permission to create a Bedrock project, read its regional invocation logging configuration and deploy a CloudFormation stack containing an IAM role with an inline policy. Run the examples from the repository root.

```sh
export AWS_REGION=us-east-1
aws sts get-caller-identity --query '{Account:Account,Arn:Arn}'
aws --region us-east-1 bedrock get-model-invocation-logging-configuration
```

Confirm the returned account is the intended deployment account. Set `TRUSTED_PRINCIPAL_ARN` to the named IAM user or role your curriculum author uses to sign in. The trust policy requires an MFA-authenticated session for an IAM user. If `get-caller-identity` shows an STS assumed-role session for the intended author, use `aws iam get-role --role-name ROLE_NAME --query Role.Arn --output text` to resolve its IAM ARN, including its path.

The CLI requires regional invocation logging to be unconfigured (an empty JSON object from the logging command). If another workload uses it in this account and region, provision curriculum in a separate account. Bedrock can deliver prompts and outputs to customer-owned log destinations independently of the project's retention mode. [Bedrock invocation logging](https://docs.aws.amazon.com/bedrock/latest/userguide/model-invocation-logging.html)

Create the project once and record its returned ID. Reuse the ID for subsequent deployments because Bedrock allows duplicate project names. Setting `mode=none` at creation makes Bedrock reject models that require retention. [Bedrock projects](https://docs.aws.amazon.com/bedrock/latest/userguide/projects.html) · [Data retention](https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html)

```sh
SNAPDLY_BEDROCK_PROJECT_ID=$(aws --region us-east-1 bedrock create-project \
  --name snapdly-curriculum --data-retention mode=none --query id --output text)
export SNAPDLY_BEDROCK_PROJECT_ID

aws --region us-east-1 cloudformation deploy \
  --stack-name snapdly-curriculum-role --template-file infra/aws/bedrock/curriculum-role.yaml \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides "ProjectId=${SNAPDLY_BEDROCK_PROJECT_ID:?}" "TrustedPrincipalArn=${TRUSTED_PRINCIPAL_ARN:?}"
aws --region us-east-1 cloudformation describe-stacks \
  --stack-name snapdly-curriculum-role --query 'Stacks[0].Outputs[?OutputKey==`RoleArn`].OutputValue' --output text
```

For a console-only IAM user, sign in with MFA and open CloudShell as that user. Set `SNAPDLY_BEDROCK_ROLE_ARN` to the returned role ARN. The CLI will assume the role using CloudShell's temporary credentials.

On an existing SSO workstation, the SDK can assume the role using an AWS profile. For example, if `snapdly-author-sso` is the author's existing sign-in profile, add this profile to `~/.aws/config`, log in with `aws sso login --profile snapdly-author-sso` and set `AWS_PROFILE=snapdly-curriculum`. Leave `SNAPDLY_BEDROCK_ROLE_ARN` unset when the profile already assumes the role.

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
python scripts/bedrock_author.py check
printf '%s\n' 'Draft a three-step preschool lesson about sorting seashells by shape.' | python scripts/bedrock_author.py curriculum
```

`check` reads the AWS settings without invoking a model. Each `curriculum` call repeats the checks and includes the verified project ID in the Converse request. The example prompt exercises model access and incurs an on-demand inference charge. Review drafts before adding them to the curriculum. Bedrock ZDR covers inference content. Shell history, terminal capture, and files an author chooses to save have their own retention. [Converse API](https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_Converse.html)

## Use Claude Sonnet 5.5

Sonnet 5.5 on `bedrock-runtime` uses the US profile `us.anthropic.claude-sonnet-5-5`. From Northern Virginia, AWS documents destinations in Northern Virginia, Ohio, and Oregon. AWS bills Sonnet 5.5 through Marketplace. Check the existing account entitlement before enabling the role policy. The author role has no Marketplace purchase permissions. [Sonnet 5.5 routing and billing](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-sonnet-5-5.html) · [Model access](https://docs.aws.amazon.com/bedrock/latest/userguide/model-access.html)

```sh
aws bedrock get-foundation-model-availability --region us-east-1 \
  --model-id anthropic.claude-sonnet-5-5 \
  --query '{authorization:authorizationStatus,entitlement:entitlementAvailability,region:regionAvailability,agreement:agreementAvailability.status}'
aws bedrock get-inference-profile --region us-east-1 \
  --inference-profile-identifier us.anthropic.claude-sonnet-5-5 \
  --query '{status:status,models:models}'
```

Once the agreement shows `AVAILABLE`, redeploy the existing stack using the same project ID and trusted principal. Append `EnableSonnet55=true` to the `--parameter-overrides` list above. The role update permits the one US profile and its documented destination model ARNs. Each Sonnet run checks the profile alongside project retention and source-region logging. [Regional IAM requirements](https://docs.aws.amazon.com/bedrock/latest/userguide/geographic-cross-region-inference.html)

```sh
python scripts/bedrock_author.py --model sonnet-5.5 check
printf '%s\n' 'In one sentence, tell a preschooler how to sort seashells by shape.' |
  python scripts/bedrock_author.py --model sonnet-5.5 curriculum
```

The metadata check verifies profile status and routing. A successful synthetic draft verifies actual inference access.

## Rehearse progress and adaptive play with Ergo

Use `us.amazon.ergo-1.0` with the named project from the steps above. Verify model availability and redeploy the existing stack with the same project ID and trusted principal. Append `EnableErgo=true` to the parameter overrides. The role update permits the US profile and its approved US destination model ARNs. [Ergo model card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-ergo-1-0.html)

Run the app's two-workflow check from the repository root with Node.js 24 and MFA-backed AWS credentials for the configured authoring role. The check creates a disposable synthetic household and exercises both the caregiver and player APIs. The Ergo calls use credits at the normal inference rate.

```sh
npm ci
python3 -m venv .venv
.venv/bin/python -m pip install -r scripts/requirements-bedrock.txt
export SNAPDLY_BEDROCK_PROJECT_ID=YOUR_PROJECT_ID
export SNAPDLY_BEDROCK_ROLE_ARN=YOUR_ROLE_ARN
.venv/bin/python scripts/bedrock_author.py --model ergo check

SNAPDLY_SYNTHETIC=1 SNAPDLY_PILOT_LIVE_BEDROCK=1 \
  SNAPDLY_BEDROCK_PYTHON="$PWD/.venv/bin/python" \
  node --test --test-name-pattern='Ergo synthetic rehearsal' test/pilot-backend.test.js
```

For an interactive rehearsal, use a fresh database and test household from the [pilot operations guide](../../../docs/pilot-operations.md#synthetic-rehearsal). Start its inference gateway with Ergo selected, using the same project, role and shared inference token.

```sh
SNAPDLY_SYNTHETIC=1 SNAPDLY_INFERENCE_MODE=bedrock \
  SNAPDLY_BEDROCK_PYTHON="$PWD/.venv/bin/python" node services/inference.js
```

The text gateway accepts Ergo requests marked by the synthetic pilot for a reserved `.test` or `.invalid` household. The avatar endpoint uses the local synthetic renderer. The December 2 activity tutor has a separate project-verified route for structured teaching selections. The family avatar flow uses Snapdly-hosted inference. [Activity tutor configuration](../../../docs/activity-tutor-verification.md) Factual briefs and standard lesson progression are available when Ergo times out or returns an unsupported choice. [Pilot privacy requirements](../../../docs/product-mvp.md#photo-and-profile-data)
