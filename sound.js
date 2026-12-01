(function () {
  "use strict";

  var preferenceKey = "snapdly.sound.muted";
  var muted = false;
  var context = null;
  var master = null;
  var noiseBuffer = null;
  var voices = new Set();
  var away = false;
  var lastPlayed = {};
  var notes = [392, 440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5];
  var cooldowns = { tap: 90, pick: 100, step: 90, retry: 300, hint: 300, celebrate: 700 };

  try {
    var savedPreference = window.localStorage.getItem(preferenceKey) ??
      window.localStorage.getItem("beach-day.sound.muted");
    muted = savedPreference === "true";
  } catch (error) {
    // The button still works when this browser cannot save preferences.
  }

  function canPlay() {
    return context && context.state === "running" && !muted && !document.hidden && !away;
  }

  function envelope(duration, volume, delay) {
    var start = context.currentTime + (delay || 0);
    var gain = context.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + Math.min(0.012, duration / 4));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    gain.gain.setValueAtTime(0, start + duration + 0.015);
    gain.connect(master);
    return { gain: gain, start: start, end: start + duration + 0.025 };
  }

  function track(source, nodes, timing) {
    var voice = { source: source, nodes: nodes };
    voices.add(voice);
    source.onended = function () {
      source.disconnect();
      nodes.forEach(function (node) { node.disconnect(); });
      voices.delete(voice);
    };
    source.start(timing.start);
    source.stop(timing.end);
  }

  function tone(frequency, duration, volume, delay, endFrequency) {
    var timing = envelope(duration, volume, delay);
    var source = context.createOscillator();
    source.type = "sine";
    source.frequency.setValueAtTime(frequency, timing.start);
    source.frequency.exponentialRampToValueAtTime(endFrequency || frequency * 0.97, timing.end);
    source.connect(timing.gain);
    track(source, [timing.gain], timing);
  }

  function brush(duration, volume, frequency, delay) {
    var timing = envelope(duration, volume, delay);
    var source = context.createBufferSource();
    var filter = context.createBiquadFilter();
    source.buffer = noiseBuffer;
    filter.type = "bandpass";
    filter.frequency.value = frequency;
    filter.Q.value = 0.65;
    source.connect(filter);
    filter.connect(timing.gain);
    track(source, [filter, timing.gain], timing);
  }

  function silence() {
    if (!context) return;
    master.gain.cancelScheduledValues(context.currentTime);
    master.gain.setValueAtTime(0, context.currentTime);
    voices.forEach(function (voice) {
      voice.source.stop();
      voice.source.disconnect();
      voice.nodes.forEach(function (node) { node.disconnect(); });
    });
    voices.clear();
    lastPlayed = {};
  }

  function syncPlayback() {
    if (!context) return;
    if (!canPlay()) {
      silence();
      return;
    }
    master.gain.setTargetAtTime(0.45, context.currentTime, 0.08);
  }

  function unlock() {
    if (muted || document.hidden || away) return;
    var AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    try {
      if (!context || context.state === "closed") {
        context = new AudioContext();
        master = context.createGain();
        master.gain.value = 0;
        master.connect(context.destination);
        noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
        var samples = noiseBuffer.getChannelData(0);
        for (var i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
        context.onstatechange = syncPlayback;
      }
      // Resume also follows an in-flight suspend when a child toggles sound quickly.
      context.resume().then(syncPlayback).catch(function () {});
    } catch (error) {
      // An unavailable audio device must not interrupt play. Retry on the next touch.
    }
  }

  var cues = {
    tap: function () { tone(480, 0.09, 0.13, 0, 390); },
    hint: function () { tone(783.99, 0.15, 0.10); tone(1046.5, 0.19, 0.10, 0.075); },
    pick: function () { tone(620, 0.1, 0.1); brush(0.07, 0.07, 1400); },
    splash: function () {
      brush(0.3, 0.18, 1000);
      tone(720, 0.16, 0.13, 0, 330);
      tone(930, 0.12, 0.07, 0.09, 520);
    },
    snap: function () { tone(850, 0.12, 0.16, 0, 670); tone(1275, 0.08, 0.04); },
    setDown: function () { brush(0.11, 0.09, 650); tone(220, 0.1, 0.07); },
    sweep: function () { brush(0.28, 0.15, 1100); brush(0.3, 0.12, 850, 0.18); },
    step: function () { brush(0.08, 0.13, 650); tone(330, 0.08, 0.08); brush(0.06, 0.07, 950, 0.06); },
    color: function (number) { tone(notes[(number - 1) % notes.length] || notes[0], 0.22, 0.14); },
    paint: function () { brush(0.16, 0.14, 1200); tone(560, 0.1, 0.08, 0, 380); },
    retry: function () { tone(290, 0.16, 0.07); brush(0.12, 0.06, 500); },
    celebrate: function () {
      [523.25, 659.25, 783.99, 1046.5].forEach(function (frequency, i) {
        tone(frequency, 0.55, 0.12, i * 0.13);
        tone(frequency * 2, 0.25, 0.018, i * 0.13);
      });
    }
  };

  function play(name, number) {
    if (!canPlay() || !cues[name] || voices.size >= 24) return;
    var now = context.currentTime * 1000;
    if (lastPlayed[name] !== undefined && now - lastPlayed[name] < (cooldowns[name] || 55)) return;
    lastPlayed[name] = now;
    cues[name](number);
  }

  function updateButtons() {
    document.querySelectorAll("[data-sound-toggle]").forEach(function (button) {
      button.setAttribute("aria-pressed", String(!muted));
      button.title = muted ? "Turn sound on" : "Turn sound off";
    });
  }

  document.querySelectorAll("[data-sound-toggle]").forEach(function (button) {
    button.addEventListener("click", function () {
      muted = !muted;
      try { window.localStorage.setItem(preferenceKey, String(muted)); } catch (error) {}
      updateButtons();
      if (muted) {
        silence();
        if (context) context.suspend().catch(function () {});
      } else unlock();
    });
  });

  function gesture(event) {
    if (event.target.closest && event.target.closest("[data-sound-toggle]")) return;
    unlock();
  }

  // Touch-end also unlocks audio on iPad Safari. Pointer events cover mouse and pen.
  document.addEventListener("pointerdown", gesture, true);
  document.addEventListener("touchend", gesture, { capture: true, passive: true });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Enter" || event.key === " ") gesture(event);
  }, true);

  function pause() {
    silence();
    if (context && context.state !== "closed") context.suspend().catch(function () {});
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) pause();
    else if (context) unlock();
  });
  window.addEventListener("pagehide", function () { away = true; pause(); });
  window.addEventListener("pageshow", function () { away = false; if (context) unlock(); });
  window.addEventListener("storage", function (event) {
    if (event.key !== preferenceKey) return;
    muted = event.newValue === "true";
    updateButtons();
    if (muted) pause();
    else if (context) unlock();
  });

  updateButtons();
  window.BeachSound = {
    play: play,
    stopEffects: function () {
      voices.forEach(function (voice) { voice.source.stop(); });
      lastPlayed = {};
    }
  };
})();
