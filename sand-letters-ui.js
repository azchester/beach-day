(function (root) {
  "use strict";
  const model = root.SandLettersContent, rules = root.SandLetters;
  const stages = {watch:"Watch", trace:"Trace", copy:"Copy", recall:"Write from memory", "later-recall":"Remember later", "warm-up":"Practice a line"};
  const activity = "sand-letters";
  let session;
  function create(tag, text, className) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    return el;
  }
  function svgNode(tag, attrs) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
    return node;
  }
  function control(text, label, run) {
    const el = create("button",text);
    el.type = "button";
    if (label) el.setAttribute("aria-label",label);
    el.onclick = run;
    return el;
  }
  function pathsFor(board) {
    if (board.stage === "warm-up") return [[[50,16],[50,84]]];
    if (board.role === "focused" && board.stage === "trace" && board.sourceStage === "trace") {
      return [focusStroke(board)];
    }
    return model.letters[board.letter].paths;
  }
  function focusStroke(board) {
    const paths = model.letters[board.letter].paths;
    if (board.feature === "missing_middle_bar" && board.letter === "F") return paths[2];
    if (board.feature === "missing_diagonal" && board.letter === "R") return paths[2];
    if (board.feature === "missing_bottom_bar" && board.letter === "L") return paths[0].slice(-2);
    return paths.at(-1);
  }
  function drawGlyph(svg, paths, mode, focus) {
    let at = 0;
    for (const [index, stroke] of paths.entries()) {
      const points = stroke.map(pair => pair.join(",")).join(" ");
      const line = svgNode("polyline",{points, class:"sand-path " + mode +
        (focus && focus.every(p => stroke.includes(p)) ? " highlighted" : "")});
      if (mode === "demonstrate") {
        line.setAttribute("pathLength","1");
        line.style.setProperty("--start", at + "s");
        at += 0.8;
      }
      svg.append(line);
      if (mode === "guide" || mode === "demonstrate") {
        const [x,y] = stroke[0];
        svg.append(svgNode("circle",{cx:x, cy:y, r:"2.4", class:"sand-start"}));
        const n = svgNode("text",{x:x-1, y:y-4, class:"sand-number"}); n.textContent = index+1; svg.append(n);
        const next = stroke[1], dx = next[0]-x, dy = next[1]-y, len = Math.hypot(dx,dy);
        const arrow = svgNode("path",{d:"M-2,-1.4 L0,0 L-2,1.4",class:"sand-arrow",
          transform:"translate(" + (x + 6*dx/len) + " " + (y + 6*dy/len) + ") rotate(" + Math.atan2(dy,dx)*180/Math.PI + ")"});
        svg.append(arrow);
      }
    }
  }
  function makeSvg(label) { return svgNode("svg",{viewBox:"0 0 100 100",role:"img","aria-label":label}); }
  function day(s) { return rules.localDay(Date.now(),s.pilot?.timeZone); }
  function event(s, board, fields) { if (board.record) s.pilot.event(board.record,fields); }
  function cancelAudio(s) {
    if (s.audio) { s.audio.pause(); s.audio = null; }
  }
  async function speak(s, board, kind) {
    cancelAudio(s);
    const prompt = kind === "name" ? "name" : "stroke";
    if (document.querySelector("[data-sound-toggle]")?.getAttribute("aria-pressed") === "false") {
      event(s,board,{action:"prompt", kind:prompt, delivery:"muted"});
      return;
    }
    const clip = kind.startsWith("cue-") ? kind : kind + "-" + board.letter.toLowerCase();
    const audio = new Audio(s.clips.get(clip) || "assets/sand-letters/" + clip + ".wav");
    s.audio = audio;
    try {
      await audio.play();
      if (session === s && s.board === board) {
        event(s,board,{action:"prompt", kind:prompt, delivery:"played"});
        if (prompt === "stroke") board.assisted = true;
      }
    } catch {
      if (session === s && s.board === board) event(s,board,{action:"prompt", kind:prompt, delivery:"failed"});
    }
  }
  // Native tablets load the bundle directly. In web play, warm the current visit's audio before a disconnect.
  async function warmAudio(s) {
    if (root.Capacitor?.isNativePlatform?.()) return;
    const groups = [...(s.pilot ? model.order : "L")].map(letter=>["name-","form-"].map(prefix=>prefix+letter.toLowerCase()));
    groups.push(Object.keys(model.featureCues).map(feature=>"cue-"+feature.replaceAll("_","-")));
    for (const group of groups) {
      if (session !== s) return;
      await Promise.all(group.map(async clip => {
        try {
          const response = await fetch("assets/sand-letters/" + clip + ".wav", {signal:s.controller.signal});
          if (!response.ok) return;
          const data = await response.blob();
          if (session === s) s.clips.set(clip,URL.createObjectURL(data));
        } catch { /* The installed bundle and any already loaded prompts remain available. */ }
      }));
    }
  }
  function workerFor(s) {
    if (!s.worker) {
      try { s.worker = new Worker("sand-letters-worker.js"); }
      catch { return null; }
    }
    return s.worker;
  }
  function evaluate(s, input) {
    const uncertain = {outcome:"uncertain",confidence:"low",feature:null};
    return new Promise(resolve => {
      const worker = workerFor(s);
      if (!worker) return resolve(uncertain);
      const finish = (value, reset) => {
        clearTimeout(timer);
        worker.onmessage = worker.onerror = null;
        if (reset) { worker.terminate(); s.worker = null; }
        s.cancelEvaluation = null;
        resolve(value);
      };
      const timer = setTimeout(() => finish(uncertain,true),1500);
      s.cancelEvaluation = () => finish(uncertain,true);
      worker.onmessage = ({data}) => {
        const valid = data && ["match","mismatch","uncertain"].includes(data.outcome) &&
          data.confidence === (data.outcome === "uncertain" ? "low" : "high") &&
          (data.feature === null || data.outcome === "mismatch" && model.supportsFeature(input.letter,data.feature));
        finish(valid ? data : uncertain,!valid);
      };
      worker.onerror = () => finish(uncertain,true);
      try { worker.postMessage(input); } catch { finish(uncertain,true); }
    });
  }
  function end(s, reason) {
    const b = s.board;
    if (!b || b.closed) return;
    b.closed = true;
    s.cancelEvaluation?.();
    cancelAudio(s);
    b.strokes = [];
    b.active = null;
    if (!b.record) return;
    const status = b.terminal === "match" || b.first?.outcome === "match" ? "completed" : reason;
    const verified = rules.verify(b.record.evidence,b.record);
    if (verified) {
      const attempt = {...b.record, evidence:verified.evidence, outcome:status,playDate:day(s)};
      rules.progress(s.progress, attempt, s.scratch);
      if (status === "completed" && b.role === "regular" && b.first) {
        const key = b.letter + "." + b.stage;
        const recent = s.recent.get(key) || [];
        recent.push({id:b.record.id,...b.first});
        s.recent.set(key,recent.slice(-2));
      }
    }
    void s.pilot.finish(b.record,status);
  }
  function clearBoard(s, reason) {
    root.SnapdlyLessonClient?.cancel?.();
    end(s,reason);
    s.board = null;
  }
  function board(s, letter, stage, role = "regular", extra = {}) {
    clearBoard(s, "restarted");
    if (s.pilot) rules.mergeProgress(s.progress, s.pilot.progress(activity));
    const details = {letter,stage,role,visitId:s.visitId,...model.versions};
    for (const key of ["sourceStage","sourceAttemptId","decisionId"]) if (extra[key]) details[key]=extra[key];
    const record = s.pilot?.begin(activity,{contentId:letter, evidence:details});
    const b = s.board = {letter,stage,role,...extra,record,strokes:[],active:null,revision:0,lastSubmitted:-1,
      assisted:role === "focused",inputMode:"unknown",terminal:null,first:null,message:""};
    if (stage !== "later-recall") s.seen.add(letter);
    render(s);
    if (s.screen.isConnected && !document.hidden) extra.received?.("shown");
    if (stage === "recall" || stage === "later-recall") void speak(s,b,"name");
  }
  function ordinary(s,letter) {
    if (s.pilot) rules.mergeProgress(s.progress,s.pilot.progress(activity));
    const entry = s.progress.letters[letter];
    return board(s,letter,entry?.stage || "watch");
  }
  function nextLetter(s) {
    const current = s.board.letter;
    const eligible = [...model.order].filter(letter => letter !== current && !s.progress.letters[letter]?.recall);
    const after = [...model.order.slice(model.order.indexOf(current)+1),...model.order].filter(letter=>eligible.includes(letter));
    const chosen = s.pilot && after.length ? root.SnapdlyLessonClient?.select?.({activity,stage:"trace",format:"submit-letter",
      candidates:after,draw:"practice",seed:s.visitId,requiredTarget:after[0]}) : null;
    ordinary(s,chosen && eligible.includes(chosen) ? chosen : after[0] || "L");
  }
  function installWriting(s, b, surface, ink, done, undo) {
    function update() {
      ink.replaceChildren();
      for (const stroke of b.active ? [...b.strokes,b.active.points] : b.strokes) {
        const p = stroke[0];
        if (!p) continue;
        if (stroke.length === 1) ink.append(svgNode("circle",{cx:p[0],cy:p[1],r:1.8,fill:"#553522"}));
        else ink.append(svgNode("polyline",{points:stroke.map(pt=>pt.join(",")).join(" "),class:"sand-ink"}));
      }
      done.disabled = !b.strokes.length || Boolean(b.active) || b.submitting || b.lastSubmitted === b.revision;
      undo.disabled = !b.strokes.length || Boolean(b.active) || b.submitting;
    }
    function point(e) {
      const bounds = surface.getBoundingClientRect();
      return [e.clientX-bounds.left,e.clientY-bounds.top].map((n,i) => Math.max(0,Math.min(100,100*n/(i ? bounds.height : bounds.width))));
    }
    surface.onpointerdown = e => {
      if (b.active || b.submitting || b.closed || e.button !== 0 || b.strokes.length >= 100) return;
      root.ActivityTeaching?.cancel();
      b.active = {id:e.pointerId,points:[point(e)]};
      const mode = e.pointerType === "pen" ? "stylus" : e.pointerType === "touch" ? "finger" : "unknown";
      b.inputMode = mode;
      if (b.record) s.pilot.touch(b.record);
      surface.setPointerCapture(e.pointerId);
      update();
    };
    surface.onpointermove = e => {
      if (b.active?.id !== e.pointerId) return;
      const pos = point(e), points = b.active.points, last = points.at(-1);
      if (points.length < 3000 && Math.hypot(pos[0]-last[0],pos[1]-last[1]) > 0.45) points.push(pos);
      update();
    };
    surface.onpointerup = e => {
      if (b.active?.id !== e.pointerId) return;
      b.active.points.push(point(e));
      b.strokes.push(b.active.points);
      b.active = null;
      b.revision++;
      if (b.record) s.pilot.touch(b.record);
      update();
    };
    surface.onpointercancel = surface.onlostpointercapture = e => {
      if (b.active?.id !== e.pointerId) return;
      b.active = null;
      event(s,b,{action:"cancel"});
      update();
    };
    undo.onclick = () => {
      if (b.active || b.submitting || !b.strokes.length) return;
      b.strokes.pop();
      b.revision++;
      event(s,b,{action:"undo"});
      update();
    };
    done.onclick = async () => {
      if (done.disabled) return;
      if (b.stage === "warm-up") { end(s,"completed"); return board(s,b.letter,"trace"); }
      b.submitting = true;
      done.textContent = "Checking…";
      update();
      // Rehearsing a single stroke is practice and cannot turn into a letter milestone.
      const assessment = await evaluate(s,{letter:b.letter,stage:b.stage,strokes:b.strokes,
        feature:b.role === "focused" && b.sourceStage === "trace" ? b.feature : undefined});
      if (session !== s || s.board !== b || b.closed) return;
      b.submitting = false;
      if (document.hidden) { render(s); return; }
      b.lastSubmitted = b.revision;
      b.terminal = assessment.outcome;
      const submission = {...assessment,assisted:b.assisted,inputMode:b.inputMode,revision:b.revision};
      b.first ||= submission;
      event(s,b,{action:"submit",...submission});
      b.message = assessment.outcome === "match" ? "You made it!" : assessment.outcome === "uncertain"
        ? "Want to try again or see mine?" : "Try again, or look at the example.";
      if (assessment.outcome === "match") root.BeachSound?.play("celebrate");
      render(s);
      assessWriting(s,b,"play-response");
    };
    update();
  }
  function picker(s) {
    clearBoard(s,"restarted");
    // Revealing the picker disqualifies a later-day check for this visit.
    for (const letter of model.order) s.seen.add(letter);
    const grid = create("div",null,"sand-picker");
    for (const letter of Object.keys(model.letters)) grid.append(control(letter,"Practice capital " + letter,()=>ordinary(s,letter)));
    s.screen.replaceChildren(nav(s),create("h2","Choose a letter"),grid);
  }
  function nav(s) {
    const row = create("header",null,"sand-nav");
    row.append(control("‹ Games","Games",s.onExit),create("h2","Sand Letters"));
    const choices = s.pilot ? control("Letters", "Choose a letter", ()=>picker(s)) : create("span");
    row.append(choices);
    return row;
  }
  function promptCard(s,b) {
    const dialog = create("dialog",null,"sand-adult");
    const name = create("p","Hold to read the name, then hide it before handing the tablet back.");
    const reveal = control("Hold to read",null,()=>{});
    reveal.onpointerdown = e => { reveal.setPointerCapture(e.pointerId); name.textContent = "Capital " + b.letter;
      event(s,b,{action:"prompt",kind:"caregiver-name",delivery:"shown"}); };
    reveal.onpointerup = reveal.onpointercancel = () => { name.textContent = "Name hidden."; };
    dialog.append(name,reveal,control("Back",null,()=>dialog.close()));
    dialog.onclose = () => dialog.remove();
    s.screen.append(dialog); dialog.showModal();
  }
  function assessWriting(s,b,boundary) {
    const fact=root.ActivityTeaching?.observation(b.record,boundary);
    if (!fact) return;
    const available=b.stage==="trace"?["focus-stroke"]:["highlight-model","fade-copy"];
    const isCurrent=()=>session===s && s.board===b && !b.active && !b.submitting;
    const finished = boundary === "play-finish";
    root.ActivityTeaching.offer(b.record,fact,boundary,available,isCurrent,(strategy,id,received)=>{
      if (finished) {
        b.accept(strategy, id, received);
        return;
      }
      const feature=b.first?.feature;
      const paths=model.letters[b.letter].paths;
      const stroke=feature?focusStroke({...b,feature}):paths[0];
      const visual=makeSvg("Capital "+b.letter);
      if (strategy==="fade-copy") visual.classList.add("teaching-fade-picture");
      drawGlyph(visual,strategy==="focus-stroke"?[stroke]:paths,"model",strategy==="highlight-model"?stroke:null);
      root.ActivityTeaching.show(strategy==="focus-stroke"?"Look at this stroke":"Look at the letter",
        feature && strategy!=="fade-copy"?model.featureCues[feature]:"Watch the shape, then try it on the sand.",visual,{
          received:kind=>{
            received(kind);
            if (!b.closed) {
              b.assisted=true;
              event(s,b,{action:"prompt",kind:strategy==="focus-stroke"?"stroke":"example",delivery:"shown"});
            }
          }
        });
    }, undefined, finished ? "Practice this part" : undefined);
  }
  function boundary(s,b) {
    end(s,"completed");
    if (!s.pilot) return board(s,"L",b.stage === "trace" ? "copy" : b.stage === "copy" ? "recall" : "watch");
    if (b.role === "focused") return board(s,b.letter,"recall","return",{sourceAttemptId:b.record?.id,decisionId:b.decisionId});
    if (b.role === "readiness" && b.first?.outcome !== "match" || b.role === "readiness" && b.first?.assisted) {
      return board(s,b.letter,b.sourceStage || "trace");
    }
    rules.mergeProgress(s.progress,s.pilot.progress(activity));
    const next = s.progress.letters[b.letter]?.stage || "trace";
    const key = b.letter + "." + b.stage;
    const history = s.recent.get(key) || [];
    const focus = history.length === 2 && history.every(row=>row.outcome === "mismatch" && !row.assisted &&
      row.feature && row.feature === history[0].feature);
    const ready = b.stage === "trace" && next === "trace" && history.length === 2 && history.every(row=>row.outcome==="match" && !row.assisted);
    b.offer = {focus,ready,next};
    const practice = (strategy,id,received) => {
      if (session !== s || s.board !== b) return;
      const feature = b.first?.feature;
      s.recent.delete(key);
      if (ready) return board(s,b.letter,"recall","readiness",{strategy,received,sourceStage:b.stage,sourceAttemptId:b.record.id,decisionId:id});
      const stage = strategy === "fade-copy" || ["recall", "later-recall"].includes(b.stage) ? "copy" : "trace";
      return board(s,b.letter,stage,"focused",{feature,strategy,received,sourceStage:b.stage,sourceAttemptId:b.record.id,decisionId:id});
    };
    b.accept = practice;
    render(s);
    if (!ready) {
      assessWriting(s,b,"play-finish");
    } else {
      s.recent.delete(key);
      const available = ["fade-copy"];
      root.SnapdlyLessonClient?.boundary?.({record:b.record,stage:b.stage,format:"submit-letter",target:b.letter,boundary:"letter-boundary",
        available,deliver:practice,onOffer:()=>{
          b.remoteShown = true;
          const authored = s.screen.querySelector(".sand-focus");
          if (authored) authored.hidden = true;
        },isCurrent:()=>session===s && s.board===b && Boolean(b.offer)});
    }
  }
  function render(s) {
    const b = s.board;
    const layout = create("main",null,"sand-workspace");
    const label = create("h3",stages[b.stage]);
    const feedback = create("p",b.message,"sand-feedback"); feedback.setAttribute("role","status");
    const rail = create("aside",null,"sand-example");
    const avatar = create("img"); avatar.src=s.avatar; avatar.alt="";
    rail.append(avatar);
    if (b.offer) {
      const {focus,next} = b.offer;
      label.textContent = b.message || "Another turn?";
      rail.append(label);
      if (focus && !b.remoteShown && !root.SnapdlyLessonClient?.enabled()) {
        const practice = control("Practice this part",null,()=>b.accept("local",null));
        practice.className = "sand-focus";
        rail.append(practice);
      }
      rail.append(control(stages[next],"Continue to " + stages[next],()=>board(s,b.letter,next)));
      if (next !== "trace") rail.append(control("Trace again",null,()=>board(s,b.letter,"trace","replay")));
      if (next === "recall") rail.append(control("Copy again",null,()=>board(s,b.letter,"copy","replay")));
      rail.append(control("Next letter",null,()=>nextLetter(s)));
      layout.append(rail);
      s.screen.replaceChildren(nav(s),layout);
      return;
    }
    const guide = b.stage === "trace" || b.stage === "warm-up";
    const display = b.stage === "watch" || b.stage === "copy" || b.showExample;
    const surface = makeSvg(b.stage === "watch" ? "Letter demonstration" : "Writing surface");
    surface.classList.add("sand-surface");
    surface.classList.toggle("plain",Boolean(s.plain));
    rail.append(control(s.plain ? "Sand board" : "Plain board","Change board background",()=>{
      s.plain = !s.plain; render(s);
    }));
    if (b.stage === "watch") drawGlyph(surface,pathsFor(b),"demonstrate");
    else if (guide) drawGlyph(surface,pathsFor(b),"guide",b.role === "focused" && focusStroke(b));
    if (display && b.stage !== "watch") {
      const example = makeSvg("Letter example");
      if (b.strategy === "fade-copy") example.classList.add("teaching-fade-picture");
      drawGlyph(example,model.letters[b.letter].paths,"model",b.role === "focused" && focusStroke(b));
      rail.append(example);
    }
    rail.prepend(label);
    const ink = svgNode("g",{"aria-hidden":"true"}); surface.append(ink);
    const controls = create("div",null,"sand-tools");
    if (b.stage === "watch") {
      controls.append(control("↻ Watch again",null,()=>{render(s);void speak(s,b,"form");}),
        control("🔊 Name","Hear letter name",()=>void speak(s,b,"name")),
        control("Trace it",null,()=>{end(s,"completed");board(s,b.letter,"trace");}));
    } else {
      const done = control("✓ Done","Done",()=>{}), undo = control("↶ Undo","Undo",()=>{});
      controls.append(undo,done);
      installWriting(s,b,surface,ink,done,undo);
      if (b.stage !== "warm-up") {
        const showExample = () => {
          b.showExample = true; b.assisted = true;
          event(s, b, { action: "prompt", kind: "example", delivery: "shown" });
          render(s);
        };
        controls.append(control("🔊 Name", "Hear letter name", () => void speak(s, b, "name")),
          control("See mine", "Show example", () => root.ActivityTeaching.requestHelp(b.record, {},
            () => assessWriting(s, b, "play-help"), showExample)));
      }
      if (b.stage === "trace" && !b.first) controls.append(control("Practice a line",null,()=>board(s,b.letter,"warm-up")));
      if (b.stage === "recall" || b.stage === "later-recall") controls.append(control("Caregiver prompt",null,()=>promptCard(s,b)));
      if (b.first) {
        if (b.first.feature && !b.assisted) controls.append(control("Show a clue",null,()=>{
          b.assisted=true; b.message=model.featureCues[b.first.feature];
          event(s,b,{action:"prompt",kind:"stroke",delivery:"shown"}); render(s);
          void speak(s,b,"cue-"+b.first.feature.replaceAll("_","-")); }));
        controls.append(control("Next",null,()=>boundary(s,b)));
      }
    }
    if (s.pilot && ["watch","trace","copy"].includes(b.stage) && b.role !== "focused") {
      controls.append(control("Try it myself",null,()=>board(s,b.letter,"recall","readiness",{sourceStage:b.stage === "watch" ? "trace" : b.stage})));
    }
    if (b.stage === "later-recall") controls.append(control("Practice instead",null,()=>ordinary(s,b.letter)));
    layout.append(rail,surface);
    s.screen.replaceChildren(nav(s),layout,feedback,controls);
  }
  function open(screen, options) {
    close();
    const s = session = {...options,screen,visitId:crypto.randomUUID(),board:null,worker:null,
      progress:options.pilot?.progress(activity) || rules.initial(), scratch:new Map(),recent:new Map(),seen:new Set(),
      clips:new Map(),controller:new AbortController()};
    if (!s.progress.letters) s.progress = rules.initial();
    workerFor(s);
    const later = s.pilot && rules.laterTarget(s.progress,day(s));
    if (later) board(s,later,"later-recall","later");
    else ordinary(s,[...model.order].find(letter=>!s.progress.letters[letter]?.recall) || "L");
    void warmAudio(s);
  }
  function close() {
    const s = session;
    if (!s) return;
    clearBoard(s,"left");
    s.controller.abort();
    for (const url of s.clips.values()) URL.revokeObjectURL(url);
    s.worker?.terminate();
    s.screen.replaceChildren();
    session = null;
  }
  document.addEventListener("visibilitychange", () => {
    const s = session, b = s?.board;
    if (!b || b.closed) return;
    if (document.hidden) {
      cancelAudio(s);
      if (b.active) { b.active=null; event(s,b,{action:"cancel"}); render(s); }
      s.pilot?.pause(b.record);
    } else s.pilot?.resume(b.record);
  });
  window.addEventListener("pagehide", close);
  root.SandLettersUI = {open,close};
})(window);
