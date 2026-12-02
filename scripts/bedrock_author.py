"""Operator CLI for drafting general curriculum with Amazon Bedrock."""

import argparse
import logging
import os
import re
import sys


REGION = "us-east-1"
NOVA_MICRO = "amazon.nova-micro-v1:0"
SONNET_PROFILE = "us.anthropic.claude-sonnet-5-5"
ERGO_PROFILE = "us.amazon.ergo-1.0"
MODELS = {"nova-micro": NOVA_MICRO, "sonnet-5.5": SONNET_PROFILE, "ergo": ERGO_PROFILE}
PROFILE_REGIONS = {
    SONNET_PROFILE: ("us-east-1", "us-east-2", "us-west-2"),
    ERGO_PROFILE: ("us-east-1", "us-east-2", "us-west-1", "us-west-2"),
}
MAX_PROMPT_BYTES = 64 * 1024


class AuthoringError(Exception):
    """A diagnostic that can be printed without revealing the request."""


class AuthoringParser(argparse.ArgumentParser):
    def error(self, message):
        # An unexpected argument could contain a prompt pasted on the command line.
        self.print_usage(sys.stderr)
        self.exit(2, "Choose check or curriculum. Supply curriculum text on standard input.\n")


def named_project(project_id):
    if not re.fullmatch(r"proj_[A-Za-z0-9_-]{1,59}", project_id or ""):
        raise AuthoringError("Set SNAPDLY_BEDROCK_PROJECT_ID to a named Bedrock project ID.")
    return project_id


def verify_configuration(control, project_id, *, model_id=NOVA_MICRO):
    named_project(project_id)
    try:
        project = control.get_project(projectIdentifier=project_id)
    except Exception:
        raise AuthoringError("Could not read the Bedrock project. Check AWS credentials and GetProject access.") from None
    if project.get("id") != project_id or project.get("status") != "active":
        raise AuthoringError("The selected Bedrock project must be active in us-east-1.")
    if (project.get("dataRetention") or {}).get("mode") != "none":
        raise AuthoringError("The Bedrock project must explicitly set dataRetention.mode to none.")
    try:
        logging_state = control.get_model_invocation_logging_configuration()
    except Exception:
        raise AuthoringError("Could not verify regional invocation logging. Check GetModelInvocationLoggingConfiguration access.") from None
    if logging_state.get("ResponseMetadata", {}).get("HTTPStatusCode") != 200:
        raise AuthoringError("Bedrock did not confirm the regional invocation logging configuration.")
    if logging_state.get("loggingConfig") is not None:
        raise AuthoringError("Curriculum authoring requires regional model invocation logging to be disabled.")
    if model_id in PROFILE_REGIONS:
        verify_profile(control, model_id)


def read_prompt(stream):
    data = stream.read(MAX_PROMPT_BYTES + 1)
    if len(data) > MAX_PROMPT_BYTES:
        raise AuthoringError("The prompt exceeds the 64 KiB limit.")
    try:
        prompt = data.decode("utf-8")
    except UnicodeDecodeError:
        raise AuthoringError("Supply UTF-8 curriculum text on standard input.") from None
    if not prompt.strip() or "\x00" in prompt:
        raise AuthoringError("Supply a non-empty text prompt on standard input.")
    return prompt


def verify_profile(control, model_id):
    try:
        profile = control.get_inference_profile(inferenceProfileIdentifier=model_id)
    except Exception:
        raise AuthoringError(f"Could not read the {model_id} profile. Check account access and role permissions.") from None
    foundation_model_id = model_id.removeprefix("us.")
    approved = {
        f"arn:aws:bedrock:{region}::foundation-model/{foundation_model_id}"
        for region in PROFILE_REGIONS[model_id]
    }
    destinations = {model.get("modelArn") for model in profile.get("models", [])}
    if (
        profile.get("inferenceProfileId") != model_id
        or profile.get("status") != "ACTIVE"
        or profile.get("type") != "SYSTEM_DEFINED"
        or not destinations
        or not destinations <= approved
    ):
        raise AuthoringError(f"The {model_id} profile is inactive or routes outside the approved destinations.")


def converse_failure(error):
    # AWS error messages can include request content. Report only structured identifiers.
    response = getattr(error, "response", {})
    metadata = response.get("ResponseMetadata", {})
    code = response.get("Error", {}).get("Code", "")
    request_id = metadata.get("RequestId", "")
    details = []
    if re.fullmatch(r"[A-Za-z][A-Za-z0-9]{0,79}", code):
        details.append(code)
    if re.fullmatch(r"[0-9a-fA-F-]{16,64}", request_id):
        details.append(f"request ID {request_id}")
    if details:
        return f"Bedrock Converse failed ({', '.join(details)})."
    return f"Bedrock Converse failed before receiving AWS error details ({type(error).__name__})."


