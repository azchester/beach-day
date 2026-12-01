(() => {
  "use strict";

  let exporting = false;

  async function open(element, { deviceId, children }) {
    await BeachPilot.openStorage();
    const allowed = new Map(children.filter(child => child.eligible !== false).map(child => [child.id, child]));
    const drawings = await BeachPilot.drawings();
    element.replaceChildren();
    let count = 0;
    for (const drawing of drawings) {
      if (drawing.deviceId !== deviceId || !allowed.has(drawing.childId)) continue;
      count++;
      const item = document.createElement("li");
      const date = new Date(drawing.createdAt).toLocaleDateString();
      item.textContent = (allowed.get(drawing.childId).nickname || "Child") + " · " + date + " ";
      const name = "Beach-Day-" + drawing.id.slice("drawing:".length) + ".png";
      const save = document.createElement(window.SnapdlyNative ? "button" : "a");
      save.textContent = "Save PNG";
      if (window.SnapdlyNative) {
        save.type = "button";
        const status = document.createElement("span");
        status.setAttribute("role", "status");
        save.addEventListener("click", async () => {
          if (exporting) return;
          exporting = save.disabled = true;
          status.textContent = "";
          try {
            const { saved } = await window.Capacitor.Plugins.SnapdlyDrawingExport.save({
              name, png: drawing.png.slice("data:image/png;base64,".length)
            });
            if (saved) status.textContent = " Drawing saved.";
          } catch {
            status.textContent = " The drawing couldn’t be exported. Try again.";
          } finally {
            exporting = save.disabled = false;
          }
        });
        item.append(save, status);
      } else {
        save.href = drawing.png;
        save.download = name;
        item.append(save);
      }
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Delete from tablet";
      remove.addEventListener("click", async () => {
        await BeachPilot.discard(drawing);
        await open(element, { deviceId, children });
      });
      item.append(" ", remove);
      element.append(item);
    }
    if (!count) {
      const empty = document.createElement("li");
      empty.textContent = "No saved drawings on this tablet.";
      element.append(empty);
    }
  }

  async function reconcile(deviceId, children) {
    if (!deviceId) return;
    await BeachPilot.openStorage();
    await BeachPilot.loadDevice({ deviceId, children });
  }

  window.CrayonDownloads = { open, reconcile, clear: () => BeachPilot.clearStorage() };
})();
