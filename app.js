
const $ = id => document.getElementById(id);

const DB = "nightNarratorDB";
const STORE = "assets";

let state = {
  roles: [],
  globals: { close: null, open: null, warning: null, timeout: null },
  music: null,
  defaults: { action: 10, transition: 0 },
  prefs: {
    minutes: 3,
    selected: [],
    music: "on",
    musicVolume: 20,
    voiceVolume: 100
  }
};

let db;

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function putAsset(key, file) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(file, key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

function getAsset(key) {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

function delAsset(key) {
  return new Promise(resolve => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = resolve;
    tx.onerror = resolve;
  });
}

function save() {
  localStorage.setItem("nn-state", JSON.stringify(state));
}

async function load() {
  try {
    const saved = JSON.parse(localStorage.getItem("nn-state") || "null");
    if (!saved) return;

    state = {
      ...state,
      ...saved,
      prefs: {
        ...state.prefs,
        ...saved.prefs
      },
      defaults: {
        ...state.defaults,
        ...saved.defaults
      },
      globals: {
        ...state.globals,
        ...saved.globals
      }
    };

    delete state.prefs.effects;
    delete state.prefs.frequency;
    delete state.prefs.variation;
    delete state.prefs.effectVolume;
    delete state.effects;
  } catch (error) {
    console.error("Could not load settings:", error);
  }
}

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function toast(message) {
  if (!$("toast")) return;
  $("toast").textContent = message;
  $("toast").classList.remove("hidden");
  setTimeout(() => $("toast").classList.add("hidden"), 3000);
}

function show(section) {
  ["home", "settings", "run"].forEach(id => {
    if ($(id)) $(id).classList.toggle("hidden", id !== section);
  });
}

function fmt(seconds) {
  seconds = Math.max(0, Math.ceil(seconds));
  return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" +
    String(seconds % 60).padStart(2, "0");
}

function makeEvent(label, key = "", gap = 0) {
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
  const wrap = $("roleChecks");
  if (!wrap) return;

  wrap.innerHTML = "";

  state.roles.forEach(role => {
    const label = document.createElement("label");
    label.className = "role";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = state.prefs.selected.includes(role.id);

    checkbox.onchange = () => {
      state.prefs.selected = checkbox.checked
        ? [...state.prefs.selected, role.id]
        : state.prefs.selected.filter(id => id !== role.id);

      save();
      updateCount();
    };

    const name = document.createElement("span");
    name.textContent = role.name;

    label.append(checkbox, name);
    wrap.append(label);
  });

  updateCount();
}

function updateCount() {
  if ($("selectedCount")) {
    $("selectedCount").textContent =
      state.prefs.selected.length + " roles selected";
  }
}

function esc(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

// --------------------------------------------------
// ROLE EDITOR
// --------------------------------------------------

function renderRoleEditor() {
  const wrap = $("roleEditor");
  if (!wrap) return;

  wrap.innerHTML = "";

  state.roles.forEach((role, index) => {
    const card = document.createElement("div");
    card.className = "card";

    card.innerHTML = `
      <div class="row between">
        <div>
          <div class="eyebrow">Night order ${index + 1}</div>
          <h2>${esc(role.name)}</h2>
        </div>
        <div class="row">
          <button data-up="${role.id}">↑</button>
          <button data-down="${role.id}">↓</button>
          <button class="danger" data-del="${role.id}">Remove</button>
        </div>
      </div>
      <div class="events"></div>
      <button class="ghost" data-add-event="${role.id}" style="margin-top:10px">
        ＋ Add voiceover event
      </button>
    `;

    const list = card.querySelector(".events");

    role.events.forEach(event => {
      const row = document.createElement("div");
      row.className = "event";

      row.innerHTML = `
        <div>
          <strong>${esc(event.label)}</strong>
          <small>
            ${event.key ? "Audio uploaded" : "No audio · test placeholder"}
            · gap after: ${event.gap}s
          </small>
        </div>
        <div class="row">
          <button data-edit-event="${event.id}">Edit</button>
          <button class="danger" data-remove-event="${event.id}">×</button>
        </div>
      `;

      list.append(row);
    });

    wrap.append(card);
  });

  wrap.querySelectorAll("[data-up]").forEach(button => {
    button.onclick = () => moveRole(button.dataset.up, -1);
  });

  wrap.querySelectorAll("[data-down]").forEach(button => {
    button.onclick = () => moveRole(button.dataset.down, 1);
  });

  wrap.querySelectorAll("[data-del]").forEach(button => {
    button.onclick = () => removeRole(button.dataset.del);
  });

  wrap.querySelectorAll("[data-add-event]").forEach(button => {
    button.onclick = () => addEvent(button.dataset.addEvent);
  });

  wrap.querySelectorAll("[data-edit-event]").forEach(button => {
    button.onclick = () => editEvent(button.dataset.editEvent);
  });

  wrap.querySelectorAll("[data-remove-event]").forEach(button => {
    button.onclick = () => removeEvent(button.dataset.removeEvent);
  });
}

function moveRole(id, delta) {
  const index = state.roles.findIndex(role => role.id === id);
  const next = index + delta;

  if (index < 0 || next < 0 || next >= state.roles.length) return;

  [state.roles[index], state.roles[next]] =
    [state.roles[next], state.roles[index]];

  save();
  renderRoleEditor();
  roleChecks();
}

function removeRole(id) {
  const role = state.roles.find(item => item.id === id);
  if (!role || !confirm("Remove " + role.name + "?")) return;

  state.roles = state.roles.filter(item => item.id !== id);
  state.prefs.selected = state.prefs.selected.filter(item => item !== id);

  save();
  renderRoleEditor();
  roleChecks();
}

function addEvent(id) {
  const role = state.roles.find(item => item.id === id);
  if (!role) return;

  const label = prompt("What should this recording say?");
  if (!label || !label.trim()) return;

  role.events.push(
    makeEvent(label.trim(), "", state.defaults.action)
  );

  save();
  renderRoleEditor();
}

async function editEvent(id) {
  const role = state.roles.find(item =>
    item.events.some(event => event.id === id)
  );
  const event = role?.events.find(item => item.id === id);
  if (!event) return;

  const label = prompt("Recording label / spoken line:", event.label);
  if (label === null) return;

  const gap = prompt("Silence after this recording, in seconds:", event.gap);
  if (gap === null) return;

  event.label = label.trim() || event.label;
  event.gap = Math.max(0, Number(gap) || 0);

  save();
  renderRoleEditor();

  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = ".mp3,.m4a,.wav,.aac,.flac,.ogg,audio/*";

  picker.onchange = async () => {
    const file = picker.files?.[0];
    if (!file) return;

    try {
      const key = event.key || "event-" + event.id;
      await upload(key, file);
      event.key = key;

      save();
      renderRoleEditor();
      toast("Voiceover updated");
    } catch (error) {
      console.error("Voiceover upload failed:", error);
      toast("Could not save this recording");
    }
  };

  picker.click();
}

async function removeEvent(id) {
  for (const role of state.roles) {
    const event = role.events.find(item => item.id === id);
    if (event?.key) await delAsset(event.key);

    role.events = role.events.filter(item => item.id !== id);
  }

  save();
  renderRoleEditor();
}

// --------------------------------------------------
// GLOBAL RECORDINGS
// --------------------------------------------------

function renderGlobals() {
  const labels = {
    close: "Everyone close your eyes",
    open: "Everyone open your eyes",
    warning: "1 minute remaining",
    timeout: "Time's up / voting countdown"
  };

  const wrap = $("globalEditor");
  if (!wrap) return;

  wrap.innerHTML = "";

  Object.entries(labels).forEach(([key, label]) => {
    const row = document.createElement("div");
    row.className = "event";

    row.innerHTML = `
      <div>
        <strong>${label}</strong>
        <small>
          ${state.globals[key] ? "Audio uploaded" : "No audio · test placeholder"}
        </small>
      </div>
      <button data-global="${key}">Upload / replace</button>
    `;

    wrap.append(row);
  });

  wrap.querySelectorAll("[data-global]").forEach(button => {
    button.onclick = () => {
      const key = button.dataset.global;
      const picker = document.createElement("input");

      picker.type = "file";
      picker.accept = ".mp3,.m4a,.wav,.aac,.flac,.ogg,audio/*";

      picker.onchange = async () => {
        const file = picker.files?.[0];
        if (!file) return;

        try {
          const assetKey = "global-" + key;
          await upload(assetKey, file);
          state.globals[key] = assetKey;

          save();
          renderGlobals();
          toast("Recording uploaded");
        } catch (error) {
          console.error(error);
          toast("Could not save this recording");
        }
      };

      picker.click();
    };
  });
}

// --------------------------------------------------
// SETTINGS AND VOLUME BUTTONS
// --------------------------------------------------

const volumeOptions = {
  musicVolume: [0, 10, 20, 25, 50, 75, 100],
  voiceVolume: [0, 25, 50, 75, 100]
};

function setupVolumeButtons() {
  Object.entries(volumeOptions).forEach(([id, options]) => {
    const input = $(id);
    if (!input || input.dataset.buttonsReady) return;

    input.dataset.buttonsReady = "true";
    input.style.display = "none";

    const group = document.createElement("div");
    group.className = "volume-button-group";
    group.id = id + "Buttons";
    group.style.cssText =
      "display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 16px;";

    options.forEach(value => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = value + "%";
      button.dataset.volume = value;
      button.style.cssText =
        "min-width:48px;padding:10px 12px;border-radius:12px;";

      button.onclick = () => {
        state.prefs[id] = value;
        input.value = value;

        updatePlayingVolumes();
        save();
        renderVolumeButtons();
      };

      group.append(button);
    });

    const host = input.closest("label") || input.parentElement;
    host.insertAdjacentElement("afterend", group);
  });

  renderVolumeButtons();
}

function renderVolumeButtons() {
  Object.keys(volumeOptions).forEach(id => {
    const group = $(id + "Buttons");
    if (!group) return;

    group.querySelectorAll("button").forEach(button => {
      const selected =
        Number(button.dataset.volume) === Number(state.prefs[id]);

      button.style.background = selected ? "#315e55" : "";
      button.style.color = selected ? "#ffffff" : "";
      button.style.border = selected
        ? "2px solid #315e55"
        : "1px solid #999";
      button.style.fontWeight = selected ? "700" : "400";
    });
  });
}

function syncSettings() {
  const setValue = (id, value) => {
    if ($(id)) $(id).value = value;
  };

  setValue("defaultActionGap", state.defaults.action);
  setValue("defaultTransitionGap", state.defaults.transition);
  setValue("musicVolume", state.prefs.musicVolume);
  setValue("voiceVolume", state.prefs.voiceVolume);
  setValue("musicToggle", state.prefs.music);

  renderVolumeButtons();

  if ($("musicStatus")) {
    $("musicStatus").textContent = state.music
      ? "Music uploaded — loops during the night."
      : "No music uploaded.";
  }
}

function openSettings(tab = "roles") {
  show("settings");

  document.querySelectorAll(".tabs button").forEach(button => {
    button.classList.toggle("active", button.dataset.tab === tab);
  });

  ["roles", "global", "music"].forEach(name => {
    if ($("tab-" + name)) {
      $("tab-" + name).classList.toggle("hidden", name !== tab);
    }
  });

  renderRoleEditor();
  renderGlobals();
  syncSettings();
}

// --------------------------------------------------
// AUDIO PLAYBACK
// --------------------------------------------------

let audio = {
  music: null,
  voice: null,
  voiceUrl: null,
  musicUrl: null,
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

function currentVolume(kind) {
  if (kind === "voice") {
    return Math.max(0, Math.min(1, Number(state.prefs.voiceVolume) / 100));
  }

  return Math.max(0, Math.min(1, Number(state.prefs.musicVolume) / 100));
}

function updatePlayingVolumes() {
  if (audio.music) {
    audio.music.volume = currentVolume("music");
  }

  if (audio.voice) {
    audio.voice.volume = currentVolume("voice");
  }
}

async function blobFor(key) {
  return key ? getAsset(key) : null;
}

function getVoicePlayer() {
  if (!audio.voice) {
    audio.voice = new Audio();
    audio.voice.preload = "auto";
  }

  return audio.voice;
}

function playBlob(blob) {
  if (!blob || !audio.active) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const player = getVoicePlayer();

    if (audio.voiceUrl) {
      URL.revokeObjectURL(audio.voiceUrl);
      audio.voiceUrl = null;
    }

    player.pause();
    player.onended = null;
    player.onerror = null;

    const url = URL.createObjectURL(blob);
    audio.voiceUrl = url;

    let finished = false;

    const cleanup = () => {
      if (finished) return;
      finished = true;

      player.onended = null;
      player.onerror = null;

      if (audio.voiceUrl === url) {
        URL.revokeObjectURL(url);
        audio.voiceUrl = null;
      }

      resolve();
    };

    player.volume = currentVolume("voice");
    player.onended = cleanup;

    player.onerror = () => {
      reject(new Error("The recording could not be decoded or played."));
    };

    player.src = url;
    player.load();

    const attemptPlayback = () => {
      if (!audio.active || audio.paused) return;

      player.play().catch(error => {
        if (audio.paused && audio.active) return;

        console.error("Voiceover playback failed:", error);
        reject(error);
      });
    };

    attemptPlayback();

    const checkPlayback = () => {
      if (finished) return;

      if (!audio.active) {
        player.pause();
        cleanup();
        return;
      }

      if (!audio.paused && player.paused && player.src === url) {
        attemptPlayback();
      }

      setTimeout(checkPlayback, 250);
    };

    checkPlayback();
  });
}

