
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
    voiceVolume: 100,
    musicDucking: 50
  }
};

let db;
let audioContext = null;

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

    state.roles = (state.roles || []).map(role => ({
      ...role,
      events: Array.isArray(role.events) ? role.events : [],
      nightAction: role.nightAction !== false,
      cardCount: Math.max(
        1,
        Number(role.cardCount) ||
        (/^(krampus|werewolves?)$/i.test(role.name.trim()) ? 2 : 1)
      )
    }));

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

function newRole(name, nightAction = true) {
  const isKrampus = /^(krampus|werewolves?)$/i.test(name.trim());

  return {
    id: uid(),
    name,
    nightAction,
    cardCount: isKrampus ? 2 : 1,
    events: nightAction ? [
      makeEvent(name + ", open your eyes", "", state.defaults.action),
      makeEvent(name + ", close your eyes", "", state.defaults.transition)
    ] : []
  };
}

async function upload(key, file) {
  await putAsset(key, file);
  return key;
}

// --------------------------------------------------
// ROLE SELECTION AND CARD COUNT
// --------------------------------------------------

function selectedCardTotal() {
  return state.roles
    .filter(role => state.prefs.selected.includes(role.id))
    .reduce((total, role) => {
      return total + Math.max(1, Number(role.cardCount) || 1);
    }, 0);
}

