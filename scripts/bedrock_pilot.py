"""Select a caregiver observation or adaptive step for the synthetic pilot."""

import json
import logging
import os
import re
import sys

from bedrock_author import (
    AuthoringError, ERGO_PROFILE, aws_clients, converse_failure,
    named_project, read_prompt, verify_configuration,
)


INSTRUCTIONS = {
    "brief": (
        'Select one useful factual observation for a caregiver. Prefer "assistance" when hints or '
        'corrections help explain play and "first-response" when independent responses are informative. '
        'Return only a JSON object with the zero-based integer "activityIndex" and the exact '
        '"option" offered for that activity.'
    ),
    "recommendation": (
        'Select one offered next step within this preschool activity. Readiness fits two clean '
        'boards without help. Practice fits repeated difficulty. Return only a JSON object with '
        '"recommendation" set to an offered choice, or null for standard progression.'
    ),
}


def select_option(control, runtime, project_id, kind, evidence):
    verify_configuration(control, project_id, model_id=ERGO_PROFILE)
    try:
        response = runtime.converse(
            modelId=ERGO_PROFILE,
            projectIdentifier=project_id,
            system=[{"text": INSTRUCTIONS[kind]}],
            messages=[{"role": "user", "content": [{"text": json.dumps(evidence, separators=(",", ":"))}]}],
            inferenceConfig={"maxTokens": 2048},
            additionalModelRequestFields={"reasoning_effort": "low"},
        )
    except Exception as error:
        raise AuthoringError(converse_failure(error)) from None
    if response.get("stopReason") != "end_turn":
        raise AuthoringError("Ergo did not return a complete pilot selection.")
    blocks = response.get("output", {}).get("message", {}).get("content", [])
    output = "".join(block["text"] for block in blocks if isinstance(block.get("text"), str)).strip()
    fenced = re.fullmatch(r"```(?:json)?\s*(.*?)\s*```", output, re.DOTALL)
    return json.loads(fenced[1] if fenced else output)


def main(args):
    logging.disable(logging.CRITICAL)
    if os.environ.get("SNAPDLY_SYNTHETIC") != "1" or os.environ.get("NODE_ENV") == "production":
        print("Bedrock pilot inference requires a synthetic pilot.", file=sys.stderr)
        return 1
    if len(args) != 1 or args[0] not in INSTRUCTIONS:
        print("Choose brief or recommendation.", file=sys.stderr)
        return 2
    try:
        evidence = json.loads(read_prompt(sys.stdin.buffer))
        if not isinstance(evidence, dict):
            raise AuthoringError("Expected structured pilot evidence.")
        project_id = named_project(os.environ.get("SNAPDLY_BEDROCK_PROJECT_ID"))
        control, runtime = aws_clients()
        print(json.dumps(select_option(control, runtime, project_id, args[0], evidence)))
        return 0
    except AuthoringError as error:
        print(error, file=sys.stderr)
    except Exception:
        print("Bedrock pilot inference failed to produce a usable selection.", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