async function startMusic() {
  stopMusic();

  if (
    state.prefs.music === "off" ||
    !state.music ||
    !audio.active ||
    audio.phase !== "night"
  ) return;

  try {
    const blob = await blobFor(state.music);
    if (!blob || !audio.active || audio.phase !== "night") return;

    const player = new Audio();
    const url = URL.createObjectURL(blob);

    audio.music = player;
    audio.musicUrl = url;

    player.loop = true;
    player.preload = "auto";
    player.volume = currentVolume("music");
    player.src = url;

    await player.play();
  } catch (error) {
    console.error("Background music could not start:", error);
    toast("Background music could not start");
  }
}

function stopMusic() {
  if (!audio.music) return;

  audio.music.pause();
  audio.music.currentTime = 0;

  if (audio.musicUrl) {
    URL.revokeObjectURL(audio.musicUrl);
  }

  audio.music = null;
  audio.musicUrl = null;
}

async function fadeOutMusic(duration = 700) {
  const player = audio.music;
  if (!player) return;

  const startingVolume = player.volume;
  const steps = 28;
  const interval = duration / steps;

  for (let step = 1; step <= steps; step++) {
    if (!audio.active || audio.music !== player) return;

    await wait(interval);

    if (!audio.active || audio.music !== player) return;

    player.volume = startingVolume * (1 - step / steps);
  }

  if (audio.music === player) {
    stopMusic();
  }
}