function updateCount() {
  const total = selectedCardTotal();
  const playerCount = total - 3;

  if (!$("selectedCount")) return;

  if (total < 3) {
    $("selectedCount").textContent =
      `${total} roles selected (3 centre cards required)`;
    return;
  }

  $("selectedCount").textContent =
    `${total} roles selected (${playerCount} players, 3 in centre)`;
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

    if (Number(role.cardCount) > 1) {
      const quantity = document.createElement("small");
      quantity.className = "roleQuantity";
      quantity.textContent = `×${role.cardCount}`;
      label.append(quantity);
    }

    if (role.nightAction === false) {
      const passive = document.createElement("small");
      passive.className = "rolePassive";
      passive.textContent = "No night action";
      label.append(passive);
    }

    wrap.append(label);
  });

  updateCount();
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
          <div class="eyebrow">Role ${index + 1}</div>
          <h2>${esc(role.name)}</h2>
        </div>
        <div class="row">
          <button data-up="${role.id}">↑</button>
          <button data-down="${role.id}">↓</button>
          <button class="danger" data-del="${role.id}">Remove</button>
        </div>
      </div>

      <div class="roleSettings">
        <label class="roleOption">
          <input type="checkbox"
            data-night-action="${role.id}"
            ${role.nightAction !== false ? "checked" : ""}>
          <span>
            <strong>Has a night action</strong>
            <small>Untick this if the role does nothing during the night.</small>
          </span>
        </label>

        <div class="cardQuantity">
          <label for="card-count-${role.id}">Number of cards in the deck</label>
          <input
            id="card-count-${role.id}"
            data-card-count="${role.id}"
            type="number"
            min="1"
            max="20"
            value="${Math.max(1, Number(role.cardCount) || 1)}">
        </div>
      </div>

      <div class="events ${role.nightAction === false ? "hidden" : ""}">
        ${role.nightAction === false
          ? `<p class="small">This role has no night action, so no voiceovers will play.</p>`
          : ""}
      </div>

      ${role.nightAction !== false ? `
        <button class="ghost" data-add-event="${role.id}" style="margin-top:10px">
          ＋ Add voiceover event
        </button>
      ` : ""}
    `;

    const list = card.querySelector(".events");

    if (role.nightAction !== false) {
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
    }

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

  wrap.querySelectorAll("[data-night-action]").forEach(input => {
    input.onchange = () => {
      const role = state.roles.find(item => item.id === input.dataset.nightAction);
      if (!role) return;

      role.nightAction = input.checked;

      if (!Array.isArray(role.events)) role.events = [];

      save();
      renderRoleEditor();
      roleChecks();
    };
  });

  wrap.querySelectorAll("[data-card-count]").forEach(input => {
    input.onchange = () => {
      const role = state.roles.find(item => item.id === input.dataset.cardCount);
      if (!role) return;

      role.cardCount = Math.max(1, Math.min(20, Number(input.value) || 1));
      input.value = role.cardCount;

      save();
      roleChecks();
    };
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
// SETTINGS AND VOLUME SLIDERS
// --------------------------------------------------

function setupVolumeSliders() {
  ["musicVolume", "voiceVolume"].forEach(id => {
    const input = $(id);
    if (!input || input.dataset.volumeReady) return;

    input.dataset.volumeReady = "true";
    input.type = "range";
    input.min = "0";
    input.max = "100";
    input.step = "1";

    input.addEventListener("input", () => {
      state.prefs[id] = Number(input.value);
      updatePlayingVolumes();
      save();
    });

    input.addEventListener("change", () => {
      state.prefs[id] = Number(input.value);
      save();
    });
  });

  // Create the ducking control in the Music settings.
  const musicTab = $("tab-music");

  if (musicTab && !$("musicDuckingControl")) {
    const control = document.createElement("div");
    control.className = "card";
    control.id = "musicDuckingControl";

    control.innerHTML = `
      <h2>Voiceover ducking</h2>
      <p class="small">
        Automatically lower the background music while a voiceover is playing.
      </p>

      <label for="musicDucking">
        Music volume during voiceovers:
        <strong id="musicDuckingValue">50%</strong>
      </label>

      <input
        id="musicDucking"
        type="range"
        min="0"
        max="100"
        step="1"
        style="width:100%">

      <p class="small">
        0% = music silent · 100% = no reduction
      </p>
    `;

    musicTab.appendChild(control);

    $("musicDucking").addEventListener("input", () => {
      state.prefs.musicDucking = Number($("musicDucking").value);

      $("musicDuckingValue").textContent =
        state.prefs.musicDucking + "%";

      updatePlayingVolumes();
      save();
    });
  }

  syncSettings();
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

  if ($("musicDucking")) {
    const ducking = state.prefs.musicDucking ?? 50;
    $("musicDucking").value = ducking;
    $("musicDuckingValue").textContent = ducking + "%";
  }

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
// AUDIO PLAYBACK AND WEB AUDIO VOLUME CONTROL
// --------------------------------------------------

let audio = {
  music: null,
  voice: null,

  musicSource: null,
  voiceSource: null,

  musicGain: null,
  voiceGain: null,

  voiceUrl: null,
  musicUrl: null,

  musicDucked: false,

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
  const value = kind === "voice"
    ? state.prefs.voiceVolume
    : state.prefs.musicVolume;

  return Math.max(0, Math.min(1, Number(value) / 100));
}

function effectiveMusicVolume() {
  const normalVolume = currentVolume("music");

  const ducking = Math.max(
    0,
    Math.min(1, Number(state.prefs.musicDucking ?? 50) / 100)
  );

  return normalVolume * (audio.musicDucked ? ducking : 1);
}

function setMusicDucked(ducked) {
  audio.musicDucked = ducked;
  updatePlayingVolumes();
}

function ensureAudioContext() {
  if (audioContext) return audioContext;

  const AudioContextClass =
    window.AudioContext || window.webkitAudioContext;

  if (!AudioContextClass) {
    console.warn("Web Audio API unavailable. Using basic audio volume.");
    return null;
  }

  try {
    audioContext = new AudioContextClass();
    return audioContext;
  } catch (error) {
    console.error("Could not create AudioContext:", error);
    return null;
  }
}

function resumeAudioContext() {
  const context = ensureAudioContext();

  if (!context || context.state === "running") {
    return Promise.resolve();
  }

  return context.resume().catch(error => {
    console.error("Could not resume audio context:", error);
  });
}

function connectAudioElement(player, kind) {
  const context = ensureAudioContext();
  if (!context) return false;

  const sourceKey = kind === "voice" ? "voiceSource" : "musicSource";
  const gainKey = kind === "voice" ? "voiceGain" : "musicGain";

  if (audio[sourceKey]) return true;

  try {
    const source = context.createMediaElementSource(player);
    const gain = context.createGain();

    gain.gain.value = kind === "music"
      ? effectiveMusicVolume()
      : currentVolume(kind);

    source.connect(gain);
    gain.connect(context.destination);

    audio[sourceKey] = source;
    audio[gainKey] = gain;

    return true;
  } catch (error) {
    console.error("Could not connect audio volume control:", error);
    return false;
  }
}

function updatePlayingVolumes() {
  if (audio.music) {
    if (audio.musicGain && audioContext) {
      audio.musicGain.gain.setTargetAtTime(
        effectiveMusicVolume(),
        audioContext.currentTime,
        0.18
      );
    } else {
      audio.music.volume = effectiveMusicVolume();
    }
  }

  if (audio.voice) {
    if (audio.voiceGain && audioContext) {
      audio.voiceGain.gain.setTargetAtTime(
        currentVolume("voice"),
        audioContext.currentTime,
        0.015
      );
    } else {
      audio.voice.volume = currentVolume("voice");
    }
  }
}

async function blobFor(key) {
  return key ? getAsset(key) : null;
}

function getVoicePlayer() {
  if (!audio.voice) {
    audio.voice = new Audio();
    audio.voice.preload = "auto";

    const connected = connectAudioElement(audio.voice, "voice");

    if (!connected) {
      audio.voice.volume = currentVolume("voice");
    }
  }

  return audio.voice;
}

function playBlob(blob) {
  if (!blob || !audio.active) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const player = getVoicePlayer();

    setMusicDucked(true);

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

      setMusicDucked(false);
      resolve();
    };

    if (audio.voiceGain && audioContext) {
      audio.voiceGain.gain.setTargetAtTime(
        currentVolume("voice"),
        audioContext.currentTime,
        0.015
      );
    } else {
      player.volume = currentVolume("voice");
    }

    player.onended = cleanup;

    player.onerror = () => {
      if (finished) return;
      finished = true;
      player.onended = null;
      player.onerror = null;

      setMusicDucked(false);
      reject(new Error("The recording could not be decoded or played."));
    };

    player.src = url;
    player.load();

    const attemptPlayback = () => {
      if (!audio.active || audio.paused) return;

      player.play().catch(error => {
        if (audio.paused && audio.active) return;

        console.error("Voiceover playback failed:", error);

        setMusicDucked(false);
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

    const connected = connectAudioElement(player, "music");

    if (!connected) {
      player.volume = effectiveMusicVolume();
    }

    player.src = url;
    await player.play();

  } catch (error) {
    console.error("Background music could not start:", error);
    toast("Background music could not start");
  }
}

function stopMusic() {
  if (!audio.music) return;

  const player = audio.music;

  player.pause();
  player.currentTime = 0;

  if (audio.musicUrl) URL.revokeObjectURL(audio.musicUrl);

  if (audio.musicSource) {
    try { audio.musicSource.disconnect(); } catch (error) {}
    audio.musicSource = null;
  }

  if (audio.musicGain) {
    try { audio.musicGain.disconnect(); } catch (error) {}
    audio.musicGain = null;
  }

  audio.music = null;
  audio.musicUrl = null;
}

async function fadeOutMusic(duration = 700) {
  const player = audio.music;
  if (!player) return;

  const gain = audio.musicGain;
  const startingVolume = gain ? gain.gain.value : player.volume;

  const steps = 28;
  const interval = duration / steps;

  for (let step = 1; step <= steps; step++) {
    if (!audio.active || audio.music !== player) return;

    await wait(interval);

    if (!audio.active || audio.music !== player) return;

    const newVolume = startingVolume * (1 - step / steps);

    if (gain && audioContext) {
      gain.gain.setValueAtTime(
        Math.max(0, newVolume),
        audioContext.currentTime
      );
    } else {
      player.volume = Math.max(0, newVolume);
    }
  }

  if (audio.music === player) stopMusic();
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

      if (!audio.paused) remaining -= now - previous;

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

  if ($("runStatus")) $("runStatus").textContent = event.label;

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

  const audioReady = resumeAudioContext();

  audio.active = true;
  audio.paused = false;
  audio.phase = "night";
  audio.index = 0;
  audio.runId++;
  audio.musicDucked = false;

  const thisRun = audio.runId;

  if ($("voteNowBtn")) $("voteNowBtn").style.display = "none";

  audio.sequence = [{
    label: "Everyone close your eyes",
    key: state.globals.close,
    gap: state.defaults.transition
  }];

  state.roles
    .filter(role =>
      state.prefs.selected.includes(role.id) &&
      role.nightAction !== false
    )
    .forEach(role => {
      (role.events || []).forEach(event => {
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
    await audioReady;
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

    if ($("runStatus")) $("runStatus").textContent = "Finishing the night…";

    await fadeOutMusic(5000);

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

  if ($("voteNowBtn")) $("voteNowBtn").style.display = "block";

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
  if ($("countdown")) $("countdown").textContent = fmt(audio.remaining);

  const total = state.prefs.minutes * 60;

  if ($("progressBar")) {
    $("progressBar").style.width =
      (100 * (1 - audio.remaining / total)) + "%";
  }
}

async function playBlobForGlobal(key) {
  if (!audio.active) return;

  const blob = await blobFor(state.globals[key]);

  if (blob && audio.active) await playBlob(blob);
}

async function finishTimer() {
  if (!audio.active || audio.phase === "ending") return;

  audio.phase = "ending";

  if ($("voteNowBtn")) $("voteNowBtn").style.display = "none";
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

  resumeAudioContext();

  audio.paused = false;
  resumeAudio();

  if ($("pauseBtn")) $("pauseBtn").classList.remove("hidden");
  if ($("resumeBtn")) $("resumeBtn").classList.add("hidden");

  if (audio.phase === "vote") startCountdown();
}

function resetToHome() {
  audio.active = false;
  audio.paused = false;
  audio.runId++;
  audio.musicDucked = false;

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

  if ($("voteNowBtn")) $("voteNowBtn").style.display = "none";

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

    const hasNightAction = $("newRoleNightAction")?.checked ?? true;

    state.roles.push(newRole(name, hasNightAction));
    $("newRoleName").value = "";

    if ($("newRoleNightAction")) {
      $("newRoleNightAction").checked = true;
    }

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
// BACKUP AND RESTORE
// --------------------------------------------------

function bytesToBase64(bytes) {
  let binary = "";
  const chunkSize = 32768;

  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(
      ...bytes.subarray(i, i + chunkSize)
    );
  }

  return btoa(binary);
}

function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}

async function exportBackup() {
  try {
    toast("Preparing backup…");

    const transaction = db.transaction(STORE, "readonly");
    const objectStore = transaction.objectStore(STORE);

    const [keys, values] = await Promise.all([
      new Promise((resolve, reject) => {
        const request = objectStore.getAllKeys();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      }),
      new Promise((resolve, reject) => {
        const request = objectStore.getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      })
    ]);

    const assets = [];

    for (let i = 0; i < keys.length; i++) {
      const blob = values[i];

      if (!(blob instanceof Blob)) continue;

      const bytes = new Uint8Array(await blob.arrayBuffer());

      assets.push({
        key: keys[i],
        type: blob.type || "application/octet-stream",
        name: blob.name || "",
        lastModified: blob.lastModified || 0,
        data: bytesToBase64(bytes)
      });
    }

    const backup = {
      app: "Gollah's Krampus",
      version: 1,
      created: new Date().toISOString(),
      state,
      assets
    };

    const file = new Blob(
      [JSON.stringify(backup)],
      { type: "application/json" }
    );

    const url = URL.createObjectURL(file);
    const link = document.createElement("a");

    link.href = url;
    link.download = "gollahs-krampus-backup.json";
    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 60000);

    toast("Backup exported successfully!");
  } catch (error) {
    console.error("Backup failed:", error);
    toast("Backup failed. Check available storage.");
  }
}

async function importBackup(file) {
  if (!file) return;

  try {
    toast("Reading backup…");

    const backup = JSON.parse(await file.text());

    if (
      backup.app !== "Gollah's Krampus" ||
      backup.version !== 1 ||
      !backup.state ||
      !Array.isArray(backup.assets)
    ) {
      throw new Error("This is not a valid Krampus backup.");
    }

    const confirmed = confirm(
      "Restore this backup?\n\n" +
      "This will replace the current roles, settings and uploaded audio files."
    );

    if (!confirmed) return;

    const newState = backup.state;

    if (
      !Array.isArray(newState.roles) ||
      !newState.prefs ||
      !newState.globals ||
      !newState.defaults
    ) {
      throw new Error("The backup is missing required settings.");
    }

    const restoredAssets = backup.assets.map(asset => {
      if (
        typeof asset.key !== "string" ||
        typeof asset.data !== "string"
      ) {
        throw new Error("The backup contains an invalid audio file.");
      }

      const bytes = base64ToBytes(asset.data);

      return {
        key: asset.key,
        blob: new Blob([bytes], {
          type: asset.type || "application/octet-stream"
        })
      };
    });

    await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, "readwrite");
      const objectStore = transaction.objectStore(STORE);

      objectStore.clear();

      restoredAssets.forEach(asset => {
        objectStore.put(asset.blob, asset.key);
      });

      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });

    state = {
      ...state,
      ...newState,
      roles: newState.roles.map(role => ({
        ...role,
        events: Array.isArray(role.events) ? role.events : [],
        nightAction: role.nightAction !== false,
        cardCount: Math.max(
          1,
          Number(role.cardCount) ||
          (/^(krampus|werewolves?)$/i.test(role.name.trim()) ? 2 : 1)
        )
      })),
      prefs: {
        ...state.prefs,
        ...newState.prefs,
        musicDucking: newState.prefs.musicDucking ?? 50
      },
      defaults: {
        ...state.defaults,
        ...newState.defaults
      },
      globals: {
        ...state.globals,
        ...newState.globals
      }
    };

    save();

    alert("Backup restored successfully! The app will now reload.");
    location.reload();

  } catch (error) {
    console.error("Restore failed:", error);
    alert("Could not restore backup:\n\n" + error.message);
  }
}

function setupBackupControls() {
  const tab = $("tab-global");
  if (!tab || $("backupCard")) return;

  const card = document.createElement("div");
  card.className = "card";
  card.id = "backupCard";

  card.innerHTML = `
    <h2>Backup & restore</h2>
    <p>
      Save all your roles, settings and uploaded audio into one
      backup file. You can use it to transfer everything to
      another installation of Gollah's Krampus.
    </p>

    <button id="exportBackupBtn" class="primary"
      style="width:100%;margin-bottom:10px">
      ↓ Export complete backup
    </button>

    <button id="importBackupBtn" style="width:100%">
      ↑ Restore from backup
    </button>

    <input id="backupFilePicker"
      type="file"
      accept=".json,application/json"
      style="display:none">
  `;

  tab.appendChild(card);

  $("exportBackupBtn").onclick = exportBackup;

  $("importBackupBtn").onclick = () => {
    $("backupFilePicker").click();
  };

  $("backupFilePicker").onchange = async event => {
    const file = event.target.files?.[0];
    if (file) await importBackup(file);
    event.target.value = "";
  };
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
        newRole("Krampus", true),
        newRole("Seer", true),
        newRole("Robber", true),
        newRole("Troublemaker", true),
        newRole("Minion", true)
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

    setupVolumeSliders();
    setupVoteNowButton();
    setupBackupControls();

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }

  } catch (error) {
    console.error("App initialisation failed:", error);
    toast("App could not load its saved data");
  }
})();
