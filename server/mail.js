"use strict";

const { mkdir, writeFile } = require("node:fs/promises");
const { join } = require("node:path");
const nodemailer = require("nodemailer");

function deletionMailer({ url, from, to, previewDir }) {
  if (!previewDir && (!url || !from || !to)) return null;
  if (url && !/^smtps?:\/\//i.test(url)) throw new Error("SMTP_URL must use smtp:// or smtps://.");
  const transport = previewDir
    ? nodemailer.createTransport({ streamTransport: true, buffer: true })
    : nodemailer.createTransport({ url, requireTLS: true, dnsTimeout: 8000, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000 });
  const sender = from || "beach-day@example.test";
  const senderDomain = sender.match(/@([a-z\d.-]+)>?$/i)?.[1] || "beach-day.local";

  return async function sendDeletionRequest({ id, householdId, caregiverEmail, childId }) {
    const message = {
      from: sender,
      to: to || "pilot@example.test",
      replyTo: caregiverEmail,
      messageId: `<beach-day-${id}@${senderDomain}>`,
      subject: `Beach Day deletion request: ${childId ? "child profile" : "household account"}`,
      text: [
        "A caregiver requested removal in Beach Day.",
        "",
        `Request ID: ${id}`,
        `Caregiver contact: ${caregiverEmail}`,
        `Household ID: ${householdId}`,
        ...(childId ? [`Child profile ID: ${childId}`] : ["Scope: entire household account"]),
        "",
        "Verify the request, complete the removal, and reply to confirm."
      ].join("\n")
    };
    const result = await transport.sendMail(message);
    if (previewDir) {
      await mkdir(previewDir, { recursive: true, mode: 0o700 });
      await writeFile(join(previewDir, `${id}.eml`), result.message, { mode: 0o600 });
    } else if (result.accepted.length === 0) {
      throw new Error("The mail relay did not accept the deletion request.");
    }
  };
}

module.exports = { deletionMailer };
