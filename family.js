(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  const panels = ["account", "connect", "pair", "picker", "unlock", "caregiver", "policy", "public-remove"];
  const entryUrl = new URL(location.href);
  const fragment = new URLSearchParams(entryUrl.hash.slice(1));
  const query = entryUrl.searchParams;
  if (["verify", "reset"].some(key => query.has(key) || fragment.has(key))) {
    for (const key of ["verify", "reset"]) {
      query.delete(key);
      fragment.delete(key);
    }
    entryUrl.hash = fragment.toString();
    history.replaceState(null, "", entryUrl);
  }
  const connect = query.get("connect") === "1";
  const authResult = query.get("auth");
  let authOptions;
  let activePairing;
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
  let sessionCheck;
  let sessionEpoch = 0;
  let downloadsRequest = 0;
  let unlockTimer;
  const signedInMarker = "snapdly-tablet-authorized";
  const avatarDialog = byId("avatar-dialog");
  const avatarStatus = byId("avatar-status");
  const portal = window.SnapdlyPortal?.createPortal({ api, run, refresh, message, childName, action });
  const nativeBackend = window.SnapdlyNative && document.querySelector('meta[name="snapdly-backend"]')?.content;
  const ipadGoogle = nativeBackend && window.Capacitor?.getPlatform() === "ios"
    && window.Capacitor.isPluginAvailable("SnapdlyGoogleSignIn");
  if (window.SnapdlyNative) document.querySelector(".discover-link").hidden = true;

  function isTablet() {
    return window.SnapdlyNative === true || query.get("tablet") === "1" || state.kind === "tablet";
  }

  function markedTablet() {
    try { return localStorage.getItem(signedInMarker) === "1"; } catch { return false; }
  }

  function markTablet(value) {
    try {
      if (value) localStorage.setItem(signedInMarker, "1");
      else localStorage.removeItem(signedInMarker);
    } catch { /* The current session still identifies a signed-in tablet. */ }
  }

  function closeDownloads() {
    ++downloadsRequest;
    byId("tablet-downloads").open = false;
    byId("tablet-downloads").hidden = true;
    byId("tablet-download-list").replaceChildren();
    message("", byId("tablet-download-status"));
  }

  function caregiverActive() {
    return state.parent && !document.hidden && navigator.onLine &&
      Date.now() < state.unlockWallDeadline && performance.now() < state.unlockMonotonicDeadline;
  }

  function clearCaregiverDetails() {
    closeDownloads();
    clearFamilyPicnic();
    if (avatarDialog.open) closeAvatar();
    if (nicknameDialog.open) nicknameDialog.close();
    if (removeDialog.open) removeDialog.close();
    nicknameChild = null;
    removal = null;
    byId("child-form").reset();
    byId("nickname-form").reset();
    byId("nickname-title").textContent = "Edit nickname";
    byId("avatar-title").textContent = "snapdly avatar";
    byId("remove-title").textContent = "Request deletion";
    for (const id of ["nickname-status", "remove-status", "family-status"]) message("", byId(id));
    byId("child-list").replaceChildren();
  }

  function lockLocalCaregiver() {
    if (!state.pilot || !state.parent) return;
    ++sessionEpoch;
    clearTimeout(unlockTimer);
    state = { ...state, parent: false, children: [] };
    clearCaregiverDetails();
    portal?.update(state, isTablet());
    showUnlock();
  }

  async function checkSession() {
    if (!state.pilot || !state.signedIn || document.hidden || sessionCheck || busy) return;
    const epoch = sessionEpoch;
    sessionCheck = api("session")
      .then(next => {
        if (epoch !== sessionEpoch || busy) return;
        const changed = JSON.stringify(next.children) !== JSON.stringify(state.children);
        if (!next.signedIn || next.parent !== state.parent || next.deviceId !== state.deviceId ||
            next.pinSetup !== state.pinSetup || changed) return refresh(next);
      })
      .catch(() => { if (epoch === sessionEpoch) lockLocalCaregiver(); })
      .finally(() => { sessionCheck = null; });
    await sessionCheck;
  }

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
    const requestedAt = Date.now(), monotonicStart = performance.now();
    const response = await fetch(`/api/${path}`, options);
    const result = await response.json();
    if (!response.ok) {
      const error = new Error(result.error || "Something went wrong. Try again.");
      error.status = response.status;
      throw error;
    }
    if (path === "session" && result.pilot && result.parent) {
      const remaining = result.parentUntil - result.serverTime;
      result.unlockWallDeadline = requestedAt + remaining;
      result.unlockMonotonicDeadline = monotonicStart + remaining;
    }
    return result;
  }

  function showPanel(name) {
    document.body.dataset.panel = name;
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
    img.src = `/assets/${pictures[icon][1]}`;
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
      if ([401, 403].includes(error.status) && !byId("caregiver-panel").hidden) {
        try {
          await refresh();
          if (state.signedIn && !state.parent) showUnlock();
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
      if (state.pilot && BeachPilot.loadedDevice !== state.deviceId) {
        await window.CrayonDownloads.reconcile(state.deviceId);
      }
      await api("player/select", { childId: child.id });
      location.assign("/games");
    });
  }

  function renderPicker() {
    const picker = byId("profile-picker");
    picker.replaceChildren();
    const children = state.children.filter(child => !state.pilot || child.eligible);
    for (const child of children) {
      const label = document.createElement("span");
      label.textContent = childName(child);
      const button = action("", "profile-card", event => play(child, event.currentTarget));
      button.append(picture(child.icon), label);
      button.setAttribute("aria-label", `Play as ${childName(child)}`);
      picker.append(button);
    }
    byId("empty-picker").hidden = children.length !== 0;
    byId("empty-picker").textContent = state.pilot
      ? "Open the caregiver profile to finish setup or check consent status."
      : "Open the caregiver profile to add a player.";
    showPanel("picker");
  }

  function requestRemoval(child) {
    if (busy) return;
    if (state.pilot && portal) {
      portal.requestPrivacy(child?.id || "", "remove");
      return;
    }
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
    const photoAllowed = !state.pilot || ["approved", "confirmed"].includes(avatarChild?.photoConsent);
    byId("avatar-mode-note").hidden = !status;
    byId("avatar-mode-note").textContent = !photoAllowed
      ? "Confirmed photo consent is required to upload a photo. Your child can play with the default character."
      : mode === "sample"
      ? "Local sample mode uses example illustrations. Use a sample picture to try the flow."
      : mode && mode !== "off"
        ? "Choose a photo of this child. snapdly removes the source when you save the avatar."
        : "New illustrations are unavailable. You can review or delete a saved avatar.";
    byId("saved-avatar").hidden = !saved;
    showImage("saved-avatar-image", saved);
    byId("avatar-photo-label").textContent = saved ? "Choose a replacement photo" : "Choose a photo";
    byId("avatar-photo-form").hidden = !photoAllowed || !mode || mode === "off" || pending;
    byId("avatar-preview").hidden = !ready;
    showImage("avatar-preview-image", status?.previewUrl);
    byId("avatar-actions").hidden = !status?.draftId;
    byId("approve-avatar").hidden = !ready;
    byId("approve-avatar").textContent = saved ? "Approve replacement" : "Approve and save";
    byId("regenerate-avatar").hidden = pending;
    const avatarMessages = {
      pending: state.pilot ? "Your avatar request is running in the background. You can close this window and check back." : "Drawing the avatar…",
      failed: "The illustration couldn’t be made. Try again or choose a new photo.",
      expired: "This draft expired. Choose a new photo to start again."
    };
    message(avatarMessages[status?.status] || "", avatarStatus);
    clearTimeout(avatarPoll);
    if (pending) avatarPoll = setTimeout(refreshAvatar, state.pilot ? 2500 : 900);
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
    byId("avatar-title").textContent = `${childName(child)}’s snapdly avatar`;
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
    if (!state.pilot && avatarChild && avatarState?.draftId) {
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
    const request = ++avatarRequest;
    clearTimeout(avatarPoll);
    message(action === "photo" ? "Uploading photo…" : "", avatarStatus);
    const controls = avatarDialog.querySelectorAll("button, input");
    controls.forEach(control => { control.disabled = true; });
    try {
      const next = await api(avatarPath(action), data);
      if (request !== avatarRequest || !avatarDialog.open) return;
      byId("confirm-remove-avatar").hidden = true;
      paintAvatar(next);
      if (confirmation) {
        message(confirmation, avatarStatus);
        await refresh();
        if (!state.parent && avatarDialog.open) closeAvatar();
      }
    } catch (error) {
      if (request !== avatarRequest || !avatarDialog.open) return;
      if (error.status === 401 || error.status === 403) {
        closeAvatar();
        await refresh();
        message(error.message);
      } else {
        try {
          const next = await api(avatarPath());
          if (request === avatarRequest && avatarDialog.open) paintAvatar(next);
        } catch { /* Keep the current view when offline. */ }
        if (request === avatarRequest && avatarDialog.open) message(error.message, avatarStatus);
      }
    } finally {
      if (action === "photo" || action === "approve" || action === "discard" || action === "delete") byId("avatar-photo-form").reset();
      controls.forEach(control => { control.disabled = false; });
      avatarBusy = false;
    }
  }

  let familyPicnicView;
  function clearFamilyPicnic() {
    familyPicnicView = null;
    const dialog = byId("family-picnic-manage");
    if (dialog.open) dialog.close();
    byId("family-picnic-title").textContent = "Family picnic";
    byId("family-picnic-info").replaceChildren();
    const link = byId("family-picnic-link");
    link.value = "";
    link.hidden = true;
    byId("family-picnic-invite").onclick = null;
    byId("family-picnic-end").onclick = null;
  }

  function manageFamilyPicnic(child) {
    const view = { childId: child.id };
    familyPicnicView = view;
    const dialog = byId("family-picnic-manage");
    const link = byId("family-picnic-link");
    dialog.onclose = () => { if (!dialog.open) clearFamilyPicnic(); };
    const status = byId("family-picnic-info");
    const invite = byId("family-picnic-invite");
    const end = byId("family-picnic-end");
    const dismiss = dialog.querySelector("form button");
    invite.disabled = end.disabled = dismiss.disabled = false;
    byId("family-picnic-title").textContent = "Family picnic for " + childName(child);
    link.hidden = true;
    link.value = "";
    status.textContent = "Invite one trusted person to set a picnic table with this child on a second device. The invited person sees the shared table. Creating an invitation replaces any current picnic for this child. It expires after 30 minutes.";
    const work = async (action) => {
      dismiss.disabled = true;
      invite.disabled = end.disabled = true;
      try {
        const data = await api("family-picnic/" + action, { childId: child.id });
        if (!dialog.open || familyPicnicView !== view) return;
        link.value = data.url || "";
        link.hidden = !data.url;
        status.textContent = data.url ? "Share this one-use link with your family member. On the child’s tablet, open Games and choose Join family picnic." : "The picnic and invitation have ended.";
        if (data.url) { link.focus(); link.select(); }
      } catch (error) { if (familyPicnicView === view) status.textContent = error.message; }
      finally { if (familyPicnicView === view) invite.disabled = end.disabled = dismiss.disabled = false; }
    };
    invite.onclick = () => work("invite");
    end.onclick = () => work("revoke");
    dialog.showModal();
  }

  function renderCaregiver() {
    const list = byId("child-list");
    const pilot = state.pilot;
    const tablet = isTablet();
    byId("caregiver-theme").hidden = !pilot || !tablet || !state.children.some(child => child.eligible);
    const verified = !pilot || state.emailVerified;
    byId("tablet-downloads").hidden = !pilot || !tablet || !verified || !state.children.some(child => child.eligible) || !window.CrayonDownloads;
    byId("caregiver-title").textContent = pilot ? "Parent portal" : "Caregiver profile";
    byId("children-title").hidden = !pilot;
    byId("setup-notice").hidden = !pilot;
    byId("child-form").hidden = !verified;
    byId("child-nickname-label").hidden = Boolean(pilot);
    byId("child-nickname").hidden = Boolean(pilot);
    byId("child-age-label").hidden = !pilot;
    byId("child-age-label").querySelector("input").required = Boolean(pilot);
    byId("add-child").textContent = pilot ? "Start child setup" : "Add child";
    if (pilot) {
      byId("setup-next").textContent = !verified
        ? "Sign out and open your caregiver invitation again to finish setup."
        : state.children.some(child => child.eligible)
          ? tablet ? "Choose an approved child to begin playing." : "On the tablet, sign in to snapdly with this caregiver account and choose an approved child."
          : "Start setup for a child, then submit core consent. Play becomes available after consent is confirmed.";
    }
    list.replaceChildren();
    for (const child of state.children) {
      const eligible = !pilot || child.eligible;
      const row = document.createElement("li");
      const info = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = childName(child);
      info.append(name);
      const controls = document.createElement("div");
      controls.className = "child-actions";
      row.append(picture(child.icon), info, controls);
      if (eligible && (!pilot || tablet)) {
        const playLabel = child.hasAvatar ? "Play" : "Play with default";
        const playButton = action(playLabel, "btn family-secondary", event => play(child, event.currentTarget));
        playButton.setAttribute("aria-label", `${playLabel} as ${childName(child)}`);
        controls.append(playButton);
      }
      if (pilot && portal) {
        const consent = document.createElement("p");
        consent.className = "family-note";
        consent.textContent = portal.consentSummary(child);
        info.append(consent);
        if (eligible) {
          const character = document.createElement("p");
          character.className = "family-note";
          character.textContent = child.hasAvatar ? "Approved avatar" : "Default character";
          info.append(character);
          const edit = action("Edit nickname", "family-link", () => openNickname(child));
          edit.setAttribute("aria-label", "Edit nickname for " + childName(child));
          controls.append(edit);
          if (verified && state.familyPicnic) {
            const manage = action("Family picnic", "family-link", () => manageFamilyPicnic(child));
            manage.setAttribute("aria-label", "Family picnic for " + childName(child));
            controls.append(manage);
          }
        }
        if (verified) {
          for (const [scope, status, initial] of [
            ["core", child.coreConsent, "Submit core consent"],
            ["photo", child.photoConsent, "Optional photo consent"]
          ]) {
            if (["confirmed", "approved"].includes(status)) continue;
            if (status === "pending" && child[scope + "ConsentMethod"] === "email-plus") continue;
            const label = status === "pending" ? "Update signed " + scope + " form" : initial;
            const button = action(label, "family-link", () => portal.openConsent(child, scope));
            button.setAttribute("aria-label", label + " for " + childName(child));
            controls.append(button);
          }
        }
      }
      const photoAllowed = !pilot || ["confirmed", "approved"].includes(child.photoConsent);
      if (eligible && (child.hasAvatar || (photoAllowed && state.avatarMode !== "off"))) {
        const avatarLabel = child.hasAvatar ? "Manage avatar" : "Create avatar";
        const avatarButton = nativeBackend ? document.createElement("a") : action(avatarLabel, "family-link", () => openAvatar(child));
        if (nativeBackend) {
          avatarButton.className = "family-link";
          avatarButton.textContent = avatarLabel + " on the caregiver website";
          avatarButton.href = new URL("/?view=children", nativeBackend).href;
          avatarButton.target = "_blank";
          avatarButton.rel = "noopener";
        }
        avatarButton.setAttribute("aria-label", `${avatarLabel} for ${childName(child)}`);
        controls.append(avatarButton);
      }
      const removeButton = action("Request profile deletion", "family-link", () => requestRemoval(child));
      removeButton.setAttribute("aria-label", `Request profile deletion for ${childName(child)}`);
      if (verified) controls.append(removeButton);
      list.append(row);
    }
    const unused = Object.keys(pictures).find(icon => !state.children.some(child => child.icon === icon));
    byId("icon-picker").querySelector(`input[value="${unused || "crab"}"]`).checked = true;
    showPanel("caregiver");
  }

  async function refresh(checkedState) {
    if (location.pathname === "/privacy" || location.pathname === "/account-deletion") {
      showPanel(location.pathname === "/privacy" ? "policy" : "public-remove");
      return;
    }
    const epoch = ++sessionEpoch;
    const next = checkedState?.signedIn !== undefined ? checkedState : await api("session");
    if (epoch !== sessionEpoch) return;
    const clear = !next.signedIn && (markedTablet() || (isTablet() && state.signedIn && state.pilot));
    const sessionChanged = Boolean(state.deviceId && next.deviceId !== state.deviceId);
    if (sessionChanged || JSON.stringify(next.children) !== JSON.stringify(state.children)) closeDownloads();
    state = next;
    clearTimeout(unlockTimer);
    if (state.pilot && state.parent) {
      const remaining = Math.min(state.unlockWallDeadline - Date.now(), state.unlockMonotonicDeadline - performance.now());
      if (!caregiverActive()) { lockLocalCaregiver(); return; }
      unlockTimer = setTimeout(lockLocalCaregiver, remaining);
    }
    document.querySelector(".portal-footer").hidden = !state.pilot;
    if (!state.signedIn || !state.parent || sessionChanged) {
      clearCaregiverDetails();
      portal?.update(state, isTablet());
    } else if (familyPicnicView && (!state.familyPicnic ||
        !state.children.some(child => child.id === familyPicnicView.childId && child.eligible))) {
      clearFamilyPicnic();
    }
    if (clear) {
      try {
        await window.CrayonDownloads?.clear();
        markTablet(false);
      } catch {
        message("The session ended. Restart snapdly to finish clearing local play data.");
      }
    }
    if (isTablet() && state.signedIn && state.pilot) {
      markTablet(true);
      try {
        await window.CrayonDownloads?.reconcile?.(state.deviceId);
      } catch {
        message("This tablet couldn’t refresh its saved drawings. Reopen snapdly to try again.");
      }
    }
    if (epoch !== sessionEpoch) return;
    portal?.update(state, isTablet());
    if (connect) {
      await renderSignIn();
      return;
    }
    if (invite || !state.signedIn) {
      if (!activePairing) await renderSignIn();
    } else if (state.parent) {
      renderCaregiver();
    } else if (state.pinSetup || window.SnapdlyPortal?.reportPath() || (state.pilot && !isTablet())) {
      showUnlock();
    } else {
      renderPicker();
    }
  }

  let googleSignIn;
  let firebaseLoading;

  function prepareGoogleSignIn(config, container) {
    const button = container.querySelector("button");
    if (!button || googleSignIn) return;
    button.disabled = true;
    firebaseLoading ||= Promise.all([
      import("https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js")
    ]).then(([{ initializeApp }, sdk]) => {
      const auth = sdk.initializeAuth(initializeApp(config), { persistence: sdk.inMemoryPersistence });
      const provider = new sdk.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      googleSignIn = async () => {
        try {
          const credential = await sdk.signInWithPopup(auth, provider, sdk.browserPopupRedirectResolver);
          return await credential.user.getIdToken();
        } catch (error) {
          if (error.code === "auth/popup-blocked") throw new Error("Allow pop-ups for Snapdly and try again.");
          if (error.code === "auth/popup-closed-by-user") throw new Error("Google sign-in was closed. Try again when you’re ready.");
          throw new Error("Google sign-in could not finish. Try again.");
        } finally {
          await sdk.signOut(auth);
        }
      };
    });
    firebaseLoading.then(() => { button.disabled = false; }).catch(() => {
      message("Google sign-in couldn’t load. Check your connection and reload this page.");
    });
  }

  async function renderSignIn() {
    const options = await (authOptions ||= api("auth/providers").catch(error => {
      authOptions = null;
      throw error;
    }));
    const { providers } = options;
    const available = providers.some(provider => provider.enabled);
    if (connect) {
      const connected = authResult === "connected";
      byId("connect-form").hidden = connected || !available;
      byId("connect-done").hidden = !connected;
      byId("connect-unavailable").hidden = connected || available;
      byId("back-to-sign-in").href = "/" + (invite ? location.hash : "");
      byId("connect-providers").replaceChildren(...providers.map(({ id, label }) => {
        const button = document.createElement("button");
        button.className = "btn google-sign-in";
        button.type = "submit";
        button.value = id;
        button.textContent = "Continue with " + label;
        return button;
      }));
      if (!connected && available) prepareGoogleSignIn(options.firebase, byId("connect-providers"));
      showPanel("connect");
      return;
    }
    const joining = !invite && location.pathname === "/join";
    byId("account-title").textContent = invite ? "Set up your household" : joining ? "Use your invitation" : "Caregiver sign-in";
    byId("account-intro").textContent = joining ? "Open the invitation from your pilot organizer, or paste its link below." : "Sign in to manage your household and help your child get ready to play.";
    byId("join-sign-in").hidden = !joining;
    byId("tablet-invitation").hidden = Boolean(invite);
    byId("account-providers").hidden = joining;
    byId("invite-note").hidden = !invite;
    byId("existing-account").hidden = !invite;
    byId("report-sign-in-note").hidden = !window.SnapdlyPortal?.reportPath();
    byId("sso-unavailable").hidden = available;
    byId("start-pairing").hidden = !nativeBackend || ipadGoogle || !available;
    const connectLink = byId("connect-tablet");
    connectLink.href = "/?connect=1" + (invite ? location.hash : "");
    connectLink.hidden = Boolean(nativeBackend) || !available;
    byId("account-providers").replaceChildren(...(nativeBackend && !ipadGoogle ? [] : providers.map(({ id, label, enabled }) => {
      const button = action("Continue with " + label, "btn google-sign-in", event => run(event.currentTarget, () => startSso(id)));
      button.disabled = !enabled;
      return button;
    })));
    if (!nativeBackend && !joining) prepareGoogleSignIn(options.firebase, byId("account-providers"));
    showPanel("account");
  }

  async function startSso(provider, pairing) {
    const returnTo = window.SnapdlyPortal?.reportPath() ? location.pathname
      : query.has("view") ? "/?view=" + query.get("view") : "/";
    const idToken = ipadGoogle
      ? (await window.Capacitor.Plugins.SnapdlyGoogleSignIn.signIn()).idToken
      : await googleSignIn();
    const { url } = await api("auth/start", {
      provider, idToken, pairing, invite, returnTo, kind: isTablet() ? "tablet" : "web",
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
    });
    if (ipadGoogle) {
      clearInvite();
      await refresh();
    } else {
      location.assign(url);
    }
  }

  async function pollPairing(pairing) {
    if (activePairing !== pairing) return;
    try {
      const { pending } = await api("auth/claim", pairing);
      if (activePairing !== pairing) return;
      if (pending) {
        setTimeout(() => pollPairing(pairing), 2000);
      } else {
        activePairing = null;
        clearInvite();
        await refresh();
      }
    } catch (error) {
      if (activePairing !== pairing) return;
      if (!error.status) {
        setTimeout(() => pollPairing(pairing), 3000);
        return;
      }
      activePairing = null;
      await renderSignIn();
      message(error.message);
    }
  }

  function showUnlock() {
    const setup = state.pinSetup;
    const confirm = byId("confirm-pin");
    byId("unlock-title").textContent = setup ? "Set up your caregiver PIN" : "Unlock caregiver controls";
    byId("pin-setup-note").hidden = !setup;
    byId("confirm-pin-label").hidden = !setup;
    confirm.hidden = !setup;
    confirm.disabled = !setup;
    confirm.required = setup;
    byId("unlock-submit").textContent = setup ? "Save caregiver PIN" : "Unlock caregiver controls";
    byId("close-unlock").hidden = Boolean(setup || window.SnapdlyPortal?.reportPath() || (state.pilot && !isTablet()));
    byId("unlock-sign-out").hidden = !byId("close-unlock").hidden;
    showPanel("unlock");
    byId("caregiver-pin").focus();
  }

  let nicknameChild = null;
  const nicknameDialog = byId("nickname-dialog");
  function openNickname(child) {
    nicknameChild = child.id;
    byId("nickname-title").textContent = "Edit nickname for " + childName(child);
    byId("nickname-entry").value = child.nickname;
    message("", byId("nickname-status"));
    nicknameDialog.showModal();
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

  byId("connect-form").addEventListener("submit", event => {
    event.preventDefault();
    const pairing = byId("connect-code").value.replace(/[\s-]/g, "").toUpperCase();
    run(event.submitter, async () => {
      if (!/^[0-9A-F]{12}$/.test(pairing)) throw new Error("Enter the full code shown on the tablet.");
      await startSso(event.submitter.value, pairing);
    });
  });

  byId("start-pairing").addEventListener("click", event => run(event.currentTarget, async () => {
    const pairing = await api("auth/pair", { invite, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" });
    const { origin } = await authOptions;
    const link = byId("pair-link");
    link.href = new URL("/?connect=1", origin);
    link.textContent = new URL(origin).host;
    byId("pair-code").textContent = pairing.code;
    activePairing = pairing;
    showPanel("pair");
    pollPairing(pairing);
  }));

  byId("cancel-pairing").addEventListener("click", event => run(event.currentTarget, async () => {
    activePairing = null;
    await renderSignIn();
  }));

  byId("existing-account").addEventListener("click", event => run(event.currentTarget, async () => {
    clearInvite();
    await refresh();
  }));

  byId("tablet-invite-form").addEventListener("submit", event => {
    event.preventDefault();
    run(event.submitter, async () => {
      const input = byId("tablet-invite-link");
      const link = URL.canParse(input.value.trim()) ? new URL(input.value.trim()) : null;
      const token = link && new URLSearchParams(link.hash.slice(1)).get("invite");
      if (!link || link.origin !== (nativeBackend || location.origin) || link.pathname !== "/" ||
          link.username || link.password || !/^[A-Za-z0-9_-]{43}$/.test(token || "")) {
        input.focus();
        throw new Error("Paste the complete snapdly invitation link from your email.");
      }
      invite = token;
      input.value = "";
      byId("tablet-invitation").open = false;
      await refresh(state);
      byId("account-providers").querySelector("button:enabled")?.focus();
    });
  });

  byId("open-caregiver").addEventListener("click", () => {
    message("");
    showUnlock();
  });
  byId("close-unlock").addEventListener("click", () => {
    byId("unlock-form").reset();
    message("");
    renderPicker();
  });
  byId("unlock-form").addEventListener("submit", event => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    run(event.submitter, async () => {
      await api(state.pinSetup ? "parent/pin" : "parent/unlock", fields);
      form.reset();
      await refresh();
    });
  });

  byId("child-form").addEventListener("submit", event => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    run(event.submitter, async () => {
      if (state.pilot) fields.ageConfirmed = fields.ageConfirmed === "yes";
      const child = await api("children", fields);
      form.reset();
      await refresh();
      message(state.pilot ? "Setup started. Submit core consent for this profile." : `${childName(child)} is ready to play.`);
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
  byId("unlock-sign-out").addEventListener("click", event => run(event.currentTarget, async () => {
    await api("logout", {});
    byId("unlock-form").reset();
    await refresh();
  }));
  byId("setup-refresh").addEventListener("click", event => run(event.currentTarget, refresh));
  byId("nickname-cancel").addEventListener("click", () => nicknameDialog.close());
  byId("nickname-form").addEventListener("submit", event => {
    event.preventDefault();
    const { nickname } = Object.fromEntries(new FormData(event.currentTarget));
    run(event.submitter, async () => {
      try {
        await api("parent/child", { childId: nicknameChild, nickname });
        nicknameDialog.close();
        await refresh();
        message("Nickname saved.");
      } catch (error) {
        message(error.message, byId("nickname-status"));
      }
    });
  });
  byId("tablet-downloads").addEventListener("toggle", async event => {
    if (!event.currentTarget.open || !state.pilot || !caregiverActive() || !isTablet()) return;
    const request = ++downloadsRequest;
    const list = byId("tablet-download-list");
    const status = byId("tablet-download-status");
    message("Loading drawings…", status);
    try {
      const active = () => request === downloadsRequest && caregiverActive() && byId("tablet-downloads").open;
      const { deviceId, unlockWallDeadline, unlockMonotonicDeadline } = state;
      const remaining = () => Math.floor(Math.min(unlockWallDeadline - Date.now(), unlockMonotonicDeadline - performance.now()));
      await window.CrayonDownloads.open(list, { deviceId, active, remaining });
      if (request !== downloadsRequest) list.replaceChildren();
      else message("", status);
    } catch {
      if (request === downloadsRequest) message("Drawings couldn’t be opened. Check the connection or reopen Downloads.", status);
    }
  });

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
    avatarAction("approve", { previewId: avatarState.previewId }, "Avatar saved. snapdly removed the source photo.");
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

  const retryEntry = byId("retry-entry");
  async function load() {
    if (retryEntry.disabled) return;
    retryEntry.disabled = true;
    try {
      if (!retryEntry.hidden) message("");
      await refresh();
      retryEntry.hidden = true;
    } catch {
      message("Reconnect to load your profiles.");
      retryEntry.hidden = false;
    } finally {
      retryEntry.disabled = false;
    }
  }
  retryEntry.addEventListener("click", load);
  window.addEventListener("hashchange", () => {
    invite = new URLSearchParams(location.hash.slice(1)).get("invite");
    load();
  });
  window.addEventListener("pageshow", event => { if (event.persisted) load(); });
  window.addEventListener("online", () => retryEntry.hidden ? checkSession() : load());
  window.addEventListener("offline", lockLocalCaregiver);
  window.addEventListener("pagehide", lockLocalCaregiver);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) lockLocalCaregiver();
    else void checkSession();
  });
  window.setInterval(checkSession, 15_000);
  if (authResult) {
    const url = new URL(location.href);
    url.searchParams.delete("auth");
    history.replaceState(null, "", url);
    const errors = {
      expired: "This sign-in expired. Try again.",
      failed: "Sign-in didn’t complete. Try again.",
      email: "Choose a sign-in account that shares its email address.",
      invite: "Open your invitation and use the account that received it."
    };
    if (Object.hasOwn(errors, authResult)) message(errors[authResult]);
  }
  load();
})();