function pauseAudio() {
  if (audio.voice && !audio.voice.paused) audio.voice.pause();
  if (audio.music && !audio.music.paused) audio.music.pause();
}

function resumeAudio() {
  if (audio.voice && audio.voice.paused && audio.voice.src) {
    audio.voice.play().catch(error => {
      console.error("Voiceover resume failed:", error);
    });
  }

  if (audio.music && audio.music.paused && audio.phase === "night") {
    audio.music.play().catch(error => {
      console.error("Music resume failed:", error);
    });
  }
}

function wait(milliseconds) {
  return new Promise(resolve => {
    let remaining = milliseconds;
    let previous = Date.now();

    function tick() {
      if (!audio.active) {
        resolve();
        return;
      }

      const now = Date.now();

      if (!audio.paused) {
        remaining -= now - previous;
      }

      previous = now;

      if (remaining <= 0) {
        resolve();
        return;
      }

      setTimeout(tick, Math.min(50, Math.max(10, remaining)));
    }

    tick();
  });
}

async function playEvent(event) {
  if (!audio.active) return;

  if ($("runStatus")) {
    $("runStatus").textContent = event.label;
  }

  const blob = await blobFor(event.key);
  if (!audio.active) return;

  if (blob) {
    await playBlob(blob);
  } else {
    await wait(900);
  }

  if (!audio.active) return;

  await wait(Math.max(0, Number(event.gap) || 0) * 1000);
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

  const thisRun = audio.runId;

  if ($("voteNowBtn")) $("voteNowBtn").style.display = "none";

  audio.sequence = [{
    label: "Everyone close your eyes",
    key: state.globals.close,
    gap: state.defaults.transition
  }];

  state.roles
    .filter(role => state.prefs.selected.includes(role.id))
    .forEach(role => {
      role.events.forEach(event => {
        audio.sequence.push({ ...event });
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

  try {
    await startMusic();

    while (
      audio.active &&
      audio.index < audio.sequence.length &&
      thisRun === audio.runId
    ) {
      const event = audio.sequence[audio.index];

      await playEvent(event);

      if (!audio.active || thisRun !== audio.runId) return;

      audio.index++;
    }

    if (!audio.active || thisRun !== audio.runId) return;

    if ($("runStatus")) {
      $("runStatus").textContent = "Finishing the night…";
    }

    await fadeOutMusic(700);

    if (!audio.active || thisRun !== audio.runId) return;

    stopMusic();

    audio.phase = "vote";
    audio.remaining = state.prefs.minutes * 60;
    warningPlayed = false;

    if ($("phaseEyebrow")) $("phaseEyebrow").textContent = "Discussion";
    if ($("phaseTitle")) $("phaseTitle").textContent = "Everyone is awake";
    if ($("runStatus")) $("runStatus").textContent = "Discuss, then vote";

    startCountdown();
  } catch (error) {
    console.error("Night sequence stopped:", error);

    if (audio.active && thisRun === audio.runId) {
      toast("A voiceover could not play. Check that recording and try again.");
      resetToHome();
    }
  }
}

// --------------------------------------------------
// DISCUSSION TIMER AND VOTE NOW
// --------------------------------------------------

function setupVoteNowButton() {
  if (!$("run") || $("voteNowBtn")) return;

  const button = document.createElement("button");
  button.id = "voteNowBtn";
  button.type = "button";
  button.textContent = "Vote now";
  button.style.cssText =
    "display:none;width:100%;margin:20px 0;padding:16px;" +
    "font-size:17px;border-radius:14px;";

  button.onclick = () => {
    if (!audio.active || audio.phase !== "vote") return;

    if (!confirm("Are you sure you want to end the timer and move to voting?")) {
      return;
    }

    clearInterval(countdownTick);
    countdownTick = null;

    audio.remaining = 0;
    updateRun();

    finishTimer();
  };

  const anchor = $("progressBar")?.parentElement ||
    $("countdown")?.parentElement ||
    $("run");

  anchor.insertAdjacentElement("afterend", button);
}

function startCountdown() {
  clearInterval(countdownTick);
  lastCountdownTime = Date.now();

  if ($("voteNowBtn")) {
    $("voteNowBtn").style.display = "block";
  }

  function tick() {
    if (!audio.active || audio.paused || audio.phase !== "vote") return;

    const now = Date.now();
    const elapsed = (now - lastCountdownTime) / 1000;
    lastCountdownTime = now;

    audio.remaining = Math.max(0, audio.remaining - elapsed);

    updateRun();

    if (!warningPlayed && audio.remaining <= 60 && audio.remaining > 0) {
      warningPlayed = true;
      playBlobForGlobal("warning").catch(error => {
        console.error("Warning recording failed:", error);
      });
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

  const total = state.prefs.minutes * 60;

  if ($("progressBar")) {
    $("progressBar").style.width =
      (100 * (1 - audio.remaining / total)) + "%";
  }
}

async function playBlobForGlobal(key) {
  if (!audio.active) return;

  const blob = await blobFor(state.globals[key]);

  if (blob && audio.active) {
    await playBlob(blob);
  }
}

async function finishTimer() {
  if (!audio.active || audio.phase === "ending") return;

  // Prevent the timer or Vote now button from triggering this twice.
  audio.phase = "ending";

  if ($("voteNowBtn")) {
    $("voteNowBtn").style.display = "none";
  }

  if ($("runStatus")) $("runStatus").textContent = "Time's up";

  try {
    await playBlobForGlobal("timeout");
  } catch (error) {
    console.error("End recording failed:", error);
  }

  if (audio.active) resetToHome();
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
  }
}

function resetToHome() {
  audio.active = false;
  audio.paused = false;
  audio.runId++;

  clearInterval(countdownTick);
  countdownTick = null;

  if (audio.voice) {
    audio.voice.pause();
    audio.voice.removeAttribute("src");
    audio.voice.load();
  }

  if (audio.voiceUrl) {
    URL.revokeObjectURL(audio.voiceUrl);
    audio.voiceUrl = null;
  }

  stopMusic();

  audio.sequence = [];
  audio.index = 0;
  audio.phase = "";

  if ($("voteNowBtn")) {
    $("voteNowBtn").style.display = "none";
  }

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
// CONTROLS AND SETTINGS
// --------------------------------------------------

document.querySelectorAll(".tabs button").forEach(button => {
  button.onclick = () => openSettings(button.dataset.tab);
});

if ($("settingsShortcut")) {
  $("settingsShortcut").onclick = () => openSettings();
}

if ($("backHome")) {
  $("backHome").onclick = () => {
    show("home");
    roleChecks();
  };
}

if ($("addRole")) {
  $("addRole").onclick = () => {
    const name = $("newRoleName").value.trim();
    if (!name) return;

    state.roles.push(newRole(name));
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

if ($("musicFile")) {
  $("musicFile").onchange = async event => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      await upload("music-main", file);
      state.music = "music-main";

      save();
      syncSettings();
      toast("Background music uploaded");
    } catch (error) {
      console.error(error);
      toast("Could not save the music file");
    }

    event.target.value = "";
  };
}

if ($("musicToggle")) {
  $("musicToggle").onchange = () => {
    state.prefs.music = $("musicToggle").value;
    save();
  };
}

if ($("timerMinutes")) {
  $("timerMinutes").onchange = () => {
    state.prefs.minutes = Number($("timerMinutes").value);
    save();
  };
}

if ($("startBtn")) {
  $("startBtn").onclick = () => {
    state.prefs.minutes = Number(
      $("timerMinutes")?.value || state.prefs.minutes
    );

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
    }

    save();

    roleChecks();

    if ($("timerMinutes")) {
      $("timerMinutes").value = state.prefs.minutes;
    }

    syncSettings();
    setupVolumeButtons();
    setupVoteNowButton();

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  } catch (error) {
    console.error("App initialisation failed:", error);
    toast("App could not load its saved data");
  }
})();
