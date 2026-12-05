(async () => {
  "use strict";
  const reconnect = document.getElementById("pilot-status");
  const games = document.getElementById("exhibits");
  games.hidden = true;
  games.classList.add("hidden");
  try {
    let response, state;
    try { response = await fetch("/api/player/state"); }
    catch { state = await BeachPilot.offlinePlayer(); }
    if (response) {
      if (response.status === 401 || response.status === 403) {
        await BeachPilot.clearStorage();
        location.replace("/?tablet=1");
        return;
      }
      if (!response.ok) throw new Error("Session could not be checked");
      state = await response.json();
      await BeachPilot.openStorage();
      await BeachPilot.rememberOfflinePlayer(state);
    }
    if (!state) throw new Error("Reconnect to open games");
    if (!state.childId || !state.children.some(child => child.id === state.childId && child.eligible)) {
      location.replace("/?tablet=1");
      return;
    }
    let avatar = null;
    if (state.avatar) {
      const image = await fetch(state.avatar).catch(() => null);
      if (image?.ok) avatar = URL.createObjectURL(await image.blob());
    }
    document.getElementById("player-settings").textContent = JSON.stringify({
      pilot: state.access?.plan !== "free", childId: state.childId, difficulty: state.difficulty || {}, avatar,
      allowSoundFixtures: state.allowSoundFixtures === true,
      avatarPath: avatar ? state.avatar : null
    });
    const script = document.createElement("script");
    script.src = "app.js";
    script.addEventListener("load", () => {
      games.hidden = false;
      games.classList.remove("hidden");
    });
    document.body.append(script);
  } catch {
    reconnect.hidden = false;
    reconnect.textContent = "Reconnect to open your games.";
    document.getElementById("choose-profile").hidden = false;
    document.getElementById("choose-profile").classList.remove("hidden");
    window.addEventListener("online", () => location.reload(), { once: true });
  }
})();
