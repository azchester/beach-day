(function (root, factory) {
  "use strict";
  const manifest = factory();
  if (typeof module === "object" && module.exports) module.exports = manifest;
  else root.SoundHuntContent = manifest;
})(globalThis, function () {
  "use strict";

  // The spoken labels follow the approved roster. The pictographs and synthetic
  // clips are engineering fixtures pending educator review as paired assets.
  const roster = {
    A: ["æ", "a", "ant|apple|ax|alligator|astronaut", "🐜 🍎 🪓 🐊 🧑‍🚀"],
    B: ["b", "b", "ball|bear|boat|banana|bed", "⚽ 🐻 ⛵ 🍌 🛏️"],
    C: ["k", "k", "cup|cat|cow|crab|cake", "🥤 🐈 🐄 🦀 🎂"],
    D: ["d", "d", "dog|duck|drum|doll|desk", "🐕 🦆 🥁 🪆 🪑+📚"],
    E: ["ɛ", "E", "egg|elbow|elephant|elf|engine", "🥚 💪 🐘 🧝 🚂"],
    F: ["f", "f", "fish|fan|fork|feet|feather", "🐟 🪭 🍴 👣 🪶"],
    G: ["ɡ", "g", "goat|gate|gum|goose|guitar", "🐐 🚧 🍬 🪿 🎸"],
    H: ["h", "h", "hat|hen|horse|hand|hammer", "🧢 🐔 🐎 ✋ 🔨"],
    I: ["ɪ", "I", "ink|insect|igloo|inchworm|invitation", "🖋️ 🦗 🧊+🏠 🐛 ✉️+🎉"],
    J: ["dʒ", "dZ", "jar|jam|jet|jug|jellyfish", "🫙 🫙+🍓 ✈️ 🏺 🪼"],
    K: ["k", "k", "kite|key|king|kitten|kangaroo", "🪁 🔑 👑 🐈‍⬛ 🦘"],
    L: ["l", "l", "leaf|lamp|lion|lemon|ladder", "🍃 🛋️ 🦁 🍋 🪜"],
    M: ["m", "m", "moon|mat|milk|mitten|mouse", "🌙 🟫 🥛 🧤 🐁"],
    N: ["n", "n", "net|nose|nest|needle|nut", "🥅 👃 🪺 🪡 🌰"],
    O: ["ɑ", "A:", "otter|ox|octopus|olive|ostrich", "🦦 🐂 🐙 🫒 🐦‍⬛"],
    P: ["p", "p", "pig|pen|pan|peach|pie", "🐖 🖊️ 🍳 🍑 🥧"],
    Q: ["k", "kw", "queen|quilt|quail|quarter|question mark", "👸 🛏️ 🐦 🪙 ❓"],
    R: ["ɹ", "r", "ring|rope|rake|rabbit|rainbow", "💍 🪢 🧹 🐇 🌈"],
    S: ["s", "s", "sun|sock|soap|sand|seal", "☀️ 🧦 🧼 🏖️ 🦭"],
    T: ["t", "t", "top|tub|tent|tiger|towel", "🪀 🛁 ⛺ 🐅 🟦"],
    U: ["ʌ", "V", "up|umbrella|underwear|umpire|upside down", "⬆️ ☂️ 🩲 ⚾+🧍 🙃"],
    V: ["v", "v", "van|vest|vase|vine|violin", "🚐 🦺 🏺+💐 🍇 🎻"],
    W: ["w", "w", "web|window|wagon|wolf|wave", "🕸️ 🪟 🛒 🐺 🌊"],
    X: [null, "Eks", "x-ray|xylophone", "🩻 🎶"],
    Y: ["j", "j", "yarn|yak|yo-yo|yogurt|yawn", "🧶 🐂 🪀 🥛+🥄 🥱"],
    Z: ["z", "z", "zoo|zebra|zipper|zero|zucchini", "🦁+🐘 🦓 🤐 0️⃣ 🥒"]
  };

  const assetRoot = "assets/sound-hunt";
  const words = [];
  const letters = [];
  for (const [letter, [phoneme, cue, names, icons]] of Object.entries(roster)) {
    letters.push({ id: letter, cue, audio: `${assetRoot}/letter-${letter.toLowerCase()}.wav`, version: 1, rule: letter === "X" ? "letter-name" : "initial-sound" });
    for (const [index, name] of names.split("|").entries()) {
      const id = name.replace(/[^a-z]+/g, "-");
      const initial = letter === "X" ? index === 0 ? "ɛ" : "z" : phoneme;
      words.push({ id, name, letter, phoneme: initial, art: `${assetRoot}/${id}.png`,
        audio: `${assetRoot}/word-${id}.wav`, version: 1, icon: icons.split(" ")[index], review: "fixture" });
    }
  }

  return { words, letters, version: 1 };
});
