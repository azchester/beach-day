(() => {
  "use strict";
  const games = {
    picnic: ["Your child gives each guest a plate, cup, fork and napkin. When someone new pulls up a seat, can your host spot what’s missing?", "A Beach Picnic board with a plate, cup, fork, and napkin to place."],
    "sound-hunt": ["Tap a picture to hear its name. Which other word starts with the same sound? Your child can listen again, then try matching a sound to its letter.", "A Sound Hunt board shows an uppercase letter and illustrated spoken-word choices."],
    tidy: ["First the shells go together. Now the rule is color. Watch what happens when the very same shell belongs in a different pile.", "Shells, rocks and sandcastles sit above sorting areas in Tide Pool Tidy."],
    path: ["A rock is in the way. Your child can try a detour, ask for a hint and steer the crab back to its bucket.", "A Crab Path grid with rocks, a bucket and a red crab."],
    puzzle: ["Pick a beach picture and piece it together, starting with nine pieces. As your child gets the hang of it, they can unlock sixteen pieces, then twenty-five, and still come back to a favorite.", "A scattered Beach Puzzle with a picture guide and a beach towel."],
    paint: ["Find the paint pot with the matching mark, then tap to fill in that part of the picture. A patch of color at a time, a beach scene takes shape.", "The Sun picture in Paint by Number with labeled paint pots below it."],
    crayon: ["Leave the lines behind and draw whatever comes to mind. A shell is there for a closer look if your artist wants one. Tap Done to save the drawing on the tablet.", "An open shell drawing in Crayon with drawing tools and a row of colors."]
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
