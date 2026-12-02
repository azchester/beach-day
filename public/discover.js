(() => {
  "use strict";
  const games = {
    picnic: ["Your child hosts a picnic and gives each guest a plate, cup, fork and napkin. Figuring out who still needs a cup is practice matching one item to one person, an early math skill.", "A Beach Picnic board with a plate, cup, fork, and napkin to place."],
    "sound-hunt": ["Your child taps pictures to hear their names, then pairs words that start with the same sound. A second activity connects that sound to a letter, a first step toward reading.", "A Sound Hunt board shows an uppercase letter and illustrated spoken-word choices."],
    tidy: ["Your child groups beach treasures by kind, color or size. When the rule changes, they practice looking at a familiar object in a new way.", "Shells, rocks and sandcastles sit above sorting areas in Tide Pool Tidy."],
    path: ["Your child plans a route for a crab to reach its bucket. A new rock can block yesterday’s shortcut, giving them a reason to rethink their next move.", "A Crab Path grid with rocks, a bucket and a red crab."],
    puzzle: ["Your child uses shapes, edges and bits of a picture to work out where each piece belongs. They start with nine pieces and can work up to a 25-piece puzzle.", "A scattered Beach Puzzle with a picture guide and a beach towel."],
    paint: ["Matching the mark on a paint pot to the same mark in a picture fills that space with color. Your child practices recognizing symbols as the scene takes shape.", "The Sun picture in Paint by Number with labeled paint pots below it."],
    crayon: ["Your child picks a beach scene and draws freely. They can study the ridges of a shell, sketch what they see or invent something of their own. The finished drawing stays on the tablet.", "An open shell drawing in Crayon with drawing tools and a row of colors."]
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
