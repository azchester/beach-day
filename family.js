(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  const panels = ["account", "picker", "unlock", "caregiver"];
  const pictures = {
    crab: ["Crab", "crab.png"],
    shell: ["Shell", "shell-scallop-peach.png"],
    castle: ["Sandcastle", "sandcastle-turret-sand.png"],
    bucket: ["Bucket", "bucket.png"],
    sun: ["Sun", "sun.png"],
    hut: ["Beach hut", "icon-beach-hut.png"]
  };
  let invite = new URLSearchParams(location.hash.slice(1)).get("invite");
  let state = { signedIn: false };
  let busy = false;
  let removal = null;
  let avatarChild = null;
  let avatarState = null;
  let avatarRequest = 0;
  let avatarPoll;
  let avatarBusy = false;
  const avatarDialog = byId("avatar-dialog");
  const avatarStatus = byId("avatar-status");

  function message(text, target = byId("family-status")) {
    target.textContent = text;
    target.hidden = !text;
  }

  async function api(path, data) {
    const photo = data instanceof File;
    const options = data ? {
      method: "POST",
      headers: { "Content-Type": photo ? data.type : "application/json" },
      body: photo ? data : JSON.stringify(data)
    } : {};
    const response = await fetch(`/api/${path}`, options);
    const result = await response.json();
    if (!response.ok) {
      const error = new Error(result.error || "Something went wrong. Try again.");
      error.status = response.status;
      throw error;
    }
    return result;
  }

  function showPanel(name) {
    panels.forEach(panel => { byId(`${panel}-panel`).hidden = panel !== name; });
  }

  function clearInvite() {
    invite = null;
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  }

  function action(label, className, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = label;
    button.addEventListener("click", onClick);
    return button;
  }

  function picture(icon) {
    const img = document.createElement("img");
    img.alt = "";
    img.src = `assets/${pictures[icon][1]}`;
    return img;
  }

  function childName(child) {
    return child.nickname || pictures[child.icon][0];
  }

  async function run(button, work) {
    if (busy) return;
    busy = true;
    if (button) button.disabled = true;
    message("");
    try {
      await work();
    } catch (error) {
      if (error.status === 403 && !byId("caregiver-panel").hidden) {
        try {
          await refresh();
          if (state.signedIn && !state.parent) showPanel("unlock");
        } catch { /* Keep the current view if the server is unavailable. */ }
      }
      message(error.message);
    } finally {
      busy = false;
      if (button) button.disabled = false;
    }
  }

  function play(child, button) {
    run(button, async () => {
      await api("player/select", { childId: child.id });
      location.assign("/games");
    });
  }

  function renderPicker() {
    const picker = byId("profile-picker");
    picker.replaceChildren();
    for (const child of state.children) {
      const label = document.createElement("span");
      label.textContent = childName(child);
      const button = action("", "profile-card", event => play(child, event.currentTarget));
      button.append(picture(child.icon), label);
      button.setAttribute("aria-label", `Play as ${childName(child)}`);
      picker.append(button);
    }
    byId("empty-picker").hidden = state.children.length !== 0;
    showPanel("picker");
  }

  function requestRemoval(child) {
    if (busy) return;
    message("");
    removal = child ? { scope: "child", childId: child.id } : { scope: "household" };
    byId("remove-title").textContent = child ? `Request removal for ${childName(child)}?` : "Request household account deletion?";
    message("", byId("remove-status"));
    byId("remove-dialog").showModal();
  }

  function avatarPath(action = "") {
    return `avatars/${avatarChild.id}${action ? `/${action}` : ""}`;
  }

  function showImage(id, url) {
    const img = byId(id);
    if (url) {
      if (img.getAttribute("src") !== url) img.src = url;
    } else {
      img.removeAttribute("src");
    }
  }

  function paintAvatar(status) {
    avatarState = status;
    const pending = status?.status === "pending";
    const ready = status?.status === "ready";
    const mode = status?.mode;
    const saved = status?.savedUrl;
    byId("avatar-mode-note").hidden = !status;
    byId("avatar-mode-note").textContent = mode === "sample"
      ? "Local sample mode uses example illustrations. Use a sample picture to try the flow."
      : mode === "openai"
        ? "Choose a photo of this child that you’re allowed to share with the illustration service. Beach Day removes the photo when you save the avatar."
        : "New illustrations are unavailable. You can review or delete a saved avatar.";
    byId("saved-avatar").hidden = !saved;
    showImage("saved-avatar-image", saved);
    byId("avatar-photo-label").textContent = saved ? "Choose a replacement photo" : "Choose a photo";
    byId("avatar-photo-form").hidden = !mode || mode === "off" || pending;
    byId("avatar-preview").hidden = !ready;
    showImage("avatar-preview-image", status?.previewUrl);
    byId("avatar-actions").hidden = !status?.draftId;
    byId("approve-avatar").hidden = !ready;
    byId("approve-avatar").textContent = saved ? "Approve replacement" : "Approve and save";
    byId("regenerate-avatar").hidden = pending;
    message(pending ? "Drawing the avatar…" : status?.status === "failed" ? "The illustration couldn’t be made. Try again or choose a new photo." : "", avatarStatus);
    clearTimeout(avatarPoll);
    if (pending) avatarPoll = setTimeout(refreshAvatar, 900);
  }

  async function refreshAvatar() {
    if (!avatarChild || !avatarDialog.open || avatarBusy) return;
    const request = ++avatarRequest;
    try {
      const result = await api(avatarPath());
      if (request === avatarRequest && avatarDialog.open) paintAvatar(result);
    } catch (error) {
      if (request !== avatarRequest || !avatarDialog.open) return;
      if (error.status === 401 || error.status === 403) {
        closeAvatar();
        await refresh();
        message(error.message);
      } else {
        message(error.message, avatarStatus);
        if (avatarState?.status === "pending") avatarPoll = setTimeout(refreshAvatar, 1800);
      }
    }
  }

  function openAvatar(child) {
    if (busy || avatarDialog.open) return;
    avatarChild = child;
    byId("avatar-title").textContent = `${childName(child)}’s Beach Day avatar`;
    byId("avatar-photo-form").reset();
    byId("confirm-remove-avatar").hidden = true;
    paintAvatar(null);
    avatarDialog.showModal();
    message("Loading avatar…", avatarStatus);
    refreshAvatar();
  }

  function closeAvatar() {
    clearTimeout(avatarPoll);
    ++avatarRequest;
    if (avatarChild && avatarState?.draftId) {
      api(avatarPath("discard"), { draftId: avatarState.draftId }).catch(() => {});
    }
    avatarChild = null;
    byId("avatar-photo-form").reset();
    paintAvatar(null);
    avatarDialog.close();
  }

  async function avatarAction(action, data, confirmation = "") {
    if (avatarBusy || !avatarChild || !avatarState) return;
    avatarBusy = true;
    ++avatarRequest;
    clearTimeout(avatarPoll);
    message(action === "photo" ? "Uploading photo…" : "", avatarStatus);
    const controls = avatarDialog.querySelectorAll("button, input");
    controls.forEach(control => { control.disabled = true; });
    try {
      const next = await api(avatarPath(action), data);
      byId("confirm-remove-avatar").hidden = true;
      paintAvatar(next);
      if (confirmation) {
        message(confirmation, avatarStatus);
        await refresh();
        if (!state.parent && avatarDialog.open) closeAvatar();
      }
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        closeAvatar();
        await refresh();
        message(error.message);
      } else {
        try { paintAvatar(await api(avatarPath())); } catch { /* Keep the current view when offline. */ }
        message(error.message, avatarStatus);
      }
    } finally {
      if (action === "photo" || action === "approve" || action === "discard" || action === "delete") byId("avatar-photo-form").reset();
      controls.forEach(control => { control.disabled = false; });
      avatarBusy = false;
    }
  }

  function renderCaregiver() {
    const list = byId("child-list");
    list.replaceChildren();
    for (const child of state.children) {
      const row = document.createElement("li");
      const name = document.createElement("strong");
      name.textContent = childName(child);
      const playLabel = child.hasAvatar ? "Play" : "Play with default";
      const playButton = action(playLabel, "btn family-secondary", event => play(child, event.currentTarget));
      playButton.setAttribute("aria-label", `${playLabel} as ${childName(child)}`);
      row.append(picture(child.icon), name, playButton);
      if (child.hasAvatar || state.avatarMode !== "off") {
        const avatarLabel = child.hasAvatar ? "Manage avatar" : "Create avatar";
        const avatarButton = action(avatarLabel, "family-link", () => openAvatar(child));
        avatarButton.setAttribute("aria-label", `${avatarLabel} for ${childName(child)}`);
        row.append(avatarButton);
      }
      const removeButton = action("Request profile deletion", "family-link", () => requestRemoval(child));
      removeButton.setAttribute("aria-label", `Request profile deletion for ${childName(child)}`);
      row.append(removeButton);
      list.append(row);
    }
    const unused = Object.keys(pictures).find(icon => !state.children.some(child => child.icon === icon));
    byId("icon-picker").querySelector(`input[value="${unused || "crab"}"]`).checked = true;
    showPanel("caregiver");
  }

  async function refresh() {
    state = await api("session");
    if (invite || !state.signedIn) {
      byId("account-title").textContent = invite ? "Set up your household" : "Caregiver sign-in";
      byId("account-submit").textContent = invite ? "Create caregiver account" : "Sign in";
      byId("invite-note").hidden = !invite;
      byId("existing-account").hidden = !invite;
      byId("account-password").autocomplete = invite ? "new-password" : "current-password";
      byId("account-password").minLength = invite ? 12 : 0;
      showPanel("account");
    } else if (state.parent) {
      renderCaregiver();
    } else {
      renderPicker();
    }
  }

  for (const [icon, [name]] of Object.entries(pictures)) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "icon";
    input.value = icon;
    input.required = true;
    input.setAttribute("aria-label", name);
    label.append(input, picture(icon));
    byId("icon-picker").append(label);
  }

  byId("account-form").addEventListener("submit", event => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    run(event.submitter, async () => {
      await api(invite ? "register" : "login", invite ? { ...fields, invite } : fields);
      clearInvite();
      form.reset();
      await refresh();
    });
  });

  byId("existing-account").addEventListener("click", event => run(event.currentTarget, async () => {
    clearInvite();
    await refresh();
  }));

  byId("open-caregiver").addEventListener("click", () => {
    message("");
    showPanel("unlock");
    byId("unlock-password").focus();
  });
  byId("close-unlock").addEventListener("click", () => {
    byId("unlock-form").reset();
    message("");
    renderPicker();
  });
  byId("unlock-form").addEventListener("submit", event => {
    event.preventDefault();
    const form = event.currentTarget;
    const password = new FormData(form).get("password");
    run(event.submitter, async () => {
      await api("parent/unlock", { password });
      form.reset();
      await refresh();
    });
  });

  byId("child-form").addEventListener("submit", event => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    run(event.submitter, async () => {
      const child = await api("children", fields);
      form.reset();
      await refresh();
      message(`${childName(child)} is ready to play.`);
    });
  });

  byId("lock-caregiver").addEventListener("click", event => run(event.currentTarget, async () => {
    await api("parent/lock", {});
    await refresh();
  }));
  byId("logout").addEventListener("click", event => run(event.currentTarget, async () => {
    await api("logout", {});
    await refresh();
  }));

  byId("close-avatar").addEventListener("click", closeAvatar);
  avatarDialog.addEventListener("cancel", event => {
    event.preventDefault();
    if (!avatarBusy) closeAvatar();
  });
  byId("avatar-photo-form").addEventListener("submit", event => {
    event.preventDefault();
    const photo = byId("avatar-photo").files[0];
    if (photo) avatarAction("photo", photo);
  });
  byId("regenerate-avatar").addEventListener("click", () => {
    avatarAction("regenerate", { draftId: avatarState.draftId });
  });
  byId("approve-avatar").addEventListener("click", () => {
    avatarAction("approve", { previewId: avatarState.previewId }, "Avatar saved. Beach Day removed the source photo.");
  });
  byId("discard-avatar").addEventListener("click", () => {
    avatarAction("discard", { draftId: avatarState.draftId });
  });
  byId("remove-avatar").addEventListener("click", () => { byId("confirm-remove-avatar").hidden = false; });
  byId("cancel-avatar-delete").addEventListener("click", () => { byId("confirm-remove-avatar").hidden = true; });
  byId("delete-avatar").addEventListener("click", () => {
    avatarAction("delete", { savedVersion: avatarState.savedVersion }, "Avatar deleted. The default character is ready to play.");
  });

  const removeDialog = byId("remove-dialog");
  const cancelRemoval = byId("cancel-removal");
  byId("remove-household").addEventListener("click", () => requestRemoval(null));
  cancelRemoval.addEventListener("click", () => removeDialog.close());
  removeDialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  byId("remove-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (busy || !removal) return;
    const submit = event.submitter;
    busy = true;
    submit.disabled = true;
    cancelRemoval.disabled = true;
    message("", byId("remove-status"));
    try {
      const result = await api("deletion-requests", removal);
      removeDialog.close();
      message(result.preview ? "Request saved to the local test outbox." : "Deletion request emailed to the pilot organizer.");
    } catch (error) {
      message(error.message, byId("remove-status"));
    } finally {
      busy = false;
      submit.disabled = false;
      cancelRemoval.disabled = false;
    }
  });

  const load = () => refresh().catch(() => message("Beach Day couldn’t load your profiles. Refresh to try again."));
  window.addEventListener("hashchange", () => {
    invite = new URLSearchParams(location.hash.slice(1)).get("invite");
    load();
  });
  window.addEventListener("pageshow", event => { if (event.persisted) load(); });
  load();
})();
