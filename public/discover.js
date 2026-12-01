(() => {
  "use strict";
  const games = {
    picnic: ["Set a place for a guest, then make sure everyone at the picnic has what they need. Try setting the table together at home.", "A Beach Picnic board with a plate, cup, fork, and napkin to place."],
    "sound-hunt": ["Listen to a picture's name or play it again. In two activities, children match beginning sounds and connect sounds to uppercase letters.", "A Sound Hunt board shows an uppercase letter and illustrated spoken-word choices."],
    tidy: ["Sort the beach treasures by kind, then try sorting them by color, size, or two features together. The same shell can belong to different groups.", "Shells, rocks and sandcastles sit above sorting areas in Tide Pool Tidy."],
    path: ["Guide the crab toward its bucket. When a rock blocks the old route, the child can explore the grid and find another way.", "A Crab Path grid with rocks, a bucket and a red crab."],
    puzzle: ["Choose a beach picture and fit the pieces together. Children start with nine pieces and can work toward puzzles with sixteen or twenty-five.", "A scattered Beach Puzzle with a picture guide and a beach towel."],
    paint: ["Match the mark on a paint pot to the same mark in the picture. Children fill the scene one region at a time.", "The Sun picture in Paint by Number with labeled paint pots below it."],
    crayon: ["Choose a beach scene and draw freely. Tapping Done saves the page on the tablet. A caregiver can export a copy from that device.", "An open shell drawing in Crayon with drawing tools and a row of colors."]
  };
  const buttons = document.querySelectorAll(".game-choices button");
  for (const button of buttons) {
    button.addEventListener("click", () => {
      const id = button.dataset.game;
      const [description, alt] = games[id];
      for (const choice of buttons) choice.setAttribute("aria-pressed", String(choice === button));
      document.getElementById("game-title").textContent = button.textContent;
      document.getElementById("game-description").textContent = description;
      const image = document.getElementById("game-image");
      image.alt = alt;
      image.src = "/assets/marketing/" + id + ".jpg";
    });
  }
})();
