import io
import json
import os
import sys
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import Mock, call, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import bedrock_author as author
import bedrock_pilot as pilot


PROJECT_ID = "proj_abcdefghijklmnopqrst"
PROMPT = "Design an activity for the synthetic blue classroom."
DRAFT = "Count three shells on the beach."


class BedrockRoleTests(unittest.TestCase):
    role_arn = "arn:aws:iam::123456789012:role/curriculum/SnapdlyAuthor"

    def setUp(self):
        self.source, self.assumed = Mock(), Mock()
        self.sdk = Mock()
        self.sdk.Session.side_effect = [self.source, self.assumed]
        self.config_module = Mock()
        self.enterContext(patch.dict(sys.modules, {"boto3": self.sdk, "botocore.config": self.config_module}))
        self.enterContext(patch.dict(os.environ, {"SNAPDLY_BEDROCK_ROLE_ARN": self.role_arn}))

    def test_scopes_both_bedrock_clients_to_the_temporary_role(self):
        self.source.client.return_value.assume_role.return_value = {
            "Credentials": {"AccessKeyId": "test-id", "SecretAccessKey": "test-secret", "SessionToken": "test-token"}
        }
        self.assumed.client.side_effect = ["control", "runtime"]
        with patch.dict(os.environ, {"AWS_ENDPOINT_URL_STS": "https://override.invalid"}):
            self.assertEqual(author.aws_clients(), ("control", "runtime"))
        config = self.config_module.Config.return_value
        self.assertTrue(self.config_module.Config.call_args.kwargs["ignore_configured_endpoint_urls"])
        self.source.client.assert_called_once_with("sts", config=config)
        self.source.client.return_value.assume_role.assert_called_once_with(
            RoleArn=self.role_arn, RoleSessionName="snapdly-curriculum", DurationSeconds=900,
        )
        self.assertEqual(self.sdk.Session.call_args_list, [
            call(region_name=author.REGION),
            call(region_name=author.REGION, aws_access_key_id="test-id",
                 aws_secret_access_key="test-secret", aws_session_token="test-token"),
        ])
        self.assertEqual(self.assumed.client.call_args_list, [
            call("bedrock", config=config), call("bedrock-runtime", config=config),
        ])

    def test_rejects_invalid_role_before_getting_credentials(self):
        for value in ("", "arn:aws:iam::123456789012:user/author", "arn:aws:iam::123456789012:role/*"):
            with self.subTest(role=value), patch.dict(os.environ, {"SNAPDLY_BEDROCK_ROLE_ARN": value}):
                with self.assertRaises(author.AuthoringError):
                    author.aws_clients()
                self.sdk.Session.assert_not_called()

    def test_sts_failure_is_redacted_and_never_falls_back(self):
        self.source.client.return_value.assume_role.side_effect = RuntimeError("sensitive-upstream-detail")
        with self.assertRaises(author.AuthoringError) as error:
            author.aws_clients()
        self.assertNotIn("sensitive-upstream-detail", str(error.exception))
        self.sdk.Session.assert_called_once_with(region_name=author.REGION)
        self.assumed.client.assert_not_called()
        self.assertEqual(self.source.client.call_args.args, ("sts",))

    def test_absent_role_uses_current_profile_directly(self):
        del os.environ["SNAPDLY_BEDROCK_ROLE_ARN"]
        self.source.client.side_effect = ["control", "runtime"]
        self.assertEqual(author.aws_clients(), ("control", "runtime"))
        self.sdk.Session.assert_called_once_with(region_name=author.REGION)
        self.assertEqual([item.args[0] for item in self.source.client.call_args_list], ["bedrock", "bedrock-runtime"])