def draft_curriculum(control, runtime, project_id, prompt, *, model_id=NOVA_MICRO):
    verify_configuration(control, project_id, model_id=model_id)
    try:
        response = runtime.converse(
            modelId=model_id,
            projectIdentifier=project_id,
            system=[{"text": "Help the Snapdly curriculum author draft material for educator review."}],
            messages=[{"role": "user", "content": [{"text": prompt}]}],
            inferenceConfig={"maxTokens": 2048},
        )
    except Exception as error:
        raise AuthoringError(converse_failure(error)) from None
    if response.get("stopReason") == "max_tokens":
        raise AuthoringError("The draft reached its output limit. Request a shorter draft.")
    if response.get("stopReason") != "end_turn":
        raise AuthoringError("Bedrock did not return a completed draft.")
    blocks = response.get("output", {}).get("message", {}).get("content", [])
    draft = "\n".join(block["text"] for block in blocks if isinstance(block.get("text"), str))
    if not draft.strip():
        raise AuthoringError("Bedrock returned no draft text.")
    return draft


def aws_clients():
    try:
        import boto3
        from botocore.config import Config
    except ImportError:
        raise AuthoringError("Install scripts/requirements-bedrock.txt to use the Bedrock CLI.") from None

    config = Config(signature_version="v4", ignore_configured_endpoint_urls=True,
                    connect_timeout=5, read_timeout=120, retries={"total_max_attempts": 1})
    role_arn = os.environ.get("SNAPDLY_BEDROCK_ROLE_ARN")
    if role_arn is not None and not re.fullmatch(
        r"arn:aws:iam::[0-9]{12}:role/(?:[A-Za-z0-9_+=,.@-]+/)*[A-Za-z0-9_+=,.@-]{1,64}", role_arn
    ):
        raise AuthoringError("Set SNAPDLY_BEDROCK_ROLE_ARN to the IAM role ARN from the curriculum stack.")
    session = boto3.Session(region_name=REGION)
    if role_arn is not None:
        try:
            sts = session.client("sts", config=config)
            credentials = sts.assume_role(
                RoleArn=role_arn, RoleSessionName="snapdly-curriculum", DurationSeconds=900,
            )["Credentials"]
            if not all(credentials.get(key) for key in ("AccessKeyId", "SecretAccessKey", "SessionToken")):
                raise ValueError("Incomplete session credentials")
            session = boto3.Session(
                region_name=REGION,
                aws_access_key_id=credentials["AccessKeyId"],
                aws_secret_access_key=credentials["SecretAccessKey"],
                aws_session_token=credentials["SessionToken"],
            )
        except Exception:
            raise AuthoringError("Could not assume the curriculum role. Check the AWS session and role trust.") from None
    return session.client("bedrock", config=config), session.client("bedrock-runtime", config=config)


def main(argv=None):
    parser = AuthoringParser(description=__doc__)
    parser.add_argument("--model", choices=MODELS, default="nova-micro",
                        help="Select the authoring model. Sonnet and Ergo use US cross-region inference.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("check", help="Verify Bedrock retention and logging without submitting a prompt.")
    commands.add_parser("curriculum", help="Read one general curriculum prompt from stdin and print the draft.")
    args = parser.parse_args(argv)
    model_id = MODELS[args.model]
    # SDK debug logs can include serialized requests and responses.
    previous_logging_level = logging.root.manager.disable
    logging.disable(logging.CRITICAL)
    try:
        project_id = named_project(os.environ.get("SNAPDLY_BEDROCK_PROJECT_ID"))
        control, runtime = aws_clients()
        if args.command == "check":
            verify_configuration(control, project_id, model_id=model_id)
            if model_id == SONNET_PROFILE:
                print("The US Sonnet 5.5 inference profile is active and its destinations are approved.")
            if model_id == ERGO_PROFILE:
                print("The US Ergo 1.0 inference profile is active and its destinations are approved.")
            print("Bedrock project is active with retention set to none and regional invocation logging disabled.")
        else:
            prompt = read_prompt(sys.stdin.buffer)
            print(draft_curriculum(control, runtime, project_id, prompt, model_id=model_id))
        return 0
    except AuthoringError as error:
        print(error, file=sys.stderr)
    except Exception:
        print("Curriculum authoring failed. Check local input, AWS credentials and SDK configuration.", file=sys.stderr)
    finally:
        logging.disable(previous_logging_level)
    return 1


if __name__ == "__main__":
    sys.exit(main())
