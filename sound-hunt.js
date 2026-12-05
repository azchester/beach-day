(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory(require("./sound-hunt-content"));
  else root.SoundHunt = factory(root.SoundHuntContent);
})(globalThis, function (Content) {
  "use strict";

  const PICTURE = "sound-picture";
  const LETTER = "sound-letter";
  const twoTargetQuotas = { 4: [[1, 1]], 5: [[1, 2], [2, 1]], 6: [[1, 3], [2, 2], [3, 1]] };
  const oneTargetQuotas = { 1: [[1, 1]], 2: [[1, 2]], 3: [[2, 2], [3, 1]] };

  function sample(items, size, random) {
    const pool = [...items];
    return Array.from({ length: size }, () => pool.splice(Math.floor(random() * pool.length), 1)[0]);
  }

  function groupBank(activity, words) {
    const groups = new Map();
    for (const word of words) {
      const id = activity === LETTER ? word.letter : word.phoneme;
      if (!groups.has(id)) groups.set(id, { id, words: [], sounds: new Set() });
      const group = groups.get(id);
      group.words.push(word);
      group.sounds.add(word.phoneme);
    }
    if (activity === LETTER) {
      // A recording withheld from release still defines an acoustically valid answer.
      for (const word of Content.words) groups.get(word.letter)?.sounds.add(word.phoneme);
    }
    return groups;
  }

  function feasiblePlans(activity, level, words = Content.words, requested, letters = Content.letters) {
    if ((activity !== PICTURE && activity !== LETTER) || !Number.isInteger(level) || level < 1 || level > 6) return [];
    const groups = groupBank(activity, words);
    if (activity === LETTER) {
      const allowed = new Set(letters.map(letter => letter.id));
      for (const id of groups.keys()) if (!allowed.has(id)) groups.delete(id);
    }
    const pool = [...groups.values()];
    const offset = activity === PICTURE ? 1 : 0;
    const plans = [];
    for (const first of requested?.length ? [groups.get(requested[0])].filter(Boolean) : pool) {
      if (level <= 3) {
        const distractors = words.filter(word => !first.sounds.has(word.phoneme));
        const quotas = oneTargetQuotas[level].filter(([matches, misses]) =>
          first.words.length >= matches + offset && distractors.length >= misses);
        if (quotas.length) plans.push({ groups: [first], quotas, distractors });
      } else {
        for (const second of requested?.length === 2 ? [groups.get(requested[1])].filter(Boolean) : pool) {
          if ([...second.sounds].some(phoneme => first.sounds.has(phoneme))) continue;
          const quotas = twoTargetQuotas[level].filter(([left, right]) =>
            first.words.length >= left + offset && second.words.length >= right + offset);
          if (quotas.length) plans.push({ groups: [first, second], quotas });
        }
      }
    }
    return plans;
  }

  function signature(targets, choices) {
    return `${targets.map(target => target.id).sort().join("|")}/${choices.map(choice => choice.word.id).sort().join("|")}`;
  }

  function deal(activity, level, plan, quota, random, contrast, avoid) {
    function choose(pool, size) {
      if (!avoid?.size) return sample(pool, size, random);
      const fresh = pool.filter(word => !avoid.has(word.id));
      const selected = sample(fresh, Math.min(size, fresh.length), random);
      return selected.concat(sample(pool.filter(word => avoid.has(word.id)), size - selected.length, random));
    }
    const targets = [];
    const choices = [];
    for (const [index, group] of plan.groups.entries()) {
      const selected = choose(group.words, quota[index] + (activity === PICTURE ? 1 : 0));
      const targetWord = activity === PICTURE ? selected.shift() : null;
      targets.push(targetWord || Content.letters.find(letter => letter.id === group.id));
      choices.push(...selected.map(word => ({ word, target: index, responses: 0 })));
    }
    if (level <= 3) {
      const mistaken = plan.distractors.find(word => word.id === contrast);
      const alternatives = mistaken && avoid?.size ? plan.distractors.filter(word =>
        !avoid.has(word.id) && (activity === PICTURE ? word.phoneme === mistaken.phoneme : word.letter === mistaken.letter)) : [];
      const preferred = alternatives.length ? choose(alternatives, 1)[0] : mistaken;
      const distractors = preferred
        ? [preferred, ...choose(plan.distractors.filter(word => word !== preferred), quota[1] - 1)]
        : choose(plan.distractors, quota[1]);
      choices.push(...distractors.map(word => ({ word, target: -1, responses: 0 })));
    }
    return { targets, choices: sample(choices, choices.length, random) };
  }

  function freshVariant(board, plan, activity, contrast) {
    const used = new Set([...board.targets, ...board.choices.map(choice => choice.word)].map(entry => entry.id));
    for (const [index, choice] of board.choices.entries()) {
      if (choice.word.id === contrast) continue;
      const pool = choice.target < 0 ? plan.distractors : plan.groups[choice.target].words;
      const replacement = pool.find(word => !used.has(word.id));
      if (replacement) {
        const choices = [...board.choices];
        choices[index] = { ...choice, word: replacement };
        return { targets: board.targets, choices };
      }
    }
    if (activity !== PICTURE) return null;
    // With a minimal word bank, use a different picture from the same sound group as the prompt.
    const index = board.choices.findIndex(choice => choice.target >= 0);
    if (index < 0) return null;
    const choices = [...board.choices];
    const targets = [...board.targets];
    const choice = choices[index];
    choices[index] = { ...choice, word: targets[choice.target] };
    targets[choice.target] = choice.word;
    return { targets, choices };
  }

  function createBoard(activity, level, { words = Content.words, letters = Content.letters, previous, random = Math.random, requested, contrast, avoid } = {}) {
    const plans = feasiblePlans(activity, level, words, requested, letters);
    if (!plans.length) return null;
    const attempts = sample(plans, plans.length, random);
    let board;
    for (const plan of attempts) {
      for (const quota of sample(plan.quotas, plan.quotas.length, random)) {
        for (let draw = 0; draw < 3; draw++) {
          board = deal(activity, level, plan, quota, draw === 2 ? () => 0.999999 : random, contrast, avoid);
          board.signature = signature(board.targets, board.choices);
          if (board.signature !== previous) return ready(board, activity, level);
          const fresh = freshVariant(board, plan, activity, contrast);
          if (fresh) {
            fresh.signature = signature(fresh.targets, fresh.choices);
            return ready(fresh, activity, level);
          }
        }
      }
    }
    return ready(board, activity, level);
  }

  function ready(board, activity, level) {
    return { ...board, level, activity, events: [], mistakes: 0, hints: new Set(), complete: false };
  }

  function targetClass(activity, target) {
    return activity === LETTER ? target : "sound-" + Array.from(target, ch => ch.codePointAt(0).toString(16)).join("-");
  }

  function formatForLevel(level) {
    return ["", "tap-2", "tap-3", "multi-tap", "sort-2", "sort-2", "sort-2"][level];
  }

  // Reserve the instructional pictures first. A check must still deal under
  // the child's original level rules after all displayed examples are removed.
  function positionCheck(board, target, previous) {
    const group = board.targets.findIndex(entry => targetClass(board.activity, entry.rule ? entry.id : entry.phoneme) === target);
    if (group < 0) return false;
    const positions = () => board.choices.flatMap((c, i) => c.target === group ? [i] : []).join(",");
    if (positions() === previous) board.choices.push(board.choices.shift());
    return positions() !== previous;
  }

  function teachingMaterial(board, fact, bank, familiar = [], random = Math.random, reservePractice = true) {
    const { activity, level } = board;
    const key = entry => activity === LETTER ? entry.letter : entry.phoneme;
    const matches = bank.words.filter(word => targetClass(activity, key(word)) === fact.target);
    if (!matches.length) return null;
    const target = key(matches[0]);
    const oldWords = new Set(board.choices.map(choice => choice.word.id));
    for (const entry of board.targets) if (!entry.rule) oldWords.add(entry.id);
    const example = matches.find(word => oldWords.has(word.id)) || matches[0];
    if (!example) return null;
    const model = activity === LETTER ? bank.letters.find(entry => entry.id === target) :
      matches.find(word => word.id !== example.id && oldWords.has(word.id)) || matches.find(word => word.id !== example.id);
    if (!model) return null;
    const bridge = matches.find(word => familiar.includes(word.id));
    const contrast = bank.words.find(word => !oldWords.has(word.id) && key(word) !== target &&
      [word.letter, targetClass(PICTURE, word.phoneme)].includes(fact.contrast) &&
      !matches.some(match => match.phoneme === word.phoneme)) ||
      (!reservePractice && board.choices.map(choice => choice.word).find(word => key(word) !== target && !matches.some(match => match.phoneme === word.phoneme)));
    const lessons = {};
    function reserve(strategy, entries) {
      if (!reservePractice) {
        lessons[strategy] = { entries };
        return;
      }
      const illustrated = new Set(entries.filter(entry => !entry.rule).map(entry => entry.id));
      const practiceWords = bank.words.filter(word => key(word) !== target || illustrated.has(word.id));
      const practice = createBoard(activity, 1, { ...bank, words: practiceWords, requested: [target], avoid: oldWords,
        contrast: strategy === "compare-sounds" ? contrast.id : undefined, random });
      if (!practice) return;
      for (const card of practice.choices) illustrated.add(card.word.id);
      for (const prompt of practice.targets) if (!prompt.rule) illustrated.add(prompt.id);
      const words = bank.words.filter(word => !illustrated.has(word.id));
      const check = createBoard(activity, level, { ...bank, words, previous: board.signature,
        requested: [target], avoid: oldWords, random });
      if (!check || check.signature === board.signature) return;
      if (activity === PICTURE && !oldWords.has(check.targets[0].id)) {
        const oldMatch = check.choices.find(c => c.target === 0 && oldWords.has(c.word.id));
        if (oldMatch) {
          [check.targets[0], oldMatch.word] = [oldMatch.word, check.targets[0]];
          check.signature = signature(check.targets, check.choices);
        }
      }
      if (!positionCheck(check, fact.target, fact.targetPositions) || check.choices.length !== board.choices.length ||
          check.choices.some(c => c.target === 0 && oldWords.has(c.word.id))) return;
      lessons[strategy] = { entries, practice, check };
    }
    if (target === "X" && activity === LETTER) {
      reserve("x-association", [model, example]);
    } else {
      reserve("model-example", [model, example]);
      if (contrast) reserve("compare-sounds", [model, example, contrast]);
      if (bridge && activity === LETTER) reserve("picture-letter-bridge", [bridge, model]);
    }
    return lessons;
  }

  function hint(board) {
    if (!board || board.complete) return null;
    const choice = board.choices.find(card => card.target >= 0 && !card.done);
    if (!choice) return null;
    board.hints.add(choice.word.id);
    return { action: "hint", itemId: choice.word.id, targetId: board.targets[choice.target].id, outcome: "shown" };
  }

  function answer(board, id, target) {
    if (!board || board.complete) return null;
    const choice = board.choices.find(card => card.word.id === id);
    if (!choice || choice.done) return null;
    const drag = board.targets.length > 1;
    if (drag && !board.targets[target]) return { action: "answer", itemId: id, gesture: "drag", outcome: "canceled" };
    const correct = choice.target === (drag ? target : 0);
    choice.responses++;
    const outcome = correct ? "correct" : drag ? "wrong-target" : "wrong-tap";
    const event = { action: "answer", itemId: id, targetId: board.targets[drag ? target : 0].id,
      gesture: drag ? "drag" : "tap", outcome, response: choice.responses,
      assisted: board.hints.has(id), corrected: correct && choice.responses > 1 };
    board.events.push(event);
    if (!correct) board.mistakes++;
    if (correct || !drag) choice.done = outcome;
    board.complete = board.choices.every(card => card.target < 0 || card.done === "correct");
    return event;
  }

  function evidence(board) {
    const required = board.choices.filter(choice => choice.target >= 0);
    return {
      opportunities: required.length, accepted: required.filter(choice => choice.done === "correct").length,
      mistakes: board.mistakes, hints: board.hints.size, clean: board.complete && board.mistakes === 0,
      independent: board.events.filter(event => event.outcome === "correct" && event.response === 1 && !event.assisted).length,
      gesture: board.targets.length === 1 ? "tap" : "drag", targets: board.targets.map(target => target.id),
      targetClasses: board.targets.map(target => targetClass(board.activity, target.rule ? target.id : target.phoneme)),
      choices: board.choices.map(choice => ({ id: choice.word.id, target: choice.target }))
    };
  }

  async function runId(childId, activity, number) {
    const payload = new TextEncoder().encode(`snapdly:sound:${childId}:${activity}:${number}`);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", payload));
    digest[6] = (digest[6] & 15) | 128;
    digest[8] = (digest[8] & 63) | 128;
    const hex = Array.from(digest.slice(0, 16), value => value.toString(16).padStart(2, "0")).join("");
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
  }

  return { positionCheck, PICTURE, LETTER, createBoard, feasiblePlans, targetClass, formatForLevel, teachingMaterial, hint, answer, evidence, runId };
});
