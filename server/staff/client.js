"use strict";

const byId = id => document.getElementById(id);
const labels = { support: "Households", invites: "Invitations", consent: "Consent", privacy: "Privacy" };
const keyName = "snapdly-staff-session";
let key = sessionStorage.getItem(keyName);
let tab = null;
let selection = 0;
let expiresAt = 0;
let expiryTimer;
const status = message => { byId("status").textContent = message; };
function element(tag, value) { const node = document.createElement(tag); node.textContent = value; return node; }
function reset() {
  key = null;
  clearTimeout(expiryTimer);
  expiresAt = 0;
  selection++;
  sessionStorage.removeItem(keyName);
  byId("workspace").hidden = byId("logout").hidden = true;
  byId("signin").hidden = false;
  byId("actor").textContent = "";
  byId("link").value = "";
  byId("issued").hidden = true;
  for (const id of ["household", "requests", "consents", "tabs"]) byId(id).replaceChildren();
  for (const form of document.forms) form.reset();
}
function clearExpired() {
  if (!expiresAt || Date.now() < expiresAt) return;
  reset();
  status("Session ended. Start a new dashboard session from your staff terminal.");
}
document.addEventListener("visibilitychange", clearExpired);
window.addEventListener("pageshow", clearExpired);
async function request(path, content, credential = key) {
  const requested = Date.now();
  const originalKey = key;
  const response = await fetch(path, { method: "POST", mode: "same-origin", credentials: "omit", cache: "no-store",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + credential }, body: JSON.stringify(content) });
  if (originalKey !== key) throw new Error("Session ended.");
  const ttl = Number(response.headers.get("X-Staff-Session-TTL"));
  if (ttl > 0 && path !== "/logout") {
    expiresAt = requested + ttl;
    clearTimeout(expiryTimer);
    expiryTimer = setTimeout(clearExpired, Math.max(0, expiresAt - Date.now()));
  }
  if (!response.ok) {
    if (response.status === 401) reset();
    throw new Error((await response.json()).error || "The request failed.");
  }
  return response;
}
async function action(name, args, confirmed = false) {
  const authenticated = key;
  const response = await request("/action", { action: name, args, confirmed });
  if (["export-form", "export-data"].includes(name)) {
    const data = await response.blob();
    if (!authenticated || authenticated !== key) throw new Error("Session ended.");
    const revision = response.headers.get("X-Reviewed-Submission");
    if (name === "export-form" && !revision) throw new Error("Download the current form again to review it.");
    const url = URL.createObjectURL(data);
    const link = document.createElement("a");
    link.href = url; link.download = name === "export-form" ? "consent-form.pdf" : "verified-review.json";
    link.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    return revision;
  }
  const result = (await response.json()).result;
  if (!authenticated || authenticated !== key) throw new Error("Session ended.");
  return result;
}
function handle(control, perform, event = "click") {
  control.addEventListener(event, async ev => {
    ev.preventDefault();
    const button = ev.submitter || control;
    if (button.disabled) return;
    button.disabled = true; status("");
    try { await perform(); } catch (error) { status(error.message); } finally { button.disabled = false; }
  });
}
function button(label, handler) { const control = element("button", label); handle(control, handler); return control; }
function showWorkspace(identity) {
  byId("signin").hidden = true;
  byId("workspace").hidden = byId("logout").hidden = false;
  byId("actor").textContent = identity.actor;
  const roles = Object.keys(labels).filter(role => identity.roles.includes(role));
  byId("tabs").replaceChildren(...roles.map(role => {
    const node = button(labels[role], () => open(role)); node.dataset.role = role; return node;
  }));
  if (roles.length) return open(roles[0]);
  status("No dashboard permissions are assigned to this staff account.");
}
async function open(role) {
  tab = role; selection++; status("");
  for (const name of Object.keys(labels)) byId(name).hidden = role !== name;
  for (const node of byId("tabs").children) {
    if (node.dataset.role === role) node.setAttribute("aria-current", "page");
    else node.removeAttribute("aria-current");
  }
  if (role === "consent" || role === "privacy") await queue(role);
}
handle(byId("session"), async () => {
  const field = byId("session").elements.code;
  const credential = field.value.trim(); field.value = "";
  const identity = await (await request("/session", {}, credential)).json();
  key = identity.key; sessionStorage.setItem(keyName, key); await showWorkspace(identity);
}, "submit");
handle(byId("logout"), async () => {
  try { await request("/logout", {}); } finally { reset(); }
});
function fields(id) { return new FormData(byId(id)); }
async function household() {
  const current = ++selection, data = fields("lookup");
  const area = byId("household"); area.replaceChildren();
  const caseId = data.get("case").trim();
  const item = await action("household", [data.get("email").trim(), caseId]);
  if (selection !== current) return;
  if (!item) { area.textContent = "No household matches this email."; return; }
  area.append(element("h2", item.email), element("p", "Household " + item.id),
    element("p", (item.emailVerified ? "Verified caregiver" : "Email verification pending") + " · " + item.timeZone));
  area.append(element("h2", "Signed-in devices"));
  if (!item.devices.length) area.append(element("p", "No active devices."));
  for (const device of item.devices) {
    const card = element("article", "");
    card.append(element("h2", device.platform || device.kind), element("p", "Last active " + new Date(device.lastSeen).toLocaleString()),
      button("Sign out device", async () => {
        if (!confirm("Sign this device out of " + item.email + "? Pending offline play may be cleared.")) return;
        await action("sign-out-device", [item.id, device.id, caseId], true); await household(); status("Device signed out.");
      }));
    area.append(card);
  }
}
handle(byId("lookup"), household, "submit");
handle(byId("invite"), async () => {
  byId("issued").hidden = true; byId("link").value = "";
  const data = fields("invite");
  byId("link").value = await action("invite", [data.get("email").trim().toLowerCase(), data.get("case").trim()]);
  byId("issued").hidden = false; status("Invitation issued.");
}, "submit");
handle(byId("copy"), async () => {
  try { await navigator.clipboard.writeText(byId("link").value); status("Invitation copied."); }
  catch { byId("link").select(); status("Select Copy to copy the invitation."); }
});
async function queue(role) {
  const current = ++selection;
  const consent = role === "consent";
  const area = byId(consent ? "consents" : "requests");
  area.replaceChildren();
  const pending = await action(consent ? "consent-queue" : "privacy-queue", []);
  if (selection !== current || tab !== role) return;
  if (!pending.length) { area.append(element("p", "No pending " + (consent ? "consent reviews." : "privacy requests."))); return; }
  for (const item of pending) {
    const card = element("article", "");
    card.append(element("h2", consent ? item.scope + " consent" : item.action + " request"),
      element("p", "Household " + item.householdId + (item.childId ? " · Child " + item.childId : "")),
      element("p", consent ? "Notice " + item.notice + " · Submitted " + new Date(item.submittedAt).toLocaleDateString() :
        "Request " + item.id + " · Due " + new Date(item.expectedBy).toLocaleDateString()));
    const controls = element("div", ""); controls.className = "actions";
    if (consent) {
      const label = element("label", "Review case UUID"), field = document.createElement("input");
      field.required = true; label.append(field); controls.append(label);
      let revision;
      const decisions = [["approve", "Approve"], ["needs-correction", "Request correction"]].map(([name, caption]) =>
        button(caption, async () => {
          if (!revision || !field.reportValidity() || !confirm(caption + " for this child’s " + item.scope + " consent after reviewing the signed form?")) return;
          await action(name, [item.childId, item.scope, field.value.trim(), revision], true);
          await queue(role);
          status("Review decision recorded.");
        }));
      function clearReview() {
        revision = null;
        for (const decision of decisions) decision.disabled = true;
      }
      clearReview();
      field.addEventListener("input", clearReview);
      controls.append(button("Download form", async () => {
        if (!field.reportValidity()) return;
        clearReview();
        const caseId = field.value.trim();
        const exported = await action("export-form", [item.childId, item.scope, caseId]);
        if (field.value.trim() !== caseId) return;
        revision = exported;
        for (const decision of decisions) decision.disabled = false;
      }), ...decisions);
    } else {
      if (item.action === "review") controls.append(button("Download review data", async () => {
        if (confirm("Have you verified who requested this data and matched the request scope?")) await action("export-data", [item.id], true);
      }));
      controls.append(button("Fulfill verified request", async () => {
        if (!confirm("Have you verified the requester and scope? Fulfill this " + item.action + " request now?")) return;
        await action("fulfill", [item.id], true); await queue(role); status("Request fulfilled.");
      }));
    }
    card.append(controls); area.append(card);
  }
}
for (const role of ["consent", "privacy"]) handle(byId("refresh-" + role), () => queue(role));
if (key) request("/session", {}).then(response => response.json()).then(showWorkspace).catch(error => { reset(); status(error.message); });
