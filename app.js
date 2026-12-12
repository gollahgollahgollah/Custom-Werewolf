const $=id=>document.getElementById(id);
const DB="nightNarratorDB", STORE="assets";
let state={roles:[],globals:{close:null,open:null,warning:null,timeout:null},effects:[],music:null,defaults:{action:10,transition:0},prefs:{minutes:3,selected:[],music:"on",effects:true,frequency:18,variation:8,musicVolume:35,voiceVolume:100,effectVolume:75}};
let db;
function openDB(){return new Promise((res,rej)=>{let r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
function putAsset(key,file){return new Promise((res,rej)=>{let tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).put(file,key);tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error)})}
function getAsset(key){return new Promise((res,rej)=>{let r=db.transaction(STORE).objectStore(STORE).get(key);r.onsuccess=()=>res(r.result||null);r.onerror=()=>rej(r.error)})}
function delAsset(key){return new Promise(res=>{let tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).delete(key);tx.oncomplete=res})}
async function save(){localStorage.setItem("nn-state",JSON.stringify(state))}
async function load(){try{let s=JSON.parse(localStorage.getItem("nn-state")||"null");if(s)state={...state,...s,prefs:{...state.prefs,...s.prefs},defaults:{...state.defaults,...s.defaults},globals:{...state.globals,...s.globals}}}catch(e){}}
function uid(){return Math.random().toString(36).slice(2,10)}
function toast(t){$("toast").textContent=t;$("toast").classList.remove("hidden");setTimeout(()=>$("toast").classList.add("hidden"),2400)}
function show(section){["home","settings","run"].forEach(x=>$(x).classList.toggle("hidden",x!==section))}
function fmt(s){s=Math.max(0,Math.ceil(s));return String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0")}
function audioUrl(blob){return blob?URL.createObjectURL(blob):null}
function makeEvent(label,key,gap=0){return {id:uid(),label,key,gap}}
function newRole(name){return {id:uid(),name,events:[makeEvent(name+", open your eyes — introduction and instructions","",state.defaults.action),makeEvent(name+", close your eyes","",state.defaults.transition)]}}
function allAudioKeys(){let a=[];Object.values(state.globals).forEach(x=>{if(x)a.push(x)});state.roles.forEach(r=>r.events.forEach(e=>{if(e.key)a.push(e.key)}));state.effects.forEach(e=>a.push(e.key));if(state.music)a.push(state.music);return a}
async function upload(key,file){await putAsset(key,file);return key}
function roleChecks(){let wrap=$("roleChecks");wrap.innerHTML="";state.roles.forEach(r=>{let d=document.createElement("label");d.className="role";let c=document.createElement("input");c.type="checkbox";c.checked=state.prefs.selected.includes(r.id);c.onchange=()=>{state.prefs.selected=c.checked?[...state.prefs.selected,r.id]:state.prefs.selected.filter(x=>x!==r.id);save();updateCount()};let s=document.createElement("span");s.textContent=r.name;d.append(c,s);wrap.append(d)});updateCount()}
function updateCount(){$("selectedCount").textContent=state.prefs.selected.length+" roles selected"}
function renderRoleEditor(){let w=$("roleEditor");w.innerHTML="";state.roles.forEach((r,ri)=>{let c=document.createElement("div");c.className="card";c.innerHTML=`<div class="row between"><div><div class="eyebrow">Night order ${ri+1}</div><h2>${esc(r.name)}</h2></div><div class="row"><button data-up="${r.id}">↑</button><button data-down="${r.id}">↓</button><button class="danger" data-del="${r.id}">Remove</button></div></div><div class="small">Add as many voiceover events as this role needs. Each event has its own audio file and following gap.</div><div class="events"></div><button class="ghost" data-add-event="${r.id}" style="margin-top:10px">＋ Add voiceover event</button>`;let list=c.querySelector(".events");r.events.forEach((e,i)=>{let row=document.createElement("div");row.className="event";row.innerHTML=`<div><strong>${esc(e.label)}</strong><small>${e.key?"Audio uploaded":"No audio · test placeholder"} · gap after: ${e.gap}s</small></div><div class="row"><button data-edit-event="${e.id}">Edit</button><button class="danger" data-remove-event="${e.id}">×</button></div>`;list.append(row)});w.append(c)});w.querySelectorAll("[data-up]").forEach(b=>b.onclick=()=>moveRole(b.dataset.up,-1));w.querySelectorAll("[data-down]").forEach(b=>b.onclick=()=>moveRole(b.dataset.down,1));w.querySelectorAll("[data-del]").forEach(b=>b.onclick=()=>removeRole(b.dataset.del));w.querySelectorAll("[data-add-event]").forEach(b=>b.onclick=()=>addEvent(b.dataset.addEvent));w.querySelectorAll("[data-edit-event]").forEach(b=>b.onclick=()=>editEvent(b.dataset.editEvent));w.querySelectorAll("[data-remove-event]").forEach(b=>b.onclick=()=>removeEvent(b.dataset.removeEvent))}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function moveRole(id,delta){let i=state.roles.findIndex(r=>r.id===id),j=i+delta;if(j<0||j>=state.roles.length)return;[state.roles[i],state.roles[j]]=[state.roles[j],state.roles[i]];save();renderRoleEditor();roleChecks()}
function removeRole(id){let r=state.roles.find(x=>x.id===id);if(!r||!confirm("Remove "+r.name+"?"))return;state.roles=state.roles.filter(x=>x.id!==id);state.prefs.selected=state.prefs.selected.filter(x=>x!==id);save();renderRoleEditor();roleChecks()}
function addEvent(id){let r=state.roles.find(x=>x.id===id);let label=prompt("What should this recording say?");if(!label)return;r.events.push(makeEvent(label,"",state.defaults.action));save();renderRoleEditor()}
async function editEvent(id){let r=state.roles.find(x=>x.events.some(e=>e.id===id)),e=r?.events.find(x=>x.id===id);if(!e)return;let label=prompt("Recording label / spoken line:",e.label);if(label===null)return;let gap=prompt("Silence after this recording, in seconds:",e.gap);if(gap===null)return;let fileInput=document.createElement("input");fileInput.type="file";fileInput.accept=".mp3,.m4a,.wav,.aac,.flac,.ogg,audio/mpeg,audio/mp4,audio/wav,audio/aac,audio/ogg";fileInput.onchange=async()=>{if(fileInput.files[0]){e.key="event-"+e.id;await upload(e.key,fileInput.files[0]);}e.label=label;e.gap=Math.max(0,Number(gap)||0);save();renderRoleEditor();toast("Voiceover updated")};fileInput.click()}
function removeEvent(id){state.roles.forEach(r=>r.events=r.events.filter(e=>e.id!==id));save();renderRoleEditor()}
function renderGlobals(){let labels={close:"Everyone close your eyes",open:"Everyone open your eyes",warning:"1 minute remaining",timeout:"Time's up / voting countdown"};let w=$("globalEditor");w.innerHTML="";Object.entries(labels).forEach(([key,label])=>{let d=document.createElement("div");d.className="event";d.innerHTML=`<div><strong>${label}</strong><small id="global-${key}">${state.globals[key]?"Audio uploaded":"No audio · test placeholder"}</small></div><button data-global="${key}">Upload / replace</button>`;w.append(d)});w.querySelectorAll("[data-global]").forEach(b=>b.onclick=()=>{let key=b.dataset.global,i=document.createElement("input");i.type="file";i.accept=".mp3,.m4a,.wav,.aac,.flac,.ogg,audio/mpeg,audio/mp4,audio/wav,audio/aac,audio/ogg";i.onchange=async()=>{if(i.files[0]){let k="global-"+key;await upload(k,i.files[0]);state.globals[key]=k;save();renderGlobals()}};i.click()})}
function renderEffects(){let w=$("effectList");w.innerHTML=state.effects.length?"<hr><h3>Uploaded effects</h3>":"";state.effects.forEach(e=>{let d=document.createElement("div");d.className="event";d.innerHTML=`<div><strong>${esc(e.name)}</strong><small>Randomly selected in silent gaps</small></div><button class="danger">Remove</button>`;d.querySelector("button").onclick=async()=>{await delAsset(e.key);state.effects=state.effects.filter(x=>x.id!==e.id);save();renderEffects()};w.append(d)})}
function syncSettings(){ $("defaultActionGap").value=state.defaults.action;$("defaultTransitionGap").value=state.defaults.transition;$("effectsEnabled").checked=state.prefs.effects;$("effectFrequency").value=state.prefs.frequency;$("effectVariation").value=state.prefs.variation;$("musicVolume").value=state.prefs.musicVolume;$("voiceVolume").value=state.prefs.voiceVolume;$("effectVolume").value=state.prefs.effectVolume;$("musicStatus").textContent=state.music?"Music uploaded — loops during playback.":"No music uploaded."; }
let audio={music:null,voice:null,effect:null,active:false,paused:false,phase:"",timerStart:0,remaining:0,raf:null,sequence:[],index:0,effectTimer:null,urls:[]};
async function blobFor(key){return key?getAsset(key):null}
async function playBlob(blob,kind){if(!blob)return;return new Promise(resolve=>{let a=new Audio(URL.createObjectURL(blob));audio.urls.push(a.src);a.volume=(kind==="voice"?state.prefs.voiceVolume:state.prefs.effectVolume)/100;if(kind==="voice")audio.voice=a;else audio.effect=a;a.onended=resolve;a.onerror=resolve;a.play().catch(resolve)})}
async function startMusic(){if(state.prefs.music==="off"||!state.music)return;let b=await blobFor(state.music);if(!b)return;stopMusic();audio.music=new Audio(URL.createObjectURL(b));audio.music.loop=true;audio.music.volume=state.prefs.musicVolume/100;audio.music.play().catch(()=>{})}
function stopMusic(){if(audio.music){audio.music.pause();audio.music=null}}
function pauseAudio(){[audio.voice,audio.effect,audio.music].forEach(a=>{if(a&&!a.paused)a.pause()})}
function resumeAudio(){[audio.voice,audio.effect,audio.music].forEach(a=>{if(a&&a.paused)a.play().catch(()=>{})})}
function cancelEffectTimer(){if(audio.effectTimer)clearTimeout(audio.effectTimer);audio.effectTimer=null}
async function runGap(seconds){
  let remaining=Math.max(0,Number(seconds)||0);
  if(!remaining)return;
  $("runStatus").textContent="Quiet action time";
  while(remaining>0&&audio.active){
    if(audio.paused){await wait(120);continue}
    let interval=Number(state.prefs.frequency)||18,variation=Number(state.prefs.variation)||0;
    let delay=Math.max(2,interval+(Math.random()*2-1)*variation);
    let chunk=Math.min(remaining,delay);
    await wait(chunk*1000);
    if(!audio.active)return;
    remaining-=chunk;
    if(remaining>0&&state.prefs.effects&&state.effects.length){
      let e=state.effects[Math.floor(Math.random()*state.effects.length)],b=await blobFor(e.key);
      if(b&&audio.active){
        let previous=audio.paused;
        let duration=await getDuration(b);
        if(duration>0){
          $("runStatus").textContent="A sound in the darkness…";
          await playBlob(b,"effect");
          // The effect is deliberately additional time, not part of the action gap.
          remaining+=duration;
        }
      }
    }
  }
}
async function playEvent(ev){
  $("runStatus").textContent=ev.label;
  let b=await blobFor(ev.key);
  if(b)await playBlob(b,"voice");else await wait(900);
  if(!audio.active)return;
  await runGap(ev.gap);
}
function wait(ms){return new Promise(resolve=>{let remaining=ms,last=Date.now();function tick(){if(!audio.active){resolve();return}let now=Date.now();if(!audio.paused)remaining-=now-last;last=now;if(remaining<=0){resolve();return}setTimeout(tick,Math.min(100,Math.max(10,remaining)))}tick()})}
async function runNight(){audio.active=true;audio.paused=false;audio.phase="night";audio.sequence=[];let close={label:"Everyone close your eyes",key:state.globals.close,gap:state.defaults.transition};audio.sequence.push(close);state.roles.filter(r=>state.prefs.selected.includes(r.id)).forEach(r=>r.events.forEach(e=>audio.sequence.push(e)));audio.sequence.push({label:"Everyone open your eyes",key:state.globals.open,gap:0});show("run");$("phaseEyebrow").textContent="Night sequence";$("phaseTitle").textContent="Eyes closed";$("countdown").textContent="—";$("pauseBtn").classList.remove("hidden");$("resumeBtn").classList.add("hidden");await startMusic();for(let i=0;i<audio.sequence.length;i++){if(!audio.active)return;audio.index=i;await playEvent(audio.sequence[i]);}if(!audio.active)return;audio.phase="vote";audio.remaining=state.prefs.minutes*60;$("phaseEyebrow").textContent="Discussion";$("phaseTitle").textContent="Everyone is awake";$("runStatus").textContent="Discuss, then vote";startCountdown();}
let countdownTick=null;
function startCountdown(){let end=Date.now()+audio.remaining*1000;audio.timerStart=Date.now();let warned=false;function tick(){if(!audio.active||audio.paused)return;audio.remaining=Math.max(0,(end-Date.now())/1000);updateRun();if(!warned&&audio.remaining<=60.05&&audio.remaining>0){warned=true;playBlobForGlobal("warning")}if(audio.remaining<=0){clearInterval(countdownTick);finishTimer();return}}tick();countdownTick=setInterval(tick,100)}
function updateRun(){$("countdown").textContent=fmt(audio.remaining);let total=state.prefs.minutes*60;$("progressBar").style.width=(100*(1-audio.remaining/total))+"%"}
async function playBlobForGlobal(k){let b=await blobFor(state.globals[k]);if(b&&audio.active)await playBlob(b,"voice")}
async function finishTimer(){if(!audio.active)return;$("runStatus").textContent="Time's up";await playBlobForGlobal("timeout");if(!audio.active)return;resetToHome()}
function resetToHome(){audio.active=false;audio.paused=false;clearInterval(countdownTick);cancelEffectTimer();if(audio.voice)audio.voice.pause();if(audio.effect)audio.effect.pause();stopMusic();show("home");$("cancelModal").classList.add("hidden");$("runStatus").textContent="";roleChecks();$("timerMinutes").value=state.prefs.minutes;save()}
function pauseRun(){if(!audio.active||audio.paused)return;audio.paused=true;pauseAudio();if(audio.phase==="vote"){audio.remaining=Math.max(0,audio.remaining);clearInterval(countdownTick)}$("pauseBtn").classList.add("hidden");$("resumeBtn").classList.remove("hidden");$("runStatus").textContent="Paused"}
function resumeRun(){if(!audio.active||!audio.paused)return;audio.paused=false;resumeAudio();$("pauseBtn").classList.remove("hidden");$("resumeBtn").classList.add("hidden");if(audio.phase==="vote")startCountdown();else $("runStatus").textContent="Resuming…"}
function openSettings(tab="roles"){show("settings");document.querySelectorAll(".tabs button").forEach(b=>b.classList.toggle("active",b.dataset.tab===tab));["roles","global","effects","music"].forEach(x=>$("tab-"+x).classList.toggle("hidden",x!==tab));renderRoleEditor();renderGlobals();renderEffects();syncSettings()}
document.querySelectorAll(".tabs button").forEach(b=>b.onclick=()=>openSettings(b.dataset.tab));
$("settingsShortcut").onclick=()=>openSettings();$("manageRoles").onclick=()=>openSettings("roles");$("backHome").onclick=()=>{show("home");roleChecks()};
$("addRole").onclick=()=>{let n=$("newRoleName").value.trim();if(!n)return;state.roles.push(newRole(n));$("newRoleName").value="";save();renderRoleEditor();roleChecks()};
$("saveDefaults").onclick=()=>{state.defaults.action=Math.max(0,Number($("defaultActionGap").value)||0);state.defaults.transition=Math.max(0,Number($("defaultTransitionGap").value)||0);save();toast("Timing defaults saved")};
$("effectFiles").onchange=async e=>{for(let f of e.target.files){let key="effect-"+uid();await upload(key,f);state.effects.push({id:uid(),key,name:f.name})}save();renderEffects();e.target.value=""};
$("musicFile").onchange=async e=>{let f=e.target.files[0];if(!f)return;let key="music-main";await upload(key,f);state.music=key;save();syncSettings();e.target.value=""};
["musicVolume","voiceVolume","effectVolume"].forEach(id=>$(id).oninput=()=>{let k=id==="musicVolume"?"musicVolume":id==="voiceVolume"?"voiceVolume":"effectVolume";state.prefs[k]=Number($(id).value);if(k==="musicVolume"&&audio.music)audio.music.volume=state.prefs.musicVolume/100;save()});
$("effectsEnabled").onchange=()=>{state.prefs.effects=$("effectsEnabled").checked;save()};$("effectFrequency").onchange=()=>{state.prefs.frequency=Math.max(3,Number($("effectFrequency").value)||18);save()};$("effectVariation").onchange=()=>{state.prefs.variation=Math.max(0,Number($("effectVariation").value)||0);save()};
$("timerMinutes").onchange=()=>{state.prefs.minutes=Number($("timerMinutes").value);save()};$("musicToggle").onchange=()=>{state.prefs.music=$("musicToggle").value;save()};
$("startBtn").onclick=()=>{state.prefs.minutes=Number($("timerMinutes").value);state.prefs.music=$("musicToggle").value;save();if(!state.prefs.selected.length&&!confirm("No roles selected. Start with just the opening and ending announcements?"))return;runNight()};
$("pauseBtn").onclick=pauseRun;$("resumeBtn").onclick=resumeRun;$("cancelBtn").onclick=()=>{$("cancelModal").classList.remove("hidden");pauseRun()};$("noCancel").onclick=()=>{$("cancelModal").classList.add("hidden");resumeRun()};$("yesCancel").onclick=()=>resetToHome();
(async()=>{db=await openDB();await load();if(!state.roles.length){state.roles=[newRole("Werewolves"),newRole("Seer"),newRole("Robber"),newRole("Troublemaker"),newRole("Minion")];state.prefs.selected=[state.roles[0].id,state.roles[1].id,state.roles[2].id];await save()}roleChecks();$("timerMinutes").value=state.prefs.minutes;$("musicToggle").value=state.prefs.music; if("serviceWorker"in navigator)navigator.serviceWorker.register("./sw.js").catch(()=>{});})();
