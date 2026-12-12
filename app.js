
const $ = id => document.getElementById(id);

const DB = "nightNarratorDB";
const STORE = "assets";

let state = {
  roles: [],
  globals: { close: null, open: null, warning: null, timeout: null },
  effects: [],
  music: null,
  defaults: { action: 10, transition: 0 },
  prefs: {
    minutes: 3,
    selected: [],
    music: "on",
    effects: true,
    frequency: 18,
    variation: 8,
    musicVolume: 35,
    voiceVolume: 100,
    effectVolume: 75
  }
};

let db;

function openDB() {
  return new Promise((res, rej) => {
    let r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

function putAsset(key, file) {
  return new Promise((res, rej) => {
    let tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(file, key);
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error);
  });
}

function getAsset(key) {
  return new Promise((res, rej) => {
    let r = db.transaction(STORE).objectStore(STORE).get(key);
    r.onsuccess = () => res(r.result || null);
    r.onerror = () => rej(r.error);
  });
}

function delAsset(key) {
  return new Promise(res => {
    let tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = res;
  });
}

async function save() {
  localStorage.setItem("nn-state", JSON.stringify(state));
}

async function load() {
  try {
    let s = JSON.parse(localStorage.getItem("nn-state") || "null");
    if (s) {
      state = {
        ...state,
        ...s,
        prefs: { ...state.prefs, ...s.prefs },
        defaults: { ...state.defaults, ...s.defaults },
        globals: { ...state.globals, ...s.globals }
      };
    }
  } catch (e) {}
}

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function toast(t) {
  if (!$("toast")) return;
  $("toast").textContent = t;
  $("toast").classList.remove("hidden");
  setTimeout(() => $("toast").classList.add("hidden"), 2400);
}

function show(section) {
  ["home", "settings", "run"].forEach(x => {
    if ($(x)) $(x).classList.toggle("hidden", x !== section);
  });
}

function fmt(s) {
  s = Math.max(0, Math.ceil(s));
  return String(Math.floor(s / 60)).padStart(2, "0") + ":" +
    String(s % 60).padStart(2, "0");
}

function makeEvent(label, key, gap = 0) {
  return { id: uid(), label, key, gap };
}

function newRole(name) {
  return {
    id: uid(),
    name,
    events: [
      makeEvent(name + ", open your eyes", "", state.defaults.action),
      makeEvent(name + ", close your eyes", "", state.defaults.transition)
    ]
  };
}

async function upload(key, file) {
  await putAsset(key, file);
  return key;
}

function roleChecks() {
  let wrap = $("roleChecks");
  if (!wrap) return;

  wrap.innerHTML = "";

  state.roles.forEach(r => {
    let d = document.createElement("label");
    d.className = "role";

    let c = document.createElement("input");
    c.type = "checkbox";
    c.checked = state.prefs.selected.includes(r.id);

    c.onchange = () => {
      state.prefs.selected = c.checked
        ? [...state.prefs.selected, r.id]
        : state.prefs.selected.filter(x => x !== r.id);

      save();
      updateCount();
    };

    let s = document.createElement("span");
    s.textContent = r.name;

    d.append(c, s);
    wrap.append(d);
  });

  updateCount();
}

function updateCount() {
  if ($("selectedCount")) {
    $("selectedCount").textContent =
      state.prefs.selected.length + " roles selected";
  }
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function renderRoleEditor() {
  let w = $("roleEditor");
  if (!w) return;

  w.innerHTML = "";

  state.roles.forEach((r, ri) => {
    let c = document.createElement("div");
    c.className = "card";

    c.innerHTML = `
      <div class="row between">
        <div>
          <div class="eyebrow">Night order ${ri + 1}</div>
          <h2>${esc(r.name)}</h2>
        </div>
        <div class="row">
          <button data-up="${r.id}">↑</button>
          <button data-down="${r.id}">↓</button>
          <button class="danger" data-del="${r.id}">Remove</button>
        </div>
      </div>
      <div class="events"></div>
      <button class="ghost" data-add-event="${r.id}" style="margin-top:10px">
        ＋ Add voiceover event
      </button>
    `;

    let list = c.querySelector(".events");

    r.events.forEach(e => {
      let row = document.createElement("div");
      row.className = "event";

      row.innerHTML = `
        <div>
          <strong>${esc(e.label)}</strong>
          <small>
            ${e.key ? "Audio uploaded" : "No audio · test placeholder"}
            · gap after: ${e.gap}s
          </small>
        </div>
        <div class="row">
          <button data-edit-event="${e.id}">Edit</button>
          <button class="danger" data-remove-event="${e.id}">×</button>
        </div>
      `;

      list.append(row);
    });

    w.append(c);
  });

  w.querySelectorAll("[data-up]").forEach(b =>
    b.onclick = () => moveRole(b.dataset.up, -1)
  );

  w.querySelectorAll("[data-down]").forEach(b =>
    b.onclick = () => moveRole(b.dataset.down, 1)
  );

  w.querySelectorAll("[data-del]").forEach(b =>
    b.onclick = () => removeRole(b.dataset.del)
  );

  w.querySelectorAll("[data-add-event]").forEach(b =>
    b.onclick = () => addEvent(b.dataset.addEvent)
  );

  w.querySelectorAll("[data-edit-event]").forEach(b =>
    b.onclick = () => editEvent(b.dataset.editEvent)
  );

  w.querySelectorAll("[data-remove-event]").forEach(b =>
    b.onclick = () => removeEvent(b.dataset.removeEvent)
  );
}

function moveRole(id, delta) {
  let i = state.roles.findIndex(r => r.id === id);
  let j = i + delta;

  if (i < 0 || j < 0 || j >= state.roles.length) return;

  [state.roles[i], state.roles[j]] =
    [state.roles[j], state.roles[i]];

  save();
  renderRoleEditor();
  roleChecks();
}

function removeRole(id) {
  let r = state.roles.find(x => x.id === id);
  if (!r || !confirm("Remove " + r.name + "?")) return;

  state.roles = state.roles.filter(x => x.id !== id);
  state.prefs.selected = state.prefs.selected.filter(x => x !== id);

  save();
  renderRoleEditor();
  roleChecks();
}

function addEvent(id) {
  let r = state.roles.find(x => x.id === id);
  if (!r) return;

  let label = prompt("What should this recording say?");
  if (!label) return;

  r.events.push(makeEvent(label, "", state.defaults.action));

  save();
  renderRoleEditor();
}

async function editEvent(id) {
  let r = state.roles.find(x => x.events.some(e => e.id === id));
  let e = r?.events.find(x => x.id === id);

  if (!e) return;

  let label = prompt("Recording label / spoken line:", e.label);
  if (label === null) return;

  let gap = prompt("Silence after this recording, in seconds:", e.gap);
  if (gap === null) return;

  let fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept =
    ".mp3,.m4a,.wav,.aac,.flac,.ogg,audio/mpeg,audio/mp4,audio/wav,audio/aac,audio/ogg";

  fileInput.onchange = async () => {
    try {
      if (fileInput.files[0]) {
        let key = e.key || "event-" + e.id;
        await upload(key, fileInput.files[0]);
        e.key = key;
      }

      e.label = label;
      e.gap = Math.max(0, Number(gap) || 0);

      await save();
      renderRoleEditor();
      toast("Voiceover updated");
    } catch (err) {
      console.error(err);
      toast("Could not save this voiceover");
    }
  };

  fileInput.click();
}

function removeEvent(id) {
  state.roles.forEach(r => {
    r.events = r.events.filter(e => e.id !== id);
  });

  save();
  renderRoleEditor();
}

function renderGlobals() {
  let labels = {
    close: "Everyone close your eyes",
    open: "Everyone open your eyes",
    warning: "1 minute remaining",
    timeout: "Time's up / voting countdown"
  };

  let w = $("globalEditor");
  if (!w) return;

  w.innerHTML = "";

  Object.entries(labels).forEach(([key, label]) => {
    let d = document.createElement("div");
    d.className = "event";

    d.innerHTML = `
      <div>
        <strong>${label}</strong>
        <small>
          ${state.globals[key] ? "Audio uploaded" : "No audio · test placeholder"}
        </small>
      </div>
      <button data-global="${key}">Upload / replace</button>
    `;

    w.append(d);
  });

  w.querySelectorAll("[data-global]").forEach(b => {
    b.onclick = () => {
      let key = b.dataset.global;
      let i = document.createElement("input");

      i.type = "file";
      i.accept =
        ".mp3,.m4a,.wav,.aac,.flac,.ogg,audio/mpeg,audio/mp4,audio/wav,audio/aac,audio/ogg";

      i.onchange = async () => {
        if (!i.files[0]) return;

        let k = "global-" + key;

        await upload(k, i.files[0]);
        state.globals[key] = k;

        await save();
        renderGlobals();
      };

      i.click();
    };
  });
}

function renderEffects() {
  let w = $("effectList");
  if (!w) return;

  w.innerHTML = state.effects.length
    ? "<hr><h3>Uploaded effects</h3>"
    : "";

  state.effects.forEach(e => {
    let d = document.createElement("div");
    d.className = "event";

    d.innerHTML = `
      <div>
        <strong>${esc(e.name)}</strong>
        <small>Randomly selected in silent gaps</small>
      </div>
      <button class="danger">Remove</button>
    `;

    d.querySelector("button").onclick = async () => {
      await delAsset(e.key);
      state.effects = state.effects.filter(x => x.id !== e.id);
      await save();
      renderEffects();
    };

    w.append(d);
  });
}

function syncSettings() {
  const setValue = (id, value) => {
    if ($(id)) $(id).value = value;
  };

  const setChecked = (id, value) => {
    if ($(id)) $(id).checked = value;
  };

  setValue("defaultActionGap", state.defaults.action);
  setValue("defaultTransitionGap", state.defaults.transition);
  setChecked("effectsEnabled", state.prefs.effects);
  setValue("effectFrequency", state.prefs.frequency);
  setValue("effectVariation", state.prefs.variation);
  setValue("musicVolume", state.prefs.musicVolume);
  setValue("voiceVolume", state.prefs.voiceVolume);
  setValue("effectVolume", state.prefs.effectVolume);
  setValue("musicToggle", state.prefs.music);

  if ($("musicStatus")) {
    $("musicStatus").textContent = state.music
      ? "Music uploaded — loops during the night."
      : "No music uploaded.";
  }
}

// --------------------------------------------------
// AUDIO AND GAME PLAYBACK
// --------------------------------------------------

let audio = {
  music: null,
  voice: null,
  effect: null,
  active: false,
  paused: false,
  phase: "",
  remaining: 0,
  sequence: [],
  index: 0,
  runId: 0
};

let countdownTick = null;
let lastCountdownTime = 0;
let warningPlayed = false;

async function blobFor(key) {
  return key ? getAsset(key) : null;
}

function currentVolume(kind) {
  if (kind === "voice") return state.prefs.voiceVolume / 100;
  if (kind === "effect") return state.prefs.effectVolume / 100;
  return state.prefs.musicVolume / 100;
}

function updatePlayingVolumes() {
  if (audio.music) audio.music.volume = currentVolume("music");
  if (audio.voice) audio.voice.volume = currentVolume("voice");
  if (audio.effect) audio.effect.volume = currentVolume("effect");
}

function playBlob(blob, kind) {
  if (!blob || !audio.active) return Promise.resolve();

  return new Promise(resolve => {
    let a = new Audio(URL.createObjectURL(blob));
    a.preload = "auto";
    a.volume = currentVolume(kind);

    if (kind === "voice") audio.voice = a;
    if (kind === "effect") audio.effect = a;

    let finished = false;

    function finish() {
      if (finished) return;
      finished = true;

      a.onended = null;
      a.onerror = null;

      if (kind === "voice" && audio.voice === a) audio.voice = null;
      if (kind === "effect" && audio.effect === a) audio.effect = null;

      URL.revokeObjectURL(a.src);
      resolve();
    }

    a.onended = finish;

    a.onerror = () => {
      console.error("Audio playback error:", kind);
      toast("An audio recording could not be played");
      finish();
    };

    a.play().catch(err => {
      console.error("Audio play failed:", err);

      // Do not silently skip an announcement if Safari temporarily
      // refuses playback while the app is paused.
      if (audio.paused && audio.active) return;

      toast("Audio playback failed — check the recording format");
      finish();
    });
  });
}

async function startMusic() {
  stopMusic();

  if (state.prefs.music === "off" || !state.music || !audio.active) return;

  try {
    let b = await blobFor(state.music);
    if (!b || !audio.active || audio.phase !== "night") return;

    let m = new Audio(URL.createObjectURL(b));
    m.loop = true;
    m.volume = currentVolume("music");
    m.preload = "auto";

    audio.music = m;

    await m.play();
  } catch (err) {
    console.error("Background music could not start:", err);
  }
}

function stopMusic() {
  if (audio.music) {
    audio.music.pause();
    audio.music.currentTime = 0;
    URL.revokeObjectURL(audio.music.src);
    audio.music = null;
  }
}

async function fadeOutMusic(duration = 1600) {
  let m = audio.music;
  if (!m) return;

  let startingVolume = m.volume;
  let steps = 20;
  let stepTime = duration / steps;

  for (let i = 1; i <= steps; i++) {
    if (!audio.active || audio.music !== m) return;

    await wait(stepTime);

    if (!audio.active || audio.music !== m) return;

    m.volume = Math.max(
      0,
      startingVolume * (1 - i / steps)
    );
  }

  if (audio.music === m) stopMusic();
}

function pauseAudio() {
  [audio.voice, audio.effect, audio.music].forEach(a => {
    if (a && !a.paused) a.pause();
  });
}

function resumeAudio() {
  [audio.voice, audio.effect, audio.music].forEach(a => {
    if (a && a.paused) {
      a.play().catch(err => console.error("Audio resume failed:", err));
    }
  });
}

function wait(ms) {
  return new Promise(resolve => {
    let remaining = ms;
    let last = Date.now();

    function tick() {
      if (!audio.active) {
        resolve();
        return;
      }

      let now = Date.now();

      if (!audio.paused) {
        remaining -= now - last;
      }

      last = now;

      if (remaining <= 0) {
        resolve();
        return;
      }

      setTimeout(tick, Math.min(100, Math.max(10, remaining)));
    }

    tick();
  });
}

async function runGap(seconds) {
  let remaining = Math.max(0, Number(seconds) || 0);

  if (!remaining) return;

  if ($("runStatus")) $("runStatus").textContent = "Quiet action time";

  while (remaining > 0 && audio.active) {
    if (audio.paused) {
      await wait(120);
      continue;
    }

    let interval = Number(state.prefs.frequency) || 18;
    let variation = Number(state.prefs.variation) || 0;

    let delay = Math.max(
      2,
      interval + (Math.random() * 2 - 1) * variation
    );

    let chunk = Math.min(remaining, delay);

    await wait(chunk * 1000);

    if (!audio.active) return;

    remaining -= chunk;

    if (
      remaining > 0 &&
      state.prefs.effects &&
      state.effects.length
    ) {
      let e = state.effects[
        Math.floor(Math.random() * state.effects.length)
      ];

      let b = await blobFor(e.key);

      if (!b || !audio.active) continue;

      let duration = 0;

      try {
        let temp = new Audio(URL.createObjectURL(b));

        duration = await new Promise(resolve => {
          temp.onloadedmetadata = () => resolve(temp.duration || 0);
          temp.onerror = () => resolve(0);
        });

        URL.revokeObjectURL(temp.src);
      } catch (err) {
        console.error(err);
      }

      if (duration > 0 && audio.active) {
        if ($("runStatus")) {
          $("runStatus").textContent = "A sound in the darkness…";
        }

        await playBlob(b, "effect");

        // The full sound effect is added to the gap, so it
        // never steals time from the players' action window.
        remaining += duration;
      }
    }
  }
}

async function playEvent(ev) {
  if (!audio.active) return;

  if ($("runStatus")) $("runStatus").textContent = ev.label;

  let b = await blobFor(ev.key);

  if (!audio.active) return;

  if (b) {
    await playBlob(b, "voice");
  } else {
    // Silent placeholder for testing without uploaded audio.
    await wait(900);
  }

  if (!audio.active) return;

  await runGap(ev.gap);
}

// --------------------------------------------------
// NIGHT SEQUENCE
// --------------------------------------------------

async function runNight() {
  if (audio.active) return;

  audio.active = true;
  audio.paused = false;
  audio.phase = "night";
  audio.index = 0;
  audio.runId++;

  let thisRun = audio.runId;

  audio.sequence = [
    {
      label: "Everyone close your eyes",
      key: state.globals.close,
      gap: state.defaults.transition
    }
  ];

  state.roles
    .filter(r => state.prefs.selected.includes(r.id))
    .forEach(r => {
      r.events.forEach(e => {
        audio.sequence.push({ ...e });
      });
    });

  audio.sequence.push({
    label: "Everyone open your eyes",
    key: state.globals.open,
    gap: 0
  });

  show("run");

  if ($("phaseEyebrow")) $("phaseEyebrow").textContent = "Night sequence";
  if ($("phaseTitle")) $("phaseTitle").textContent = "Eyes closed";
  if ($("countdown")) $("countdown").textContent = "—";

  if ($("pauseBtn")) $("pauseBtn").classList.remove("hidden");
  if ($("resumeBtn")) $("resumeBtn").classList.add("hidden");

  await startMusic();

  while (
    audio.active &&
    audio.index < audio.sequence.length &&
    thisRun === audio.runId
  ) {
    let event = audio.sequence[audio.index];

    await playEvent(event);

    if (!audio.active || thisRun !== audio.runId) return;

    // Advance only after the current announcement and its gap
    // have genuinely finished.
    audio.index++;
  }

  if (!audio.active || thisRun !== audio.runId) return;

  audio.phase = "vote";

  audio.remaining = state.prefs.minutes * 60;
  warningPlayed = false;

  if ($("phaseEyebrow")) $("phaseEyebrow").textContent = "Discussion";
  if ($("phaseTitle")) $("phaseTitle").textContent = "Everyone is awake";
  if ($("runStatus")) $("runStatus").textContent = "Discuss, then vote";

  // The discussion timer begins immediately after the final
  // opening-eyes announcement. Music fades out alongside it.
  startCountdown();
  fadeOutMusic();
}

// --------------------------------------------------
// DISCUSSION TIMER
// --------------------------------------------------

function startCountdown() {
  clearInterval(countdownTick);

  lastCountdownTime = Date.now();

  function tick() {
    if (!audio.active || audio.paused || audio.phase !== "vote") return;

    let now = Date.now();
    let elapsed = (now - lastCountdownTime) / 1000;
    lastCountdownTime = now;

    audio.remaining = Math.max(0, audio.remaining - elapsed);

    updateRun();

    if (!warningPlayed && audio.remaining <= 60 && audio.remaining > 0) {
      warningPlayed = true;
      playBlobForGlobal("warning");
    }

    if (audio.remaining <= 0) {
      clearInterval(countdownTick);
      countdownTick = null;
      finishTimer();
    }
  }

  tick();
  countdownTick = setInterval(tick, 100);
}

function updateRun() {
  if ($("countdown")) {
    $("countdown").textContent = fmt(audio.remaining);
  }

  let total = state.prefs.minutes * 60;

  if ($("progressBar")) {
    $("progressBar").style.width =
      (100 * (1 - audio.remaining / total)) + "%";
  }
}

async function playBlobForGlobal(k) {
  if (!audio.active) return;

  let b = await blobFor(state.globals[k]);

  if (b && audio.active) {
    await playBlob(b, "voice");
  }
}

async function finishTimer() {
  if (!audio.active) return;

  if ($("runStatus")) $("runStatus").textContent = "Time's up";

  await playBlobForGlobal("timeout");

  if (!audio.active) return;

  resetToHome();
}

// --------------------------------------------------
// PAUSE, RESUME AND CANCEL
// --------------------------------------------------

function pauseRun() {
  if (!audio.active || audio.paused) return;

  audio.paused = true;

  pauseAudio();

  if (audio.phase === "vote") {
    clearInterval(countdownTick);
    countdownTick = null;
  }

  if ($("pauseBtn")) $("pauseBtn").classList.add("hidden");
  if ($("resumeBtn")) $("resumeBtn").classList.remove("hidden");
  if ($("runStatus")) $("runStatus").textContent = "Paused";
}

function resumeRun() {
  if (!audio.active || !audio.paused) return;

  audio.paused = false;

  resumeAudio();

  if ($("pauseBtn")) $("pauseBtn").classList.remove("hidden");
  if ($("resumeBtn")) $("resumeBtn").classList.add("hidden");

  if (audio.phase === "vote") {
    startCountdown();
  } else {
    if ($("runStatus")) $("runStatus").textContent = "Resuming…";
  }
}

function resetToHome() {
  audio.active = false;
  audio.paused = false;
  audio.runId++;

  clearInterval(countdownTick);
  countdownTick = null;

  [audio.voice, audio.effect].forEach(a => {
    if (a) {
      a.pause();
      a.currentTime = 0;
    }
  });

  audio.voice = null;
  audio.effect = null;

  stopMusic();

  audio.sequence = [];
  audio.index = 0;
  audio.phase = "";

  show("home");

  if ($("cancelModal")) $("cancelModal").classList.add("hidden");
  if ($("runStatus")) $("runStatus").textContent = "";

  roleChecks();

  if ($("timerMinutes")) {
    $("timerMinutes").value = state.prefs.minutes;
  }

  save();
}

// --------------------------------------------------
// SETTINGS AND CONTROLS
// --------------------------------------------------

function openSettings(tab = "roles") {
  show("settings");

  document.querySelectorAll(".tabs button").forEach(b => {
    b.classList.toggle("active", b.dataset.tab === tab);
  });

  ["roles", "global", "effects", "music"].forEach(x => {
    if ($("tab-" + x)) {
      $("tab-" + x).classList.toggle("hidden", x !== tab);
    }
  });

  renderRoleEditor();
  renderGlobals();
  renderEffects();
  syncSettings();
}

document.querySelectorAll(".tabs button").forEach(b => {
  b.onclick = () => openSettings(b.dataset.tab);
});

if ($("settingsShortcut")) {
  $("settingsShortcut").onclick = () => openSettings();
}

if ($("manageRoles")) {
  $("manageRoles").onclick = () => openSettings("roles");
}

if ($("backHome")) {
  $("backHome").onclick = () => {
    show("home");
    roleChecks();
  };
}

if ($("addRole")) {
  $("addRole").onclick = () => {
    let n = $("newRoleName").value.trim();
    if (!n) return;

    state.roles.push(newRole(n));
    $("newRoleName").value = "";

    save();
    renderRoleEditor();
    roleChecks();
  };
}

if ($("saveDefaults")) {
  $("saveDefaults").onclick = () => {
    state.defaults.action = Math.max(
      0,
      Number($("defaultActionGap").value) || 0
    );

    state.defaults.transition = Math.max(
      0,
      Number($("defaultTransitionGap").value) || 0
    );

    save();
    toast("Timing defaults saved");
  };
}

if ($("effectFiles")) {
  $("effectFiles").onchange = async e => {
    for (let f of e.target.files) {
      let key = "effect-" + uid();

      await upload(key, f);

      state.effects.push({
        id: uid(),
        key,
        name: f.name
      });
    }

    save();
    renderEffects();
    e.target.value = "";
  };
}

if ($("musicFile")) {
  $("musicFile").onchange = async e => {
    let f = e.target.files[0];
    if (!f) return;

    let key = "music-main";

    await upload(key, f);
    state.music = key;

    save();
    syncSettings();

    e.target.value = "";
  };
}

["musicVolume", "voiceVolume", "effectVolume"].forEach(id => {
  if (!$(id)) return;

  $(id).oninput = () => {
    let k = id === "musicVolume"
      ? "musicVolume"
      : id === "voiceVolume"
        ? "voiceVolume"
        : "effectVolume";

    state.prefs[k] = Number($(id).value);

    updatePlayingVolumes();
    save();
  };
});

if ($("effectsEnabled")) {
  $("effectsEnabled").onchange = () => {
    state.prefs.effects = $("effectsEnabled").checked;
    save();
  };
}

if ($("effectFrequency")) {
  $("effectFrequency").onchange = () => {
    state.prefs.frequency = Math.max(
      3,
      Number($("effectFrequency").value) || 18
    );

    save();
  };
}

if ($("effectVariation")) {
  $("effectVariation").onchange = () => {
    state.prefs.variation = Math.max(
      0,
      Number($("effectVariation").value) || 0
    );

    save();
  };
}

if ($("timerMinutes")) {
  $("timerMinutes").onchange = () => {
    state.prefs.minutes = Number($("timerMinutes").value);
    save();
  };
}

// The music toggle can now live in Settings instead of the main screen.
if ($("musicToggle")) {
  $("musicToggle").onchange = () => {
    state.prefs.music = $("musicToggle").value;
    save();
  };
}

if ($("startBtn")) {
  $("startBtn").onclick = () => {
    state.prefs.minutes = Number($("timerMinutes")?.value || state.prefs.minutes);

    if ($("musicToggle")) {
      state.prefs.music = $("musicToggle").value;
    }

    save();

    if (
      !state.prefs.selected.length &&
      !confirm("No roles selected. Start with just the opening and ending announcements?")
    ) return;

    runNight();
  };
}

if ($("pauseBtn")) $("pauseBtn").onclick = pauseRun;
if ($("resumeBtn")) $("resumeBtn").onclick = resumeRun;

if ($("cancelBtn")) {
  $("cancelBtn").onclick = () => {
    $("cancelModal").classList.remove("hidden");
    pauseRun();
  };
}

if ($("noCancel")) {
  $("noCancel").onclick = () => {
    $("cancelModal").classList.add("hidden");
    resumeRun();
  };
}

if ($("yesCancel")) {
  $("yesCancel").onclick = resetToHome;
}

// --------------------------------------------------
// INITIALISE
// --------------------------------------------------

(async () => {
  try {
    db = await openDB();
    await load();

    if (!state.roles.length) {
      state.roles = [
        newRole("Werewolves"),
        newRole("Seer"),
        newRole("Robber"),
        newRole("Troublemaker"),
        newRole("Minion")
      ];

      state.prefs.selected = [
        state.roles[0].id,
        state.roles[1].id,
        state.roles[2].id
      ];

      await save();
    }

    roleChecks();

    if ($("timerMinutes")) {
      $("timerMinutes").value = state.prefs.minutes;
    }

    if ($("musicToggle")) {
      $("musicToggle").value = state.prefs.music;
    }

    syncSettings();

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  } catch (err) {
    console.error("App initialisation failed:", err);
    toast("App could not load its saved data");
  }
})();
