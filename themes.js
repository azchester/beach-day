(() => {
  "use strict";

  const storageKey = "snapdly-play-theme";
  const themes = [{ id: "beach", name: "Beach Day", artwork: "/assets/puzzles/02-sandcastle.jpg" }];
  let selected;
  try { selected = themes.find(theme => theme.id === localStorage.getItem(storageKey)); } catch { /* Storage is optional. */ }

  function choose(onSelect) {
    const dialog = document.createElement("dialog");
    dialog.className = "theme-picker";
    dialog.setAttribute("aria-labelledby", "theme-heading");
    const heading = document.createElement("h2");
    heading.id = "theme-heading";
    heading.textContent = "Choose a theme";
    dialog.append(heading);
    for (const theme of themes) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "theme-card";
      card.setAttribute("aria-label", "Play " + theme.name);
      const image = document.createElement("img");
      image.src = theme.artwork;
      image.alt = "";
      const caption = document.createElement("span");
      caption.textContent = theme.name;
      card.append(image, caption);
      card.addEventListener("click", () => {
        selected = theme;
        try { localStorage.setItem(storageKey, theme.id); } catch { /* Still allow play on this visit. */ }
        dialog.close();
        if (onSelect) onSelect();
      });
      dialog.append(card);
    }
    if (selected || !onSelect) {
      const back = document.createElement("button");
      back.type = "button";
      back.className = "theme-back";
      back.textContent = "Back";
      back.addEventListener("click", () => dialog.close());
      dialog.append(back);
    } else {
      const back = document.createElement("a");
      back.className = "theme-back";
      back.href = "/?tablet=1";
      back.textContent = "Back to profiles";
      dialog.append(back);
      dialog.addEventListener("cancel", event => { event.preventDefault(); back.click(); });
    }
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    document.body.append(dialog);
    dialog.showModal();
  }

  for (const button of document.querySelectorAll("[data-choose-theme]")) {
    button.addEventListener("click", () => choose());
  }
  window.SnapdlyThemes = {
    enterMenu() {
      document.getElementById("menu-themes").hidden = false;
      if (!selected) choose(() => document.querySelector(".exhibit.is-on")?.focus());
    }
  };
})();