class BedrockAuthorTests(unittest.TestCase):
    def setUp(self):
        self.control = Mock(spec=["get_project", "get_model_invocation_logging_configuration", "get_inference_profile"])
        self.runtime = Mock(spec=["converse"])
        self.project = {"id": PROJECT_ID, "status": "active", "dataRetention": {"mode": "none"}}
        self.control.get_project.return_value = self.project
        self.control.get_model_invocation_logging_configuration.return_value = {
            "ResponseMetadata": {"HTTPStatusCode": 200},
        }
        self.control.get_inference_profile.return_value = {
            "inferenceProfileId": "us.anthropic.claude-sonnet-5-5",
            "status": "ACTIVE",
            "type": "SYSTEM_DEFINED",
            "models": [{"modelArn": "arn:aws:bedrock:us-east-2::foundation-model/anthropic.claude-sonnet-5-5"}],
        }
        self.runtime.converse.return_value = {
            "stopReason": "end_turn",
            "output": {"message": {"role": "assistant", "content": [{"text": DRAFT}]}},
        }

    def draft(self):
        return author.draft_curriculum(self.control, self.runtime, PROJECT_ID, PROMPT)

    def test_synthetic_pilot_uses_verified_ergo_for_both_text_workflows(self):
        self.control.get_inference_profile.return_value = {
            "inferenceProfileId": author.ERGO_PROFILE,
            "status": "ACTIVE",
            "type": "SYSTEM_DEFINED",
            "models": [{"modelArn": "arn:aws:bedrock:us-east-2::foundation-model/amazon.ergo-1.0"}],
        }
        cases = [
            ("brief", {"observations": [{"activity": "paint", "options": ["assistance"]}]},
             {"activityIndex": 0, "option": "assistance"}),
            ("recommendation", {"activity": "sound-letter", "options": ["readiness"]},
             {"recommendation": "readiness"}),
        ]
        for kind, evidence, result in cases:
            with self.subTest(kind=kind):
                self.runtime.converse.return_value["output"]["message"]["content"] = [
                    {"reasoningContent": {"text": "Excluded from the selection"}},
                    {"text": "```json\n" + json.dumps(result) + "\n```"},
                ]
                self.assertEqual(pilot.select_option(self.control, self.runtime, PROJECT_ID, kind, evidence), result)
                request = self.runtime.converse.call_args.kwargs
                self.assertEqual(request["modelId"], author.ERGO_PROFILE)
                self.assertEqual(request["projectIdentifier"], PROJECT_ID)
                self.assertEqual(request["inferenceConfig"], {"maxTokens": 2048})
                self.assertEqual(request["additionalModelRequestFields"], {"reasoning_effort": "low"})
                self.assertEqual(request["messages"], [{"role": "user", "content": [
                    {"text": json.dumps(evidence, separators=(",", ":"))}
                ]}])
        self.assertEqual(self.control.get_project.call_count, 2)
        self.assertEqual(self.control.get_inference_profile.call_count, 2)
        self.control.get_inference_profile.assert_called_with(inferenceProfileIdentifier=author.ERGO_PROFILE)
        self.assertEqual(self.control.get_model_invocation_logging_configuration.call_count, 2)

    def test_ergo_pilot_rejects_non_us_destination_before_inference(self):
        self.control.get_inference_profile.return_value = {
            "inferenceProfileId": author.ERGO_PROFILE,
            "status": "ACTIVE",
            "type": "SYSTEM_DEFINED",
            "models": [{"modelArn": "arn:aws:bedrock:eu-west-1::foundation-model/amazon.ergo-1.0"}],
        }
        with self.assertRaisesRegex(author.AuthoringError, "outside the approved destinations"):
            pilot.select_option(self.control, self.runtime, PROJECT_ID, "brief", {})
        self.runtime.converse.assert_not_called()

    def test_synthetic_pilot_fails_closed_on_logging_or_production(self):
        self.control.get_model_invocation_logging_configuration.return_value["loggingConfig"] = {}
        with self.assertRaisesRegex(author.AuthoringError, "logging"):
            pilot.select_option(self.control, self.runtime, PROJECT_ID, "brief", {})
        self.runtime.converse.assert_not_called()
        with (
            patch.dict(os.environ, {"NODE_ENV": "production", "SNAPDLY_SYNTHETIC": "1"}),
            patch.object(pilot, "aws_clients") as clients,
            redirect_stderr(io.StringIO()),
        ):
            self.assertEqual(pilot.main(["brief"]), 1)
        clients.assert_not_called()

    def run_cli(self, *arguments):
        stdout, stderr = io.StringIO(), io.StringIO()
        stdin = io.TextIOWrapper(io.BytesIO(PROMPT.encode("utf-8")))
        with (
            stdin,
            patch.dict(os.environ, {"SNAPDLY_BEDROCK_PROJECT_ID": PROJECT_ID}),
            patch.object(author, "aws_clients", return_value=(self.control, self.runtime)),
            patch.object(author.sys, "stdin", stdin),
            redirect_stdout(stdout),
            redirect_stderr(stderr),
        ):
            status = author.main(arguments)
        return status, stdout.getvalue(), stderr.getvalue()

    def test_draft_uses_verified_project_and_text_only(self):
        calls = Mock()
        calls.attach_mock(self.control, "control")
        calls.attach_mock(self.runtime, "runtime")

        self.assertEqual(self.draft(), DRAFT)
        self.assertCountEqual(
            [call[0] for call in calls.mock_calls[:-1]],
            ["control.get_project", "control.get_model_invocation_logging_configuration"],
        )
        self.assertEqual(calls.mock_calls[-1][0], "runtime.converse")
        self.control.get_project.assert_called_once_with(projectIdentifier=PROJECT_ID)
        self.control.get_model_invocation_logging_configuration.assert_called_once_with()
        request = self.runtime.converse.call_args.kwargs
        self.assertEqual(request["projectIdentifier"], PROJECT_ID)
        self.assertEqual(request["modelId"], "amazon.nova-micro-v1:0")
        self.assertEqual(request["messages"], [{"role": "user", "content": [{"text": PROMPT}]}])
        self.assertEqual(request["inferenceConfig"]["maxTokens"], 2048)

    def test_check_only_verifies_configuration(self):
        status, output, diagnostics = self.run_cli("check")
        self.assertEqual(status, 0)
        self.assertTrue(output.strip())
        self.assertEqual(diagnostics, "")
        self.assertNotIn(PROMPT, output)
        self.control.get_project.assert_called_once_with(projectIdentifier=PROJECT_ID)
        self.control.get_model_invocation_logging_configuration.assert_called_once_with()
        self.runtime.converse.assert_not_called()

    def test_cli_writes_only_the_finished_draft_to_stdout(self):
        status, output, diagnostics = self.run_cli("curriculum")
        self.assertEqual(status, 0)
        self.assertEqual(output.strip(), DRAFT)
        self.assertEqual(diagnostics, "")

    def test_sonnet_uses_the_us_profile_in_the_verified_project(self):
        status, output, diagnostics = self.run_cli("--model", "sonnet-5.5", "curriculum")
        self.assertEqual((status, output.strip(), diagnostics), (0, DRAFT, ""))
        self.control.get_inference_profile.assert_called_once_with(
            inferenceProfileIdentifier="us.anthropic.claude-sonnet-5-5",
        )
        request = self.runtime.converse.call_args.kwargs
        self.assertEqual(request["modelId"], "us.anthropic.claude-sonnet-5-5")
        self.assertEqual(request["projectIdentifier"], PROJECT_ID)
        self.assertEqual(request["messages"], [{"role": "user", "content": [{"text": PROMPT}]}])

    def test_sonnet_check_validates_routing_without_invoking(self):
        status, output, diagnostics = self.run_cli("--model", "sonnet-5.5", "check")
        self.assertEqual(status, 0)
        self.assertIn("Sonnet 5.5 inference profile is active", output)
        self.assertEqual(diagnostics, "")
        self.runtime.converse.assert_not_called()

    def test_sonnet_rejects_unapproved_destinations_before_sending_text(self):
        profile = self.control.get_inference_profile.return_value
        profile["models"].append({"modelArn": "arn:aws:bedrock:eu-west-1::foundation-model/anthropic.claude-sonnet-5-5"})
        status, output, diagnostics = self.run_cli("--model", "sonnet-5.5", "curriculum")
        self.assertEqual((status, output), (1, ""))
        self.assertIn("outside the approved destinations", diagnostics)
        self.runtime.converse.assert_not_called()

    def test_project_must_be_active_explicitly_zero_retention_and_match_request(self):
        for project in (
            {**self.project, "dataRetention": {"mode": "inherit"}},
            {**self.project, "dataRetention": {"mode": "aws_review"}},
            {**self.project, "id": "proj_someotherproject"},
            {**self.project, "status": "archived"},
            {**self.project, "dataRetention": {}},
            {},
        ):
            with self.subTest(project=project):
                self.control.get_project.return_value = project
                with self.assertRaises(author.AuthoringError):
                    self.draft()
                self.runtime.converse.assert_not_called()

    def test_rechecks_logging_before_each_draft(self):
        self.assertEqual(self.draft(), DRAFT)
        self.control.get_model_invocation_logging_configuration.return_value = {
            "ResponseMetadata": {"HTTPStatusCode": 200},
            "loggingConfig": {"textDataDeliveryEnabled": True, "s3Config": {"bucketName": "test-logs"}},
        }
        with self.assertRaises(author.AuthoringError):
            self.draft()
        self.runtime.converse.assert_called_once()

    def test_refuses_malformed_logging_configuration(self):
        for response in (
            {},
            {"ResponseMetadata": {"HTTPStatusCode": 500}},
            {"ResponseMetadata": {"HTTPStatusCode": 200}, "loggingConfig": False},
        ):
            with self.subTest(response=response):
                self.control.get_model_invocation_logging_configuration.return_value = response
                with self.assertRaises(author.AuthoringError):
                    self.draft()
                self.runtime.converse.assert_not_called()

    def test_cli_preflight_failure_blocks_inference_and_redacts_sdk_details(self):
        for operation in (self.control.get_project, self.control.get_model_invocation_logging_configuration):
            with self.subTest(operation=operation):
                operation.side_effect = PermissionError(PROMPT)
                status, output, diagnostics = self.run_cli("curriculum")
                self.assertNotEqual(status, 0)
                self.assertEqual(output, "")
                self.assertTrue(diagnostics.strip())
                self.assertNotIn(PROMPT, diagnostics)
                self.runtime.converse.assert_not_called()
                operation.side_effect = None

    def test_cli_redacts_inference_error_and_suppresses_partial_draft(self):
        self.runtime.converse.side_effect = RuntimeError(f"{PROMPT}: {DRAFT}")
        status, output, diagnostics = self.run_cli("curriculum")
        self.assertNotEqual(status, 0)
        self.assertEqual(output, "")
        self.assertTrue(diagnostics.strip())
        self.assertNotIn(PROMPT, diagnostics)
        self.assertNotIn(DRAFT, diagnostics)

        self.runtime.converse.side_effect = None
        self.runtime.converse.return_value["stopReason"] = "max_tokens"
        status, output, diagnostics = self.run_cli("curriculum")
        self.assertNotEqual(status, 0)
        self.assertEqual(output, "")
        self.assertNotIn(DRAFT, diagnostics)

    def test_cli_reports_aws_error_code_and_request_id_without_message(self):
        request_id = "86419b82-b4a4-45a5-9015-d11aacb984d3"
        failure = RuntimeError(PROMPT)
        failure.response = {
            "Error": {"Code": "AccessDeniedException", "Message": PROMPT},
            "ResponseMetadata": {"RequestId": request_id},
        }
        self.runtime.converse.side_effect = failure
        status, output, diagnostics = self.run_cli("curriculum")
        self.assertNotEqual(status, 0)
        self.assertEqual(output, "")
        self.assertIn("AccessDeniedException", diagnostics)
        self.assertIn(request_id, diagnostics)
        self.assertNotIn(PROMPT, diagnostics)

    def test_stdin_rejects_blank_invalid_utf8_and_oversized_prompts(self):
        for contents in (b"  \n", b"bad-utf8-\xff", b"x" * (1024 * 1024)):
            with self.subTest(size=len(contents)):
                with self.assertRaises(author.AuthoringError):
                    author.read_prompt(io.BytesIO(contents))


if __name__ == "__main__":
    unittest.main()
