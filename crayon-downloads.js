(() => {
  "use strict";

  const unbase64 = text => Uint8Array.from(atob(text), byte => byte.charCodeAt(0));

  async function authorize(path, data) {
    const response = await fetch("/api/" + path, {
      cache: "no-store", signal: AbortSignal.timeout(5000),
      ...(data ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) } : {})
    });
    if (!response.ok) throw new Error("Caregiver access is unavailable.");
    return response.json();
  }

  async function reconcile(expectedDevice) {
    await BeachPilot.openStorage();
    const state = await authorize("player/state");
    if (!expectedDevice || expectedDevice !== state.deviceId) throw new Error("The tablet session changed.");
    await BeachPilot.rememberOfflinePlayer(state);
    await BeachPilot.loadDevice(state);
  }

  async function open(element, { deviceId, active, remaining }) {
    const session = await authorize("session");
    if (!session.parent || !session.emailVerified || session.deviceId !== deviceId || !active()) return;
    const allowed = new Map(session.children.filter(child => child.eligible).map(child => [child.id, child]));
    const drawings = await BeachPilot.drawingEnvelopes();
    if (!active()) return;
    element.replaceChildren();
    for (const drawing of drawings) {
      if (drawing.deviceId !== deviceId || !allowed.has(drawing.childId)) continue;
      const item = document.createElement("li");
      const date = new Date(drawing.createdAt).toLocaleDateString();
      item.textContent = (allowed.get(drawing.childId).nickname || "Child") + " · " + date + " ";
      const { childId, createdAt, ephemeral, nonce } = drawing;
      const drawingId = drawing.id.slice(8);
      const name = "snapdly-" + drawingId + ".png";
      const status = document.createElement("span");
      status.setAttribute("role", "status");
      let busy = false;
      const freshKey = () => authorize("parent/drawing-key", { childId, deviceId, drawingId, createdAt, ephemeral, nonce });
      function action(label, handle) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;
        button.addEventListener("click", async () => {
          if (busy || !active() || !element.contains(item)) return;
          busy = button.disabled = true;
          status.textContent = "";
          try {
            await handle();
          } catch {
            if (active()) status.textContent = " Reconnect and unlock caregiver access to continue.";
          } finally { busy = button.disabled = false; }
        });
        item.append(button);
      }
      action("Save PNG", async () => {
        const native = window.SnapdlyNative && window.Capacitor.Plugins.SnapdlyDrawingExport;
        if (window.SnapdlyNative && !native) throw new Error("The native drawing picker is unavailable.");
        // The OS picker may hide the web view. Reauthorize the original drawing after it returns.
        const token = native && (await native.pick({ name, validFor: remaining() }))?.token;
        const canSave = () => native ? token && navigator.onLine && remaining() > 0 : active() && element.contains(item);
        if (!canSave()) return;
        const grant = await freshKey();
        if (!canSave()) return;
        const key = await crypto.subtle.importKey("raw", unbase64(grant.key), "AES-GCM", false, ["decrypt"]);
        const info = new TextEncoder().encode(JSON.stringify(["snapdly-drawing-v1", deviceId, childId, drawingId, createdAt]));
        const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unbase64(nonce), additionalData: info }, key, drawing.ciphertext);
        const bytes = new Uint8Array(plaintext);
        let png;
        try { png = new TextDecoder().decode(bytes); } finally { bytes.fill(0); }
        if (!png.startsWith("data:image/png;base64,") || !canSave()) return;
        if (native) {
          const { saved } = await native.save({ token, png: png.slice(22) });
          if (saved && active()) status.textContent = " Drawing saved.";
        } else {
          const link = document.createElement("a");
          link.href = png;
          link.download = name;
          link.click();
        }
      });
      action("Delete from tablet", async () => {
        await freshKey();
        if (!active() || !element.contains(item)) return;
        const tx = BeachPilot.db.transaction("records", "readwrite");
        tx.objectStore("records").delete(drawing.id);
        await new Promise((resolve, reject) => {
          tx.oncomplete = resolve;
          tx.onabort = tx.onerror = () => reject(tx.error);
        });
        if (active()) await open(element, { deviceId, active, remaining });
      });
      item.append(status);
      element.append(item);
    }
    if (!element.children.length) {
      const empty = document.createElement("li");
      empty.textContent = "No saved drawings on this tablet.";
      element.append(empty);
    }
  }

  window.CrayonDownloads = { open, reconcile, clear: () => BeachPilot.clearStorage() };
})();
