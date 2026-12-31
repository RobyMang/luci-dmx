import { Universe, WebSerialOutput, WebUsbFtdiOutput } from './dmx.js?v=3112-1025';
import { ROLES, HEAD_14CH, PROFILE_REV, PAR_REV, DEFAULT_PATCH, DEFAULT_PROFILES, TYPES, typeOf, movesOf, mirrorOf, placeOf } from './fixtures.js?v=3112-1025';
import { everyTick } from './clock.js?v=3112-1025';
import { Engine, renderUniverse, MOVE_FX, COLOR_FX, hexToRgb, rgbToHex } from './engine.js?v=3112-1025';
import { Stage, defaultLayout } from './viz.js?v=3112-1025';
import { BeatDetector } from './beat.js?v=3112-1025';
import { buildPresets, randomScene, PRESETS_REV, GROUPS } from './presets.js?v=3112-1025';
import { SHOWS, ShowPlayer } from './shows.js?v=3112-1025';
import { MOMENTS, TOMBOLA_ON, TOMBOLA, TOMBOLA_KEYS, momentOf, tombolaMoment, QuizLink } from './quiz.js?v=3112-1025';

// versione dell'app: si vede in alto accanto a "LUCI DMX" (cambiala a ogni aggiornamento)
export const APP_VERSION = 'v31.12 · 10:25';

// ---------- memoria locale ----------
const KEY = 'luci-dmx-v1';
const store = {
  load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } },
  save(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch {} },
};
const clone = (o) => JSON.parse(JSON.stringify(o));
const saved = store.load();
// --- migrazione da versioni precedenti ---
// v1: un solo profilo (teste); profili teste non ancora corretti a mano -> schema nuovo
if (saved.profile && !saved.profiles) {
  saved.profiles = (saved.profile.rev ?? 0) >= PROFILE_REV ? { head: saved.profile } : {};
  delete saved.profile;
}
if (saved.profiles?.head && (saved.profiles.head.rev ?? 0) < PROFILE_REV) delete saved.profiles.head;
if (saved.profiles?.par && (saved.profiles.par.rev ?? 0) < PAR_REV) delete saved.profiles.par;
delete saved.profiles?.bar;
// v1: patch con sole teste -> aggiungi i PAR
if (saved.patch && !saved.patch.some((p) => p.type === 'par')) {
  saved.patch = [...saved.patch.map((p) => ({ type: 'head', ...p })), ...clone(DEFAULT_PATCH.filter((p) => p.type === 'par'))];
}
// v6: schema definitivo (struttura della stampa) -> fari nelle nuove posizioni
if (saved.patch && (saved.layoutRev ?? 0) < 3) saved.patch.forEach((p) => { delete p.x; delete p.y; });
// le barre LED non ci sono più: via dai fari salvati. Erano le ultime della lista, teste e PAR tengono i loro numeri.
if (saved.patch) saved.patch = saved.patch.filter((p) => p.type !== 'bar');
delete saved.sera; delete saved.barsOff; delete saved.barsStash; // scaletta e barre delle versioni precedenti

const cfg = {
  patch: saved.patch || clone(DEFAULT_PATCH),
  profiles: { ...clone(DEFAULT_PROFILES), ...(saved.profiles || {}) },
  scenes: saved.scenes || [],
  fade: saved.fade ?? 1,
  seqBeats: saved.seqBeats ?? 8,
  bpm: saved.bpm ?? 120,
  output: saved.output || 'sim', // ultima uscita scelta: si ricollega da sola all'avvio
  seqGroup: saved.seqGroup || 'all',
  presetsRev: saved.presetsRev || 0,
  locked: !!saved.locked,
  seqRandom: saved.seqRandom ?? true,
  theme: saved.theme || 'consolle',
  themeRev: saved.themeRev || 0,
  game: saved.game || 'cervellone', // pagina Tombola / Quiz: tombola | cervellone | ballo
  genre: saved.genre || 'disco', // pagina Pista: genere scelto
  speed: saved.speed ?? 1, // velocità degli effetti rispetto al tempo: 0.5 | 1 | 2
  safe: { on: false, pan: 0.35, tilt: 0.3, ...(saved.safe || {}) }, // zona sicura delle teste
  lrFlip: !!saved.lrFlip, // tombola in piedi: destra e sinistra invertite
  side: 'all', // pagina Pista: quali fari accesi (all | left | right | swap). Non si salva: all'avvio sempre tutti
  bright: saved.bright ?? 1,
  favInit: !!saved.favInit,
  layoutRev: 3,
  favRev: saved.favRev || 0,
  serata: saved.serata || ['Luce di servizio', 'Quiz · attesa', 'Quiz · domanda', 'Quiz · classifica',
    'Quiz · vincitore', 'Disco party', 'Lento romantico', 'Fine serata'], // pagina Serata: scene dei tasti grandi
  energy: saved.energy ?? true, // AUTO: scene più calme o più forti secondo la musica
  groupDim: { head: 1, par: 1, ...(saved.groupDim || {}) }, // cursori per tipo di faro
  positions: saved.positions || null, // posizioni salvate delle teste: { name, link, p:[[pan,tilt]…] }
  quiz: { on: false, url: '', level: 1, fade: 1, buzzFlash: true, answerFlash: true, tick: true, numFlash: true, map: {}, ...(saved.quiz || {}) },
};

// scene pronte: aggiunte una volta (quelle già presenti con lo stesso nome non si toccano)
for (const s of cfg.scenes) s.group ||= 'mie';
// v11: la serata di Natale / set Hollywood è finita: via le sue scene pronte (quelle fatte a mano restano in "Le mie scene")
if (cfg.presetsRev < 11) {
  cfg.scenes = cfg.scenes.filter((s) => !(s.preset && (s.group === 'natale' || s.group === 'hollywood')));
  for (const s of cfg.scenes) if (s.group === 'natale' || s.group === 'hollywood') s.group = 'mie';
}
// colori nuovi dell'app: tutti passano al tema "Consolle" una volta (poi si sceglie in Impostazioni)
if (cfg.themeRev < 1) { cfg.theme = 'consolle'; cfg.themeRev = 1; }
if (cfg.presetsRev < PRESETS_REV) {
  const names = new Set(cfg.scenes.map((s) => s.name));
  const all = buildPresets(cfg.patch);
  // v9: scene della cena più forti (luci della sala accese): aggiornate anche se già presenti
  if (cfg.presetsRev < 9) {
    const NEW = ['Discorso', 'Cena · antipasti', 'Cena · primi', 'Dolce'];
    for (const s of cfg.scenes) {
      const p = NEW.includes(s.name) && s.preset && all.find((x) => x.name === s.name);
      if (p) s.snap = p.snap;
    }
  }
  const fresh = all.filter((p) => !names.has(p.name));
  cfg.scenes = [...fresh, ...cfg.scenes];
  cfg.presetsRev = PRESETS_REV;
  store.save({ ...saved, ...cfg });
}

// preferite di partenza (solo la prima volta; poi decidi tu con ★)
if (!cfg.favInit) {
  const DEF = ['Ballyhoo', 'Pista illuminata', 'Disco party', 'Salsa', 'Lento romantico', 'Bianco caldo', 'Luce di servizio', 'Fine serata'];
  for (const s of cfg.scenes) if (DEF.includes(s.name)) s.fav = true;
  cfg.favInit = true;
}

if (cfg.favRev < 1) cfg.favRev = 1;
// scene della tombola tra le preferite (una volta sola; dalla 4 anche dove erano state saltate)
if (TOMBOLA_ON && (cfg.favRev < 2 || (cfg.favRev < 4 && !cfg.scenes.some((s) => s.group === 'tombola' && s.fav)))) {
  for (const s of cfg.scenes) if (s.group === 'tombola') s.fav = true;
}
// scene nuove da ballo tra le preferite (una volta sola)
if (cfg.favRev < 3) {
  const NEW = ['Ballyhoo', 'Fulmini', 'Pista illuminata', 'Cambio di lato', 'Occhio di bue'];
  for (const s of cfg.scenes) if (NEW.includes(s.name)) s.fav = true;
}
// prossimo evento: Il Cervellone. Una volta sola: scene quiz tra le preferite e in Serata, luci che seguono il gioco
if (cfg.favRev < 5) {
  for (const s of cfg.scenes) if (s.group === 'quiz') s.fav = true;
  const TO = { 'Tombola · cartelle': 'Quiz · attesa', 'Tombola · si gioca': 'Quiz · domanda', 'Tombola · pausa': 'Quiz · classifica', 'Tombola · premiazione': 'Quiz · vincitore' };
  cfg.serata = cfg.serata.map((n) => TO[n] || (n.startsWith('Tombola · ') ? 'Quiz · manche' : n));
  cfg.game = 'cervellone';
  cfg.quiz.on = true;
}
cfg.favRev = Math.max(cfg.favRev, 5);
// scene nascoste ovunque (ma non cancellate) finché la tombola è spenta
const shown = (s) => TOMBOLA_ON || s.group !== 'tombola';
const sceneNames = () => cfg.scenes.filter(shown).map((s) => s.name);

defaultLayout(cfg.patch); // posizione dei fari nel disegno (spostabile col dito)
const N = cfg.patch.length;
const isHead = (i) => movesOf(cfg.patch[i]);
const profileOf = (i) => cfg.profiles[cfg.patch[i].type] || cfg.profiles.head;
const engine = new Engine(N, cfg.patch.map((p, i) => isHead(i)), mirrorOf(cfg.patch));
engine.bpm = cfg.bpm;
engine.speed = cfg.speed;
engine.safe = cfg.safe;
if (saved.live) engine.apply(saved.live, 0);

// posizioni di partenza: copiate dalle scene (si rifanno sul posto con "Salva")
const headIdx = cfg.patch.map((p, i) => i).filter(isHead);
if (!cfg.positions) {
  const from = (scene, fb) => {
    const s = cfg.scenes.find((x) => x.name === scene);
    return headIdx.map((i) => (s ? [s.snap.fx[i].pan, s.snap.fx[i].tilt] : fb));
  };
  cfg.positions = [
    { name: 'Discorso', link: 'Discorso', p: from('Discorso', [0.5, 0.62]) },
    { name: 'Torta', link: 'Taglio torta', p: from('Taglio torta', [0.5, 0.72]) },
    { name: 'Pista', link: '', p: headIdx.map(() => [0.5, 0.5]) },
    { name: 'Stampa', link: '', p: headIdx.map(() => [0.5, 0.3]) },
  ];
}
// "Pista" = centro tarato (pan/tilt 0.5); la prima versione la metteva più avanti
for (const pos of cfg.positions) if (pos.name === 'Pista' && pos.p.every(([a, b]) => a === 0.5 && b === 0.7)) pos.p = pos.p.map(() => [0.5, 0.5]);
// valori delle teste per una posizione salvata (gli altri fari restano come sono)
const posFx = (pos) => cfg.patch.map((_, i) => {
  const k = headIdx.indexOf(i);
  return k >= 0 && pos.p[k] ? { pan: pos.p[k][0], tilt: pos.p[k][1] } : {};
});

const universe = new Universe();
const overrides = new Map(); // canale assoluto -> valore (pagina Test)
let output = null; // null = solo simulatore
let selected = new Set([...Array(N).keys()]);
let activeScene = -1;
let lastScene = -1; // ultima scena richiamata/salvata (resta anche se poi ritocchi le luci)
const seq = { on: false, last: -1, idx: -1 };

let prova = null; // prova fari in corso: { i, t, c }

let saveTimer = null;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => store.save({ ...cfg, bpm: engine.bpm, live: engine.snapshot() }), 300);
}

// ---------- helper DOM ----------
const $ = (s) => document.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c);
  return el;
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 2600);
}
function setFill(input) {
  const p = ((input.value - input.min) / (input.max - input.min)) * 100;
  input.style.setProperty('--p', p + '%');
}
function fader({ label, min = 0, max = 100, step = 1, value, fmt = (v) => v, oninput }) {
  const val = h('b', {}, fmt(value));
  const inp = h('input', { type: 'range', min, max, step, value });
  setFill(inp);
  inp.addEventListener('input', () => {
    setFill(inp);
    val.textContent = fmt(+inp.value);
    oninput(+inp.value);
  });
  const wrap = h('div', { class: 'fader' }, h('div', { class: 'lbl' }, h('span', {}, label), val), inp);
  wrap.set = (v) => { inp.value = v; setFill(inp); val.textContent = fmt(v); };
  return wrap;
}
function seg(options, current, onpick) {
  const el = h('div', { class: 'seg' });
  const draw = (cur) => {
    el.replaceChildren(...options.map(([v, l]) =>
      h('button', { class: v === cur ? 'on' : '', onclick: () => { onpick(v); draw(v); } }, l)));
  };
  draw(current);
  return el;
}
const pct = (v) => Math.round(v) + '%';
const sel = () => [...selected];
function forSel(fn) {
  engine.trans = null;
  for (const i of sel()) fn(engine.fx[i], i);
  activeScene = -1;
  persist();
}

// il disegno dei fari è uno solo: si sposta nella pagina aperta (Live, Pista, Scene)
function moveStage(tab) {
  const host = document.querySelector(`#tab-${tab} .stage-host`);
  if (tab !== 'live' && stage.editing) setLayoutEdit(false);
  if (host) host.append($('.stage'));
}
// ---------- tabs ----------
document.querySelectorAll('.tabs button').forEach((b) =>
  b.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x === b));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.id === 'tab-' + b.dataset.tab));
    moveStage(b.dataset.tab);
    if (b.dataset.tab === 'test') drawTest();
    if (b.dataset.tab === 'scene') drawScenes();
    if (b.dataset.tab !== 'test') stopProva();
    if (b.dataset.tab === 'quiz') { drawQuizMap(); drawQuizStatus(); drawGame(); }
    if (b.dataset.tab === 'pista') drawPista();
    if (b.dataset.tab === 'serata') drawSerata();
  }));

// ---------- tasti "tieni premuto" (più dita insieme: vince l'ultimo premuto) ----------
const bumpsDown = [];
let bump = null; // null | 'flash' | 'strobe' | 'black'
document.querySelectorAll('#bumps button').forEach((b) => {
  const kind = b.dataset.bump;
  const release = (e) => {
    const k = bumpsDown.indexOf(e.pointerId + ':' + kind);
    if (k < 0) return;
    bumpsDown.splice(k, 1);
    b.classList.toggle('on', bumpsDown.some((x) => x.endsWith(':' + kind)));
    bump = bumpsDown.length ? bumpsDown[bumpsDown.length - 1].split(':')[1] : null;
  };
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { b.setPointerCapture(e.pointerId); } catch {}
    bumpsDown.push(e.pointerId + ':' + kind);
    bump = kind;
    b.classList.add('on');
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => b.addEventListener(ev, release));
  b.addEventListener('contextmenu', (e) => e.preventDefault());
});
let showBump = null; // tasto acceso da uno spettacolo
// strobo tenuto premuto: si ferma da solo dopo STROBE_MAX secondi (troppo strobo dà fastidio e può far male)
const STROBE_MAX = 5;
let strobeSince = 0;
// DROP: 1 battito di buio, poi una battuta (4 battiti) di strobo bianco, poi torna la scena
let drop = null; // { at: battito di partenza }
function dropOut(out) {
  if (!drop) return out;
  const b = engine.phase - drop.at;
  if (b < 0) return out;
  if (b < 1) return out.map((o) => ({ ...o, dim: 0 }));
  if (b < 5) return out.map((o) => ({ ...o, dim: 1, strobe: 0.75, r: 1, g: 1, b: 1 }));
  endDrop();
  return out;
}
function endDrop() {
  drop = null;
  document.querySelectorAll('.dropBtn').forEach((x) => x.classList.remove('on'));
}
// STOP, giochi e spettacoli usano sempre tutti i fari: via DROP e "solo sinistra / destra"
function resetPista() {
  endDrop();
  if (cfg.side === 'all') return;
  cfg.side = 'all';
  drawPista();
}
function bumpOut(out) {
  out = dropOut(out);
  let bump = bumpsDown.length ? bumpsDown[bumpsDown.length - 1].split(':')[1] : showBump;
  if (bump === 'strobe' && bumpsDown.length) {
    const now = performance.now() / 1000;
    if (!strobeSince) strobeSince = now;
    if (now - strobeSince > STROBE_MAX) bump = null;
  } else strobeSince = 0;
  if (!bump) return out;
  if (bump === 'flash') return out.map((o) => ({ ...o, dim: 1, strobe: 0, r: 1, g: 1, b: 1 }));
  // strobo con i colori della scena in corso (se un faro è nero, lampeggia bianco)
  if (bump === 'strobe') return out.map((o) => (Math.max(o.r, o.g, o.b) < 0.05
    ? { ...o, dim: 1, strobe: 0.85, r: 1, g: 1, b: 1 }
    : { ...o, dim: 1, strobe: 0.85 }));
  return out.map((o) => ({ ...o, dim: 0 }));
}

// ---------- blocco festa: niente impostazioni, test o modifiche alle scene ----------
function setLocked(on) {
  cfg.locked = on;
  document.body.classList.toggle('locked', on);
  $('#lockBtn').textContent = on ? '🔒' : '🔓';
  $('#lockBtn').classList.toggle('on', on);
  if (on) {
    const cur = document.querySelector('.tabs button.on')?.dataset.tab;
    if (cur === 'test' || cur === 'setup') document.querySelector('.tabs button[data-tab=live]').click();
    if (editScenes) $('#editScenes').click();
    if (posEdit) { posEdit = false; drawPositions(); }
    if (serataEdit) { serataEdit = false; drawSerata(); }
    stopProva();
    if (stage.editing) setLayoutEdit(false);
  }
  persist();
}
{
  const lb = $('#lockBtn');
  let hold = null;
  lb.addEventListener('pointerdown', () => {
    if (!cfg.locked) return;
    lb.classList.add('holding');
    hold = setTimeout(() => { hold = null; lb.classList.remove('holding'); setLocked(false); toast('Sbloccato'); }, 2000);
  });
  const cancel = () => {
    lb.classList.remove('holding');
    if (hold) { clearTimeout(hold); hold = null; toast('Tieni premuto il lucchetto 2 secondi per sbloccare'); }
  };
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => lb.addEventListener(ev, cancel));
  lb.addEventListener('click', () => {
    if (cfg.locked) return;
    setLocked(true);
    toast('Bloccato: per sbloccare tieni premuto il lucchetto 2 secondi');
  });
  lb.addEventListener('contextmenu', (e) => e.preventDefault());
}

// ---------- header: BPM, tap, blackout ----------
function setBpm(v) {
  engine.bpm = Math.max(30, Math.min(240, Math.round(v)));
  $('#bpmVal').textContent = engine.bpm;
  persist();
}
setBpm(engine.bpm);
$('#bpmDown').onclick = () => setBpm(engine.bpm - 1);
$('#bpmUp').onclick = () => setBpm(engine.bpm + 1);
let taps = [];
$('#tap').addEventListener('pointerdown', () => {
  const now = performance.now();
  if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
  taps.push(now);
  taps = taps.slice(-6);
  if (taps.length >= 2) {
    const avg = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
    setBpm(60000 / avg);
    engine.phase = Math.round(engine.phase); // allinea il battito al tocco
  }
  $('#tap').classList.add('hit');
  setTimeout(() => $('#tap').classList.remove('hit'), 100);
});
// STOP: blocca tutto com'è in questo istante (colori e posizioni), toglie effetti, strobo e sequenza.
// Le luci restano accese: è il contrario del blackout.
$('#freeze').onclick = () => {
  const out = engine.out;
  const still = engine.fx.map((f, i) => {
    const o = out[i] || f;
    return { ...f, pan: o.pan, tilt: o.tilt, r: o.r, g: o.g, b: o.b, strobe: 0, dim: f.dim > 0.05 ? f.dim : 1 };
  });
  engine.blackout = false;
  resetPista();
  engine.apply({ fx: still, move: { type: 'none' }, color: { type: 'none' } }, 0.4); // morbido, senza scatto
  $('#blackout').classList.remove('on');
  autoWait = false;
  if (seq.on) setSeq(false);
  stopShow();
  activeScene = -1;
  syncLive();
  markScene();
  persist();
  $('#freeze').classList.add('hit');
  setTimeout(() => $('#freeze').classList.remove('hit'), 250);
  toast('Fermato: luci accese e ferme');
};
// tempo automatico dal microfono
const beat = new BeatDetector();
let phaseErr = 0; // battiti da recuperare per cadere sul colpo della musica
const MIC_LATE = 0.06; // secondi di ritardo tra suono e calcolo
beat.onTempo = (bpm, ago) => {
  // piccoli scarti: avvicinamento morbido; grandi (cambio canzone): salto. Niente persist: arriva 2 volte al secondo
  engine.bpm = Math.abs(bpm - engine.bpm) > 6 ? bpm : engine.bpm * 0.7 + bpm * 0.3;
  $('#bpmVal').textContent = Math.round(engine.bpm);
  const e = ago + (MIC_LATE * engine.bpm) / 60 - engine.phase;
  phaseErr = e - Math.round(e);
};
// AUTO = tempo + scene: appena trova il ritmo fa partire da solo il Pilota automatico
let autoWait = false; // AUTO acceso, in attesa del ritmo
let autoSeq = false; // pilota partito da AUTO
beat.onState = () => {
  micUi();
  if (!beat.locked || !autoWait) return;
  autoWait = false;
  if (seq.on || player.show) return;
  if (cfg.seqGroup === 'all') { cfg.seqGroup = 'disco'; drawSeqGroup(); } // "tutte" pescherebbe anche discorso, cena, lenti…
  setSeq(true, true);
  if (autoSeq) toast('Ritmo trovato: le scene cambiano da sole');
};
// un tocco su una scena la tiene fissa: AUTO continua a dare solo il tempo
function holdScene() {
  autoWait = false;
  if (autoSeq && seq.on) { setSeq(false); toast('Scena fissa. Per farle cambiare da sole: ▶ Avvia nel Pilota automatico'); }
}
// recupera il ritardo poco alla volta (mai all'indietro: gli effetti farebbero uno scatto)
function followBeat(dt) {
  if (!beat.on) { phaseErr = 0; return; }
  const max = (0.15 * dt * engine.bpm) / 60;
  const d = Math.max(-max, Math.min(max, phaseErr));
  engine.phase += d;
  phaseErr -= d;
}
let micBeat = 0;
function drawMicBeat() { // il tasto pulsa sul battito trovato
  const hit = beat.on && beat.locked && ((engine.phase % 1) + 1) % 1 < 0.2;
  if (hit !== micBeat) { micBeat = hit; $('#mic').classList.toggle('hit', hit); }
}
function micUi() {
  drawEnergy();
  $('#mic').classList.toggle('on', beat.on);
  $('#mic').classList.toggle('wait', beat.on && !beat.locked);
  $('#mic').textContent = !beat.on ? '🎤 AUTO' : beat.locked ? '🎤 A TEMPO' : '🎤 ASCOLTO…';
  $('#seqMic').classList.toggle('on', beat.on);
  $('#seqMic').textContent = !beat.on ? '🎤 Segui la musica' : beat.locked ? '🎤 A tempo di musica ✓' : '🎤 Ascolto… ritmo non trovato';
}
async function toggleMic(want = !beat.on) {
  if (!want) { if (beat.on) { beat.stop(); toast('Tempo manuale'); } micUi(); return; }
  if (beat.on) return;
  if (!BeatDetector.supported()) return toast('Microfono non disponibile in questo browser');
  try {
    await beat.start();
    toast('Ascolto la musica: serve qualche secondo per trovare il ritmo');
  } catch (e) {
    toast('Microfono non autorizzato: ' + (e.message || e));
  }
  micUi();
}
$('#mic').onclick = async () => {
  if (beat.on) { autoWait = false; if (autoSeq && seq.on) setSeq(false); toggleMic(false); return; }
  await toggleMic(true);
  autoWait = beat.on && !seq.on;
};
$('#seqMic').onclick = () => toggleMic();

$('#blackout').onclick = () => {
  engine.blackout = !engine.blackout;
  endDrop();
  $('#blackout').classList.toggle('on', engine.blackout);
};

// ---------- LIVE: selezione ----------
function drawSel() {
  const all = [...Array(N).keys()];
  const groups = [
    ['Tutti', all],
    ['Teste', all.filter(isHead)],
    ['PAR', all.filter((i) => typeOf(cfg.patch[i]) === 'par')],
    ...cfg.patch.map((p, i) => [p.name, [i]]),
  ].filter(([, ids]) => ids.length);
  const same = (a) => a.length === selected.size && a.every((i) => selected.has(i));
  $('#sel').replaceChildren(...groups.map(([label, ids]) =>
    h('button', {
      class: 'chip' + (same(ids) ? ' on' : ''),
      onclick: () => {
        // tocco su una singola testa già nel gruppo -> aggiungi/togli (multi-selezione)
        if (ids.length === 1 && selected.size < N && !same(ids)) {
          selected.has(ids[0]) ? selected.delete(ids[0]) : selected.add(ids[0]);
          if (!selected.size) selected = new Set(ids);
        } else selected = new Set(ids);
        drawSel();
        syncLive();
      },
    }, label)));
}

// ---------- LIVE: colori ----------
const COLORS = [
  ['Rosso', '#ff0000'], ['Arancio', '#ff4a00'], ['Ambra', '#ff9a00'], ['Giallo', '#ffe600'],
  ['Lime', '#7dff00'], ['Verde', '#00ff2a'], ['Acqua', '#00ffa0'], ['Ciano', '#00e5ff'],
  ['Azzurro', '#0077ff'], ['Blu', '#1500ff'], ['Viola', '#7a00ff'], ['Magenta', '#ff00e1'],
  ['Rosa', '#ff2a6d'], ['Bianco', '#ffffff'],
];
function pickColor(hex) {
  const [r, g, b] = hexToRgb(hex);
  forSel((f) => Object.assign(f, { r, g, b }));
  if (engine.color.type === 'rainbow' || engine.color.type === 'random') setColorFx('none');
  drawSwatches();
}
function drawSwatches() {
  const cur = engine.fx[sel()[0]];
  const curHex = cur ? rgbToHex(cur.r, cur.g, cur.b) : '';
  const custom = h('input', { type: 'color', value: curHex || '#ffffff' });
  custom.addEventListener('input', () => pickColor(custom.value));
  $('#swatches').replaceChildren(
    ...COLORS.map(([name, hex]) => h('button', {
      class: 'sw' + (hex === curHex ? ' on' : ''),
      style: `background:${hex};color:${hex}`,
      title: name,
      onclick: () => pickColor(hex),
    }, h('span', {}, name))),
    h('label', { class: 'sw custom', title: 'Colore personalizzato' }, custom),
  );
}

// ---------- LIVE: intensità ----------
const fDim = fader({ label: 'Dimmer fari selezionati', value: 100, fmt: pct, oninput: (v) => forSel((f) => (f.dim = v / 100)) });
const fStrobe = fader({ label: 'Strobo', value: 0, fmt: (v) => (v ? pct(v) : 'spento'), oninput: (v) => forSel((f) => (f.strobe = v / 100)) });
const fMaster = fader({ label: 'Master (tutte)', value: engine.master * 100, fmt: pct, oninput: (v) => { engine.master = v / 100; persist(); } });
const GROUP_NAMES = [['head', 'Teste mobili'], ['par', 'PAR']].filter(([t]) => cfg.patch.some((p) => typeOf(p) === t));
const groupFaders = GROUP_NAMES.map(([t, l]) => fader({ label: l, value: Math.round(cfg.groupDim[t] * 100), fmt: pct,
  oninput: (v) => { cfg.groupDim[t] = v / 100; persist(); } }));
$('#groupDim').replaceChildren(...groupFaders);
$('#levels').replaceChildren(fDim, fStrobe, fMaster);
// i cursori per tipo valgono sopra tutto: scene, spettacoli, flash
// LATO: solo i fari di sinistra, solo di destra, oppure un lato alla volta ogni battuta (i lampi dei tasti restano su tutti)
function sideOut(out) {
  if (cfg.side === 'all') return out;
  const left = cfg.side === 'left' || (cfg.side === 'swap' && Math.floor(engine.phase / 4) % 2 === 0);
  return out.map((o, i) => {
    const x = engine.xs ? engine.xs[i] : i / out.length;
    return (x <= 0.5) === left ? o : { ...o, dim: 0 };
  });
}
function groupOut(out) {
  return out.map((o, i) => { const k = cfg.groupDim[typeOf(cfg.patch[i])] ?? 1; return k === 1 ? o : { ...o, dim: o.dim * k }; });
}

// ---------- LIVE: XY pad ----------
const xy = $('#xy');
// solo le teste mobili hanno un punto nel pad
const pts = cfg.patch.map((p, i) => {
  if (!isHead(i)) return null;
  const d = h('div', { class: 'pt' }, String(i + 1));
  xy.append(d);
  return d;
});
const selHeads = () => sel().filter(isHead);
function forSelHeads(fn) {
  engine.trans = null;
  selHeads().forEach((i, k) => fn(engine.fx[i], k, selHeads().length));
  activeScene = -1;
  persist();
}
function xyFromEvent(e) {
  const r = xy.getBoundingClientRect();
  return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height))];
}
let xyDrag = null;
xy.addEventListener('pointerdown', (e) => {
  if (!selHeads().length) return toast('Seleziona almeno una testa mobile');
  xy.setPointerCapture(e.pointerId);
  const [x, y] = xyFromEvent(e);
  // trascinamento relativo: le teste mantengono la loro distanza reciproca
  xyDrag = { x, y, start: selHeads().map((i) => [i, engine.fx[i].pan, engine.fx[i].tilt]) };
  if (xyDrag.start.length === 1) forSelHeads((f) => { f.pan = x; f.tilt = y; });
});
xy.addEventListener('pointermove', (e) => {
  if (!xyDrag) return;
  const [x, y] = xyFromEvent(e);
  if (xyDrag.start.length === 1) forSelHeads((f) => { f.pan = x; f.tilt = y; });
  else {
    const dx = x - xyDrag.x, dy = y - xyDrag.y;
    engine.trans = null;
    for (const [i, p, t] of xyDrag.start) {
      engine.fx[i].pan = Math.max(0, Math.min(1, p + dx));
      engine.fx[i].tilt = Math.max(0, Math.min(1, t + dy));
    }
    persist();
  }
});
const endDrag = () => (xyDrag = null);
xy.addEventListener('pointerup', endDrag);
xy.addEventListener('pointercancel', endDrag);

const POS = [
  ['Centro', (f) => { f.pan = 0.5; f.tilt = 0.5; }],
  ['Ventaglio', (f, k, n) => { f.pan = 0.5 + (k / Math.max(1, n - 1) - 0.5) * 0.25; f.tilt = 0.62; }],
  ['Incrociate', (f, k, n) => { f.pan = 0.5 - (k / Math.max(1, n - 1) - 0.5) * 0.25; f.tilt = 0.62; }],
  ['Avanti', (f) => { f.pan = 0.5; f.tilt = 0.7; }],
  ['Indietro', (f) => { f.pan = 0.5; f.tilt = 0.3; }],
];
$('#posPresets').replaceChildren(...POS.map(([l, fn]) => h('button', { class: 'btn', onclick: () => forSelHeads(fn) }, l)));

// ---------- LIVE: posizioni salvate delle teste ----------
let posEdit = false;
function goPos(pos) {
  if (seq.on) setSeq(false);
  engine.apply({ fx: posFx(pos), move: { type: 'none' } }, cfg.fade);
  activeScene = -1;
  syncLive();
  persist();
}
function savePos(pos) {
  pos.p = headIdx.map((i) => [engine.fx[i].pan, engine.fx[i].tilt]);
  persist();
  toast(`Posizione "${pos.name}" salvata`);
}
function drawPositions() {
  $('#posEdit').textContent = posEdit ? '✓ Fatto' : '✎ Modifica';
  if (!posEdit) {
    $('#positions').replaceChildren(...cfg.positions.map((pos) => h('button', { class: 'btn big', onclick: () => goPos(pos) }, '◎ ' + pos.name)),
      h('button', { class: 'btn big', onclick: () => {
        const name = prompt('Nome della posizione (es. Torta, Discorso, DJ)');
        if (!name) return;
        const pos = { name, link: '', p: [] };
        cfg.positions.push(pos);
        savePos(pos);
        drawPositions();
      } }, '+ Salva come nuova'));
    return;
  }
  $('#positions').replaceChildren(...cfg.positions.map((pos, k) => {
    const name = h('input', { type: 'text', value: pos.name, 'aria-label': 'Nome della posizione' });
    name.addEventListener('change', () => { pos.name = name.value.trim() || pos.name; persist(); });
    const link = h('select', { 'aria-label': 'Usala con la scena' },
      h('option', { value: '', selected: !pos.link }, 'non legata a scene'),
      ...cfg.scenes.filter((s) => shown(s) || s.name === pos.link).map((s) => h('option', { value: s.name, selected: s.name === pos.link }, 'sempre con: ' + s.name)));
    link.addEventListener('change', () => { pos.link = link.value; persist(); });
    return h('div', { class: 'pos-row' }, name, link,
      h('button', { class: 'btn sm', onclick: () => { goPos(pos); } }, 'Vai'),
      h('button', { class: 'btn sm on', onclick: () => { if (confirm(`Salvare in "${pos.name}" le teste come sono adesso?`)) savePos(pos); } }, '💾 Salva qui'),
      h('button', { class: 'btn sm', 'aria-label': 'Togli', onclick: () => { if (confirm(`Togliere la posizione "${pos.name}"?`)) { cfg.positions.splice(k, 1); persist(); drawPositions(); } } }, '✕'));
  }));
}
$('#posEdit').onclick = () => { posEdit = !posEdit; drawPositions(); };

// ---------- LIVE: effetti ----------
const RATES = [[0.25, '÷4'], [0.5, '÷2'], [1, '×1'], [2, '×2'], [4, '×4']];
function setMoveFx(t) { engine.move.type = t; activeScene = -1; drawMoveFx(); persist(); }
function setColorFx(t) { engine.color.type = t; activeScene = -1; drawColorFx(); persist(); }
function drawMoveFx() {
  $('#moveFx').replaceChildren(...MOVE_FX.map(([v, l]) =>
    h('button', { class: 'fx' + (engine.move.type === v ? ' on' : ''), onclick: () => setMoveFx(v) }, l)));
}
function drawColorFx() {
  $('#colorFx').replaceChildren(...COLOR_FX.map(([v, l]) =>
    h('button', { class: 'fx' + (engine.color.type === v ? ' on' : ''), onclick: () => setColorFx(v) }, l)));
}
function toggle(label, get, set) {
  const i = h('input', { type: 'checkbox' });
  i.checked = get();
  i.addEventListener('change', () => { set(i.checked); persist(); });
  return h('label', { class: 'toggle' }, i, label);
}
function drawEffectCtl() {
  $('#moveCtl').replaceChildren(
    fader({ label: 'Ampiezza', value: Math.round(engine.move.size * 100), fmt: pct, oninput: (v) => { engine.move.size = v / 100; persist(); } }),
    h('div', { class: 'ctlrow' }, 'Velocità', seg(RATES, engine.move.rate, (v) => { engine.move.rate = v; persist(); }),
      toggle('Sfasate', () => engine.move.spread, (v) => (engine.move.spread = v))),
  );
  $('#colorCtl').replaceChildren(
    h('div', { class: 'ctlrow' }, 'Velocità', seg(RATES, engine.color.rate, (v) => { engine.color.rate = v; persist(); }),
      toggle('Sfasati', () => engine.color.spread, (v) => (engine.color.spread = v))),
  );
}

// aggiorna i controlli Live in base alla selezione / scena richiamata
function syncLive() {
  const f = engine.fx[sel()[0]];
  if (f) { fDim.set(Math.round(f.dim * 100)); fStrobe.set(Math.round(f.strobe * 100)); }
  fMaster.set(Math.round(engine.master * 100));
  drawSwatches();
  drawMoveFx();
  drawColorFx();
  drawEffectCtl();
}

// ---------- SCENE ----------
let editScenes = false;
function sceneColors(s) {
  return s.fx.map((f) => rgbToHex(f.r * f.dim, f.g * f.dim, f.b * f.dim));
}
// part: 'all' | 'color' (solo colori e intensità) | 'move' (solo posizione e movimento)
function recall(i, part = 'all') {
  const s = cfg.scenes[i];
  if (!s) return;
  let snap = s.snap;
  const link = cfg.positions.find((p) => p.link && p.link === s.name);
  if (link) { // la scena usa una posizione salvata: le teste puntano lì
    const pf = posFx(link);
    snap = { ...snap, fx: snap.fx.map((f, j) => ({ ...f, ...pf[j] })), move: { ...snap.move, type: 'none' } };
  }
  if (part === 'color') snap = { fx: snap.fx.map(({ pan, tilt, ...rest }) => rest), color: snap.color };
  if (part === 'move') snap = { fx: snap.fx.map((f, j) => (isHead(j) ? { pan: f.pan, tilt: f.tilt } : {})), move: snap.move };
  engine.apply(snap, cfg.fade);
  if (part !== 'all') { syncLive(); persist(); return; }
  activeScene = i;
  lastScene = i;
  syncLive();
  markScene();
  persist();
}
// evidenzia la scena accesa senza ridisegnare tutti i tasti (sul tablet bloccherebbe il segnale DMX)
function markScene() {
  drawUpdateBtn();
  document.querySelectorAll('#scenes .scene, #favs .fav, #pistaScenes .pscene, #serataKeys .skey[data-i]').forEach((b) => b.classList.toggle('on', +b.dataset.i === activeScene));
  const ns = document.querySelector('#gameBox .now-scene b');
  if (ns) ns.textContent = cfg.scenes[activeScene]?.name || '—';
  if ($('#tab-quiz').classList.contains('on')) drawQuizMap();
}
// sovrascrive la scena con le luci come sono adesso (nome e gruppo restano)
function updateScene(i) {
  const s = cfg.scenes[i];
  if (!s || !confirm(`Sostituire "${s.name}" con le luci come sono adesso?`)) return;
  s.snap = engine.snapshot();
  activeScene = i;
  persist();
  drawScenes();
  toast(`Scena "${s.name}" aggiornata`);
}
function drawUpdateBtn() {
  const b = $('#updateScene');
  const s = cfg.scenes[lastScene];
  b.hidden = !s;
  if (s) b.textContent = `⟳ Aggiorna "${s.name}"`;
}
// scene sovrapposte: il prossimo tocco su una scena prende solo i colori o solo il movimento
let layer = 'all';
function takeLayer() { const l = layer; if (l !== 'all') { layer = 'all'; drawLayer(); } return l; }
function drawLayer() {
  const b = (v, l) => h('button', { class: 'btn sm' + (layer === v ? ' on' : ''), onclick: () => { layer = layer === v ? 'all' : v; drawLayer(); } }, l);
  $('#layerBox').replaceChildren(b('color', '🎨 Solo colori'), b('move', '↻ Solo movimento'),
    h('small', {}, layer === 'color' ? 'tocca una scena: prendo i suoi colori, le teste restano dove sono'
      : layer === 'move' ? 'tocca una scena: prendo il suo movimento, i colori restano questi'
      : 'per mescolare due scene: colori da una, movimento da un\'altra'));
}
function drawFavs() {
  const favs = cfg.scenes.map((s, i) => [s, i]).filter(([s]) => s.fav && shown(s))
    .sort(([a], [b]) => (b.group === 'quiz') - (a.group === 'quiz')); // prima quelle del Cervellone
  $('#favs').replaceChildren(...(favs.length ? favs.map(([s, i]) => h('button', {
    class: 'fav' + (i === activeScene ? ' on' : ''), 'data-i': i,
    style: `--g:linear-gradient(135deg,${sceneColors(s.snap).join(',')})`,
    onclick: () => { stopShow(); holdScene(); recall(i, takeLayer()); },
  }, h('span', {}, s.name))) : [h('div', { class: 'empty' }, 'Nessuna preferita: vai in Scene → Modifica e tocca ☆ sulle scene che usi di più.')]));
}
function drawScenes() {
  drawUpdateBtn();
  drawFavs();
  if (typeof drawQuizMap === 'function' && $('#tab-quiz').classList.contains('on')) drawQuizMap();
  const list = $('#scenes');
  if (!cfg.scenes.length) {
    list.replaceChildren(h('div', { class: 'empty' }, 'Nessuna scena salvata. Prepara le luci nella pagina Live e premi "Salva scena attuale".'));
    return;
  }
  const btn = (s, i) => {
    const cols = sceneColors(s.snap);
    const fxName = [MOVE_FX.find((m) => m[0] === s.snap.move.type)?.[1], COLOR_FX.find((c) => c[0] === s.snap.color.type)?.[1]]
      .filter((x) => x && x !== 'Fermo' && x !== 'Fisso').join(' · ');
    return h('button', {
      class: 'scene' + (i === activeScene ? ' on' : ''), 'data-i': i,
      style: `--g:linear-gradient(135deg,${cols.join(',')})`,
      onclick: () => {
        if (editScenes) {
          const name = prompt('Nome della scena', s.name);
          if (name) { s.name = name; persist(); drawScenes(); }
        } else { holdScene(); recall(i, takeLayer()); }
      },
    },
    s.name,
    h('small', {}, fxName || 'statica'),
    h('div', { class: 'bar', style: `background:linear-gradient(90deg,${cols.join(',')})` }),
    editScenes && h('button', {
      class: 'del',
      onclick: (e) => {
        e.stopPropagation();
        if (confirm(`Eliminare la scena "${s.name}"?`)) {
          cfg.scenes.splice(i, 1);
          activeScene = lastScene = -1;
          persist();
          drawScenes();
        }
      },
    }, '✕'),
    editScenes && h('button', {
      class: 'star' + (s.fav ? ' on' : ''), title: 'Preferita (compare nella pagina Live)',
      onclick: (e) => { e.stopPropagation(); s.fav = !s.fav; persist(); drawScenes(); },
    }, s.fav ? '★' : '☆'),
    editScenes && h('button', {
      class: 'upd', title: 'Sostituisci con le luci attuali',
      onclick: (e) => { e.stopPropagation(); updateScene(i); },
    }, '⟳'));
  };
  const known = GROUPS.map(([g]) => g);
  list.replaceChildren(...GROUPS.flatMap(([g, label]) => {
    const items = cfg.scenes.map((s, i) => [s, i]).filter(([s]) => shown(s) && (known.includes(s.group) ? s.group : 'mie') === g);
    if (!items.length) return [];
    return [h('div', { class: 'scene-group' }, label, h('small', {}, String(items.length))), ...items.map(([s, i]) => btn(s, i))];
  }));
}
$('#saveScene').onclick = () => {
  const name = prompt('Nome della scena', `Scena ${cfg.scenes.length + 1}`);
  if (!name) return;
  cfg.scenes.push({ name, group: 'mie', snap: engine.snapshot() });
  activeScene = lastScene = cfg.scenes.length - 1;
  persist();
  drawScenes();
  toast(`Scena "${name}" salvata`);
};
// ---------- crea scene in automatico: una proposta alla volta, si vede subito sui fari, si salva se piace ----------
const crea = { list: [], at: -1, group: null };
function creaShow(k) {
  crea.at = k;
  stopShow();
  holdScene();
  if (seq.on) setSeq(false);
  engine.blackout = false;
  $('#blackout').classList.remove('on');
  engine.apply(crea.list[k].snap, cfg.fade);
  activeScene = -1;
  syncLive();
  markScene();
  persist();
  drawCrea();
}
function creaNew() {
  crea.list = crea.list.slice(-19);
  crea.list.push(randomScene(cfg.patch, crea.group, crea.list.at(-1)));
  creaShow(crea.list.length - 1);
}
function creaSave() {
  const s = crea.list[crea.at];
  const names = cfg.scenes.map((x) => x.name);
  let name = s.name;
  for (let n = 2; names.includes(name); n++) name = `${s.name} ${n}`;
  name = prompt('Nome della scena', name)?.trim();
  if (!name) return;
  if (names.includes(name)) return toast('C\'è già una scena con questo nome: scegline un altro');
  cfg.scenes.push({ name, group: s.group, snap: structuredClone(s.snap) });
  s.saved = name;
  activeScene = lastScene = cfg.scenes.length - 1;
  persist();
  drawScenes();
  drawCrea();
  toast(`"${name}" salvata in ${GENRES.find(([g]) => g === s.group)[1]}`);
}
function drawCrea() {
  crea.group ??= cfg.genre;
  const s = crea.list[crea.at];
  $('#creaBox').replaceChildren(...[
    seg(GENRES, crea.group, (v) => { crea.group = v; drawCrea(); }),
    h('div', { class: 'row' },
      h('button', { class: 'btn big primary', onclick: creaNew }, s ? '✨ Creane un\'altra' : '✨ Crea una scena'),
      s && h('button', { class: 'btn big' + (s.saved ? '' : ' on'), disabled: !!s.saved, onclick: creaSave }, s.saved ? '✓ Salvata' : '💾 Salva'),
      crea.at > 0 && h('button', { class: 'btn big', onclick: () => creaShow(crea.at - 1) }, '◀ Quella prima'),
      s && crea.at < crea.list.length - 1 && h('button', { class: 'btn big', onclick: () => creaShow(crea.at + 1) }, 'Quella dopo ▶')),
    h('p', { class: 'hint' }, s ? (s.saved || s.info) : 'Scegli il genere: l\'app inventa colori, movimento ed effetto e te li fa vedere subito. Se ti piace la salvi e la ritrovi in Pista, anche nell\'Automatico.'),
  ].filter(Boolean));
}
$('#updateScene').onclick = () => updateScene(lastScene);
$('#editScenes').onclick = () => {
  editScenes = !editScenes;
  $('#editScenes').textContent = editScenes ? 'Fine' : 'Modifica';
  $('#editScenes').classList.toggle('on', editScenes);
  drawScenes();
};
$('#fadeCtl').replaceChildren(fader({
  label: 'Dissolvenza tra le scene', min: 0, max: 10, step: 0.1, value: cfg.fade,
  fmt: (v) => (v ? v.toFixed(1) + ' s' : 'istantaneo'), oninput: (v) => { cfg.fade = v; persist(); },
}));
$('#seqCtl').replaceChildren(h('div', { class: 'ctlrow' }, 'Cambia ogni',
  seg([[4, '4'], [8, '8'], [16, '16'], [32, '32'], [64, '64']], cfg.seqBeats, (v) => { cfg.seqBeats = v; persist(); }), 'battiti',
  toggle('A caso', () => cfg.seqRandom, (v) => (cfg.seqRandom = v))));
const drawSeqGroup = () => $('#seqGroup').replaceChildren(h('div', { class: 'ctlrow' }, 'Scene',
  seg([['all', 'Tutte'], ['fav', '★ Preferite'], ...GROUPS.filter(([g]) => g !== 'colori' && g !== 'quiz' && g !== 'tombola')], cfg.seqGroup, (v) => { cfg.seqGroup = v; seq.last = -1; persist(); })));
drawSeqGroup();
// AUTO sceglie da solo: niente strobo e flash (chi li vuole li tocca, o usa ▶ Avvia)
const flashes = (s) => ['flash', 'lightning'].includes(s.snap.color?.type) || s.snap.fx.some((f) => f.strobe > 0.01);
const seqList = () => cfg.scenes.map((s, i) => [s, i]).filter(([s]) => shown(s))
  .filter(([s]) => cfg.seqGroup === 'all' || (cfg.seqGroup === 'fav' ? s.fav : s.group === cfg.seqGroup))
  .filter(([s]) => !autoSeq || !flashes(s)).map(([, i]) => i);
// quanto è "forte" una scena: ampiezza e velocità del movimento + effetto dei colori
const FX_PUSH = { none: 0, breathe: 0.2, wave: 0.5, rainbow: 0.5, sides: 0.7, alternate: 0.8, heartbeat: 1, pingpong: 1, chase: 1, random: 1, flash: 1.4, lightning: 1.4 };
function scenePush(s) {
  const m = s.snap.move || {}, c = s.snap.color || {};
  return (m.type && m.type !== 'none' ? (m.size || 0) * Math.min(2, m.rate || 0) : 0)
    + (FX_PUSH[c.type || 'none'] ?? 0.6) * Math.min(1.5, 0.5 + (c.rate || 0) / 2);
}
// AUTO: musica calma = la metà più tranquilla delle scene del genere, musica forte = la metà più mossa
function energyList(list) {
  if (!autoSeq || !cfg.energy || !beat.on || beat.energy === 'media' || list.length < 4) return list;
  const by = list.slice().sort((a, b) => scenePush(cfg.scenes[a]) - scenePush(cfg.scenes[b]));
  const half = Math.ceil(by.length / 2);
  return beat.energy === 'calma' ? by.slice(0, half) : by.slice(-half);
}
let energyTurn = false; // la musica è cambiata: al prossimo battito cambia anche la scena
beat.onEnergy = () => {
  energyTurn = autoSeq && seq.on && cfg.energy;
  drawEnergy();
};
function drawEnergy() {
  const t = !beat.on ? '' : `Musica adesso: ${beat.energy}`;
  document.querySelectorAll('.energy').forEach((e) => { e.textContent = t; e.dataset.level = beat.energy; });
}
function seqNext() {
  const list = energyList(seqList());
  if (!list.length) return;
  seq.at = engine.phase;
  energyTurn = false;
  let next;
  if (cfg.seqRandom && list.length > 1) {
    const others = list.filter((i) => i !== activeScene);
    next = others[Math.floor(Math.random() * others.length)];
  } else next = list[(list.indexOf(activeScene) + 1) % list.length];
  recall(next);
}
function setSeq(on, auto = false) {
  if (on && seqList().length < 2) return toast('Servono almeno 2 scene in questo gruppo');
  seq.on = on;
  autoSeq = on && auto;
  seq.last = Math.floor(engine.phase / cfg.seqBeats);
  $('#seqToggle').textContent = seq.on ? '■ Ferma' : '▶ Avvia';
  $('#seqToggle').classList.toggle('on', seq.on);
  if (on) { stopShow(); seqNext(); }
  if ($('#tab-pista').classList.contains('on')) drawPista();
  if ($('#tab-serata').classList.contains('on')) drawSerata();
}
$('#seqToggle').onclick = () => setSeq(!seq.on);

// ---------- TEST CANALI ----------
let testFx = 0;
function drawTest() {
  $('#testSel').replaceChildren(...cfg.patch.map((p, i) =>
    h('button', { class: 'chip' + (i === testFx ? ' on' : ''), onclick: () => { testFx = i; drawTest(); } }, `${p.name} (${p.address})`)));
  const base = cfg.patch[testFx].address;
  $('#testFaders').replaceChildren(...profileOf(testFx).channels.map((c, k) => {
    const ch = base + k;
    const val = h('div', { class: 'val' }, String(overrides.has(ch) ? overrides.get(ch) : universe.get(ch)));
    const inp = h('input', { type: 'range', min: 0, max: 255, value: overrides.has(ch) ? overrides.get(ch) : universe.get(ch) });
    const box = h('div', { class: 'vf' + (overrides.has(ch) ? ' active' : '') },
      h('div', { class: 'ch' }, `CH ${k + 1} · DMX ${ch}`), val, inp, h('div', { class: 'role' }, ROLES[c.role] || c.role));
    const upd = () => { inp.style.setProperty('--p', (inp.value / 255) * 100 + '%'); val.textContent = inp.value; };
    upd();
    inp.addEventListener('input', () => { overrides.set(ch, +inp.value); box.classList.add('active'); upd(); });
    return box;
  }));
}
$('#testRelease').onclick = () => { overrides.clear(); drawTest(); toast('Controllo restituito alla pagina Live'); };
$('#resetHeads').onclick = () => {
  const chans = [];
  cfg.patch.forEach((p, i) => profileOf(i).channels.forEach((c, k) => { if (c.role === 'reset') chans.push(p.address + k); }));
  if (!chans.length) return toast('Nessun canale "Reset" nel profilo');
  chans.forEach((ch) => overrides.set(ch, 255));
  toast('Reset in corso… (5 secondi)');
  setTimeout(() => { chans.forEach((ch) => overrides.delete(ch)); if ($('#tab-test').classList.contains('on')) drawTest(); }, 5000);
};

// ---------- IMPOSTAZIONI: uscita ----------
function updatePill() {
  const pill = $('#outPill');
  pill.classList.remove('ok', 'bad');
  if (!output) { $('#outLabel').textContent = 'Simulatore'; }
  else if (output.error) { pill.classList.add('bad'); $('#outLabel').textContent = 'Errore USB'; }
  else if (output.running) { pill.classList.add('ok'); $('#outLabel').textContent = `${output.label} · ${output.fps} fps`; }
  else { $('#outLabel').textContent = 'Disconnesso'; }
}
const OUT_CLASS = { serial: WebSerialOutput, usb: WebUsbFtdiOutput };
// device: cavo già autorizzato (riconnessione automatica); senza, il browser chiede quale cavo usare
async function useOutput(kind, device = null) {
  if (output) { await output.disconnect(); output = null; }
  releaseWake();
  if (kind === 'sim') { cfg.output = 'sim'; persist(); drawOuts(); updatePill(); return; }
  const o = new OUT_CLASS[kind](universe);
  o.onchange = () => {
    updatePill();
    if (o.error) { toast('Errore: ' + o.error); drawOuts(); }
  };
  try {
    await o.connect(device);
    output = o;
    cfg.output = kind;
    persist();
    requestWake();
    toast('Cavo DMX collegato ✓');
  } catch (e) {
    if (e.name !== 'NotFoundError') toast('Connessione non riuscita: ' + (e.message || e));
  }
  drawOuts();
  updatePill();
}
// All'avvio (e quando si inserisce il cavo) ricollega da solo il cavo usato l'ultima volta.
let autoBusy = false;
async function autoConnect() {
  const kind = cfg.output;
  const C = OUT_CLASS[kind];
  if (!C || !C.supported() || autoBusy || (output?.running && !output.error)) return;
  autoBusy = true;
  try {
    const dev = await C.known();
    if (dev) await useOutput(kind, dev);
  } catch {}
  autoBusy = false;
}
navigator.usb?.addEventListener('connect', () => setTimeout(autoConnect, 500));
navigator.serial?.addEventListener('connect', () => setTimeout(autoConnect, 500));
navigator.usb?.addEventListener('disconnect', () => { if (output instanceof WebUsbFtdiOutput) { output.running = false; output.error = 'cavo scollegato'; updatePill(); } });
function drawOuts() {
  const cur = !output ? 'sim' : output instanceof WebSerialOutput ? 'serial' : 'usb';
  const opts = [
    ['sim', 'Simulatore', 'Solo anteprima sullo schermo, nessun cavo.', true],
    ['serial', 'USB · Computer', 'Windows o Mac, con Chrome o Edge.', WebSerialOutput.supported()],
    ['usb', 'USB · Tablet Android', 'Cavo USB‑C collegato al tablet, con Chrome.', WebUsbFtdiOutput.supported()],
  ];
  $('#outs').replaceChildren(...opts.map(([k, t, d, ok]) =>
    h('button', { class: 'out' + (k === cur ? ' on' : ''), disabled: !ok, onclick: () => useOutput(k) },
      h('b', {}, t), h('small', {}, ok ? d : 'Non disponibile in questo browser'))));
  $('#outHint').textContent = WebSerialOutput.supported() || WebUsbFtdiOutput.supported()
    ? 'Collega il cavo, poi tocca il tipo di uscita e scegli il cavo (FT232R / DSD TECH) dalla finestra che compare.'
    : 'Questo browser non può usare il cavo USB: apri la pagina con Google Chrome o Microsoft Edge.';
}
$('#outPill').onclick = () => document.querySelector('.tabs button[data-tab=setup]').click();

// schermo sempre acceso finché l'app è aperta (se si spegne, Chrome rallenta l'invio al cavo)
let wake = null;
async function requestWake() {
  if (wake && !wake.released) return;
  try { wake = await navigator.wakeLock?.request('screen'); } catch {}
}
function releaseWake() {}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') requestWake(); });
document.addEventListener('pointerdown', () => requestWake(), { capture: true });
requestWake();

// avviso grande se il cavo si stacca (o non è collegato) mentre l'uscita scelta è il cavo
let cableWasLost = false;
const cableLost = () => cfg.output !== 'sim' && !(output && output.running && !output.error);
function checkCable() {
  const lost = cableLost();
  $('#cableAlert').hidden = !lost;
  if (lost && !cableWasLost && navigator.userActivation?.hasBeenActive) { try { navigator.vibrate?.([400, 150, 400, 150, 400]); } catch {} }
  if (!lost && cableWasLost) toast('Cavo DMX ricollegato ✓');
  cableWasLost = lost;
}
$('#cableRetry').onclick = async () => { await autoConnect(); if (cableLost()) useOutput(cfg.output); };
$('#cableSim').onclick = () => useOutput('sim');
setTimeout(() => setInterval(checkCable, 700), 2500); // all'avvio lascia il tempo di ricollegarsi

// ---------- IMPOSTAZIONI: patch e profilo ----------
const chCount = (i) => profileOf(i).channels.length;
function drawPatch() {
  $('#patch').replaceChildren(h('table', { class: 'tbl' },
    h('tr', {}, h('th', {}, 'Nome'), h('th', {}, 'Tipo'), h('th', {}, 'Indirizzo'), h('th', {}, 'Canali'), h('th', {}, 'Inverti pan'), h('th', {}, 'Inverti tilt')),
    ...cfg.patch.map((p, i) => {
      const used = chCount(i);
      const name = h('input', { type: 'text', value: p.name });
      name.addEventListener('change', () => { p.name = name.value || p.name; persist(); drawSel(); drawTest(); });
      const addr = h('input', { type: 'number', min: 1, max: 512 - used + 1, value: p.address });
      addr.addEventListener('change', () => { p.address = Math.max(1, Math.min(512 - used + 1, +addr.value || 1)); persist(); drawPatch(); checkOverlap(); });
      let ip = '', it = '';
      if (isHead(i)) {
        ip = h('input', { type: 'checkbox' }); ip.checked = p.invertPan;
        ip.addEventListener('change', () => { p.invertPan = ip.checked; persist(); });
        it = h('input', { type: 'checkbox' }); it.checked = p.invertTilt;
        it.addEventListener('change', () => { p.invertTilt = it.checked; persist(); });
      }
      return h('tr', {}, h('td', {}, name), h('td', {}, TYPES[p.type]?.label || p.type), h('td', {}, addr),
        h('td', {}, `${p.address}–${p.address + used - 1}`), h('td', {}, ip), h('td', {}, it));
    })));
}
function checkOverlap() {
  const s = cfg.patch.map((p, i) => [p, chCount(i)]).sort((a, b) => a[0].address - b[0].address);
  for (let i = 1; i < s.length; i++)
    if (s[i][0].address < s[i - 1][0].address + s[i - 1][1]) return toast(`Attenzione: ${s[i - 1][0].name} e ${s[i][0].name} si sovrappongono`);
}
function drawProfile() {
  $('#profileName').textContent = 'cosa fa ogni canale';
  const types = Object.keys(TYPES).filter((t) => cfg.patch.some((p) => p.type === t));
  $('#profile').replaceChildren(...types.map((type) => {
    const prof = cfg.profiles[type];
    const changed = () => { persist(); drawProfile(); drawPatch(); checkOverlap(); if ($('#tab-test').classList.contains('on')) drawTest(); };
    const rows = prof.channels.map((c, k) => {
      const s = h('select', {}, ...Object.entries(ROLES).map(([v, l]) => h('option', { value: v, selected: v === c.role }, l)));
      s.addEventListener('change', () => { c.role = s.value; persist(); });
      const d = h('input', { type: 'number', min: 0, max: 255, value: c.def });
      d.addEventListener('change', () => { c.def = Math.max(0, Math.min(255, +d.value || 0)); persist(); });
      const del = h('button', { class: 'btn sm', title: 'Togli canale', onclick: () => { if (prof.channels.length > 1) { prof.channels.splice(k, 1); changed(); } } }, '−');
      return h('tr', {}, h('td', {}, String(k + 1)), h('td', {}, s), h('td', {}, d), h('td', {}, del));
    });
    const add = h('button', { class: 'btn', onclick: () => { prof.channels.push({ role: 'none', def: 0 }); changed(); } }, '+ Aggiungi canale');
    return h('div', { class: 'prof' },
      h('h4', {}, `${TYPES[type].plural} · ${prof.name} · ${prof.channels.length} canali`),
      h('table', { class: 'tbl' }, h('tr', {}, h('th', {}, 'CH'), h('th', {}, 'Funzione'), h('th', {}, 'Valore di riposo'), h('th', {}, '')), ...rows),
      add);
  }));
}

// ---------- IMPOSTAZIONI: centro pista (calibrazione teste) ----------
let calib = null; // null | indice testa | 'all'
function drawCalib() {
  const heads = cfg.patch.map((p, i) => i).filter(isHead);
  const target = typeof calib === 'number' ? [calib] : calib === 'all' ? heads : [];
  const nudge = (dx, dy) => {
    for (const i of target) {
      const p = cfg.patch[i];
      p.panOff = Math.max(-0.5, Math.min(0.5, (p.panOff || 0) + dx));
      p.tiltOff = Math.max(-0.5, Math.min(0.5, (p.tiltOff || 0) + dy));
    }
    persist();
    drawCalibInfo();
  };
  // pad a dito: si trascina in modo relativo (il punto non salta dove tocchi); "Passo fine" = 5 volte più lento
  const pad = h('div', { class: 'xy calib-xy' + (target.length ? '' : ' off') }, h('div', { class: 'xy-cross' }));
  calibDots = heads.map((i) => {
    const d = h('div', { class: 'pt' + (target.includes(i) ? '' : ' dim') }, String(heads.indexOf(i) + 1));
    pad.append(d);
    return [i, d];
  });
  let pd = null;
  pad.addEventListener('pointerdown', (e) => {
    if (!target.length) return toast('Scegli prima una testa');
    pad.setPointerCapture(e.pointerId);
    pd = { x: e.clientX, y: e.clientY, start: target.map((i) => [i, cfg.patch[i].panOff || 0, cfg.patch[i].tiltOff || 0]) };
  });
  pad.addEventListener('pointermove', (e) => {
    if (!pd) return;
    const r = pad.getBoundingClientRect();
    const k = fine ? 0.2 : 1;
    const dx = ((e.clientX - pd.x) / r.width) * k, dy = (-(e.clientY - pd.y) / r.height) * k;
    for (const [i, p0, t0] of pd.start) {
      cfg.patch[i].panOff = Math.max(-0.5, Math.min(0.5, p0 + dx));
      cfg.patch[i].tiltOff = Math.max(-0.5, Math.min(0.5, t0 + dy));
    }
    drawCalibInfo();
  });
  ['pointerup', 'pointercancel'].forEach((ev) => pad.addEventListener(ev, () => { if (pd) { pd = null; persist(); } }));
  // tenendo premuto la freccia, continua a spostare
  const arrow = (label, dx, dy) => {
    const b = h('button', { class: 'btn arrow', disabled: !target.length }, label);
    let timer = null;
    const stop = () => { clearTimeout(timer); timer = null; };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const step = () => { nudge(dx, dy); timer = setTimeout(step, timer ? 60 : 400); };
      step();
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, stop));
    return b;
  };
  const fine = $('#calib')?.dataset.fine === '1';
  const st = fine ? 0.002 : 0.01;
  $('#calib').replaceChildren(
    h('div', { class: 'chips' },
      ...heads.map((i) => h('button', { class: 'chip' + (calib === i ? ' on' : ''), onclick: () => { calib = calib === i ? null : i; drawCalib(); } }, cfg.patch[i].name)),
      h('button', { class: 'chip' + (calib === 'all' ? ' on' : ''), onclick: () => { calib = calib === 'all' ? null : 'all'; drawCalib(); } }, 'Tutte')),
    h('div', { class: 'calib-wrap' }, pad, h('div', { class: 'calib-pad' },
      h('span'), arrow('▲', 0, st), h('span'),
      arrow('◀', -st, 0), h('div', { class: 'calib-info', id: 'calibInfo' }), arrow('▶', st, 0),
      h('span'), arrow('▼', 0, -st), h('span'))),
    h('div', { class: 'row' },
      h('button', { class: 'btn' + (fine ? ' on' : ''), onclick: () => { $('#calib').dataset.fine = fine ? '0' : '1'; drawCalib(); } }, fine ? 'Passo fine ✓' : 'Passo fine'),
      h('button', { class: 'btn', disabled: !target.length, onclick: () => {
        target.forEach((i) => { cfg.patch[i].panOff = 0; cfg.patch[i].tiltOff = 0; }); persist(); drawCalibInfo();
      } }, 'Azzera'),
      h('button', { class: 'btn primary', disabled: calib === null, onclick: () => { calib = null; drawCalib(); toast('Centro salvato'); } }, 'Fatto')));
  drawCalibInfo();
}
let calibDots = [];
function drawCalibInfo() {
  // punti nel pad: centro del pad = nessuno spostamento
  for (const [i, d] of calibDots) {
    const p = cfg.patch[i];
    d.style.left = (0.5 + (p.panOff || 0)) * 100 + '%';
    d.style.top = (0.5 - (p.tiltOff || 0)) * 100 + '%';
    d.style.background = '#ffffff';
  }
  const el = $('#calibInfo');
  if (!el) return;
  if (calib === null) { el.textContent = 'scegli una testa'; return; }
  if (calib === 'all') { el.textContent = 'tutte insieme'; return; }
  const p = cfg.patch[calib];
  const f = (v) => (v >= 0 ? '+' : '') + ((v || 0) * 100).toFixed(1);
  el.textContent = `pan ${f(p.panOff)} · tilt ${f(p.tiltOff)}`;
}
// in calibrazione: la testa scelta bianca al centro, le altre teste spente, PAR abbassati
function calibOut(out) {
  if (calib === null) return out;
  return out.map((o, i) => {
    if (!isHead(i)) return { ...o, dim: o.dim * 0.25 };
    if (calib === 'all' || calib === i) return { ...o, pan: 0.5, tilt: 0.5, dim: 1, strobe: 0, r: 1, g: 1, b: 1 };
    return { ...o, dim: 0 };
  });
}
document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
  if (b.dataset.tab !== 'setup' && calib !== null) { calib = null; drawCalib(); }
}));

// ---------- copie automatiche: una al giorno (la configurazione com'era all'apertura), le ultime 10 ----------
const BK = 'luci-dmx-copie';
const bkLoad = () => { try { return JSON.parse(localStorage.getItem(BK)) || []; } catch { return []; } };
function bkSave(list) {
  // se lo spazio del tablet è poco, tiene meno copie invece di fallire
  for (let l = list.slice(-10); l.length; l = l.slice(1)) {
    try { localStorage.setItem(BK, JSON.stringify(l)); return true; } catch {}
  }
  return false;
}
function bkAdd(force) {
  const d = new Date();
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const list = bkLoad();
  if (!force && list.some((b) => b.day === day)) return;
  const data = force ? { ...cfg, bpm: engine.bpm } : saved;
  if (!data || !data.patch) return;
  list.push({ day, at: Date.now(), data });
  bkSave(list);
}
bkAdd(false);
let bkAsk = -1;
function drawBackups() {
  const list = bkLoad();
  const when = (b) => new Date(b.at).toLocaleString('it-IT', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  $('#autoBackups').replaceChildren(
    h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => { bkAdd(true); drawBackups(); toast('Copia salvata adesso'); } }, '＋ Salva una copia adesso')),
    ...(list.length ? list.slice().reverse().map((b, k) => {
      const idx = list.length - 1 - k;
      return h('div', { class: 'bkrow' }, h('span', {}, when(b), h('small', {}, ` · ${b.data.scenes?.length || 0} scene`)),
        h('button', { class: 'btn sm' + (bkAsk === idx ? ' warn' : ''), onclick: () => {
          if (bkAsk !== idx) { bkAsk = idx; drawBackups(); return; }
          store.save(b.data);
          location.reload();
        } }, bkAsk === idx ? 'Sicuro? Tocca ancora' : 'Ripristina'));
    }) : [h('p', { class: 'hint' }, 'Ancora nessuna copia.')]));
}
drawBackups();

// ---------- backup ----------
$('#exportBtn').onclick = () => {
  const blob = new Blob([JSON.stringify({ ...cfg, bpm: engine.bpm }, null, 2)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: 'luci-dmx-config.json' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('#importFile').addEventListener('change', async (e) => {
  try {
    const data = JSON.parse(await e.target.files[0].text());
    if (!data.patch || !(data.profiles || data.profile)) throw new Error('file non valido');
    store.save(data);
    location.reload();
  } catch (err) { toast('Importazione fallita: ' + err.message); }
});
$('#resetAll').onclick = () => {
  if (!confirm('Ripristinare indirizzi, profilo canali e cancellare tutte le scene?')) return;
  store.save({});
  location.reload();
};

// ---------- schermo: tema e luminosità ----------
const THEMES = [['consolle', 'Consolle'], ['viola', 'Viola'], ['notte', 'Rosso notte']];
function applyScreen() {
  document.documentElement.dataset.theme = cfg.theme;
  $('#screenDim').style.opacity = String((1 - cfg.bright) * 0.85);
  $('#brightBtn').textContent = cfg.bright > 0.8 ? '☀' : cfg.bright > 0.45 ? '◐' : '☾';
}
$('#screenCtl').replaceChildren(
  h('div', { class: 'ctlrow' }, 'Tema', seg(THEMES, cfg.theme, (v) => { cfg.theme = v; applyScreen(); persist(); })),
  fader({ label: 'Luminosità schermo (in sala buia abbassala)', min: 20, max: 100, value: Math.round(cfg.bright * 100), fmt: pct,
    oninput: (v) => { cfg.bright = v / 100; applyScreen(); persist(); } }));
$('#brightBtn').onclick = () => {
  cfg.bright = cfg.bright > 0.8 ? 0.6 : cfg.bright > 0.45 ? 0.35 : 1;
  applyScreen();
  persist();
  toast('Luminosità schermo ' + Math.round(cfg.bright * 100) + '%');
};
applyScreen();

// ---------- spettacoli ----------
const player = new ShowPlayer({
  recallByName: (name, fade) => {
    const i = cfg.scenes.findIndex((s) => s.name === name);
    if (i < 0) return;
    const f = cfg.fade;
    cfg.fade = fade;
    recall(i);
    cfg.fade = f;
  },
  onEnd: () => { showBump = null; $('#countdown').hidden = true; drawShows(); },
});
function stopShow() { player.stop(); }
function drawShows() {
  $('#shows').replaceChildren(...SHOWS.map((sh) => h('button', {
    class: 'show' + (player.show === sh ? ' on' : ''),
    onclick: () => {
      if (player.show === sh) { stopShow(); return; }
      if (seq.on) setSeq(false);
      resetPista();
      engine.blackout = false;
      $('#blackout').classList.remove('on');
      player.start(sh);
      drawShows();
    },
  }, h('i', {}, sh.icon), h('b', {}, sh.name), h('small', {}, player.show === sh ? 'tocca per fermare' : sh.note))));
}

// ---------- QUIZ: luci sincronizzate con Il Cervellone ----------
const quiz = new QuizLink();
let quizMoment = null; // momento attuale del gioco
let quizFlash = null; // { rgb:[r,g,b], until, strobe } lampo sopra la scena
let quizBuzzed = null;
let lastDrawn = null; // tombola: quanti numeri erano usciti
// tombola in piedi: dopo un premio, una pausa o un "Annulla" le teste NON indicano di nuovo la direzione
// del vecchio numero (la gente si sposterebbe due volte): si torna a "si gioca" fino al numero dopo
let walkDone = false, walkN = null;
function walkTrack(st) {
  const n = st.estratti || 0;
  if (st.phase === 'final' || st.phase === 'paused' || (walkN !== null && n < walkN)) walkDone = true;
  if (st.phase === 'drum' || st.phase === 'lobby' || (walkN !== null && n > walkN)) walkDone = false;
  walkN = n;
}
const tMoment = (st) => tombolaMoment(walkDone && st.phase === 'reveal' ? { ...st, walk: false } : st);
const isTombola = () => TOMBOLA_ON && quiz.state?.gioco === 'tombola';
const gameName = () => (isTombola() ? 'tombola' : 'quiz');
const quizScene = (key) => {
  const def = [...MOMENTS, ...TOMBOLA].find((m) => m[0] === key)?.[2];
  return cfg.quiz.map[key] ?? def;
};
const hexRgb = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? hexToRgb(c) : [1, 1, 1]);
function quizFlashFor(rgb, secs, strobe = 0) { quizFlash = { rgb, until: performance.now() / 1000 + secs, strobe }; }
// applica la scena del momento (solo se "Luci quiz" è acceso, oppure per prova)
function quizCue(key, force = false) {
  if (!cfg.quiz.on && !force) return;
  const name = quizScene(key);
  const i = cfg.scenes.findIndex((s) => s.name === name);
  if (i < 0) return;
  autoWait = false;
  if (seq.on) setSeq(false);
  stopShow();
  resetPista();
  if (cfg.speed !== 1) { cfg.speed = engine.speed = 1; drawPista(); } // "Doppia" / "Metà" valgono solo per ballare
  engine.blackout = false;
  $('#blackout').classList.remove('on');
  const f = cfg.fade;
  // estrazione e numero durano poco: cambio quasi immediato, sennò la scena non fa in tempo a vedersi
  const quick = ['t-estrazione', 't-numero', 't-pari', 't-dispari'].includes(key);
  cfg.fade = quick ? Math.min(0.3, cfg.quiz.fade) : cfg.quiz.fade;
  if ((key === 't-pari' || key === 't-dispari') && cfg.lrFlip) recallMirrored(i);
  else recall(i);
  cfg.fade = f;
  if ($('#tab-quiz').classList.contains('on')) drawGame();
}
// come recall, ma con le teste a specchio (destra <-> sinistra)
function recallMirrored(i) {
  const s = cfg.scenes[i];
  if (!s) return;
  engine.apply({ ...s.snap, fx: s.snap.fx.map((f, j) => (isHead(j) ? { ...f, pan: 1 - f.pan } : f)) }, cfg.fade);
  activeScene = lastScene = i;
  syncLive();
  markScene();
  persist();
}
let otherGame = false; // sul Mac c'è la tombola, ma qui è spenta
quiz.onState = (st) => {
  otherGame = !TOMBOLA_ON && st.gioco === 'tombola';
  if (otherGame) { quiz.state = null; quizMoment = null; drawQuizStatus(); return; }
  const tombola = st.gioco === 'tombola';
  // la pagina passa da sola al gioco acceso sul Mac (se non sei in "Ballo")
  const g = tombola ? 'tombola' : 'cervellone';
  if (cfg.game !== 'ballo' && cfg.game !== g) { cfg.game = g; persist(); drawGame(); }
  if (tombola) walkTrack(st);
  const m = tombola ? tMoment(st) : momentOf(st.phase);
  const changed = m !== quizMoment;
  quizMoment = m;
  if (changed && m) quizCue(m);
  // tombola: lampo dorato, senza strobo, a ogni numero nuovo
  if (tombola) {
    const n = st.estratti || 0;
    if (cfg.quiz.on && cfg.quiz.numFlash && lastDrawn !== null && n > lastDrawn && (m === 't-numero' || m === 't-pari' || m === 't-dispari')) quizFlashFor([1, 0.6, 0.12], 0.35);
    lastDrawn = n;
  }
  if (cfg.quiz.on && !tombola) {
    // prenotazione: lampo col colore della squadra
    if (typeof st.buzzed === 'number' && st.buzzed !== quizBuzzed && cfg.quiz.buzzFlash)
      quizFlashFor(hexRgb(st.teams?.[st.buzzed]?.color), 0.9);
    // risposta svelata: verde se almeno una squadra ha indovinato, rosso se no
    if (changed && m === 'risposta' && cfg.quiz.answerFlash && st.result) {
      const res = Object.values(st.result).filter((r) => r && !r.arcade);
      if (res.length) quizFlashFor(res.some((r) => r.correct) ? [0, 1, 0.15] : [1, 0, 0], 1.4, 0.35);
    }
  }
  quizBuzzed = typeof st.buzzed === 'number' ? st.buzzed : null;
  drawQuizStatus();
  drawQuizMap();
};
quiz.onStatus = () => drawQuizStatus();
// sopra la scena: luce più bassa durante le domande, lampi, battito degli ultimi secondi
function quizOut(out, t) {
  if (!cfg.quiz.on || quiz.status !== 'ok') { quizFlash = null; return out; }
  const now = performance.now() / 1000;
  if (quizFlash && now < quizFlash.until) {
    const [r, g, b] = quizFlash.rgb;
    return out.map((o) => ({ ...o, dim: 1, r, g, b, strobe: quizFlash.strobe }));
  }
  quizFlash = null;
  if (quizMoment !== 'domanda' && quizMoment !== 'prenotazione') return out;
  let res = out.map((o) => ({ ...o, dim: o.dim * cfg.quiz.level }));
  const rem = quiz.remaining();
  if (cfg.quiz.tick && rem != null && rem > 0 && rem <= 5) {
    // battito che accelera: 1 al secondo, poi 2, poi 4 negli ultimi istanti
    const rate = rem <= 1.5 ? 4 : rem <= 3 ? 2 : 1;
    if (((5 - rem) * rate) % 1 < 0.18) res = res.map((o, i) => (isHead(i) ? o : { ...o, dim: 1, r: 1, g: 1, b: 1, strobe: 0 }));
  }
  return res;
}
const PHASE_NAMES = { lobby: 'attesa', intro: 'presentazione manche', ready: 'domanda in arrivo', running: 'domanda in corso',
  collect: 'raccolta risposte', paused: 'prenotazione', reveal: 'risposta svelata', board: 'classifica', drum: 'rullo di tamburi', final: 'vincitore' };
function quizBase() {
  const u = (cfg.quiz.url || '').trim();
  if (u) return /^https?:\/\//.test(u) ? u : 'http://' + u;
  return /^\/luci(\/|$)/.test(location.pathname) ? location.origin : '';
}
// ---------- il Mac risponde? (se sparisce dal Wi‑Fi il flusso /events non se ne accorge: glielo chiediamo noi) ----------
let macMiss = 0, macLost = false, macHide = false;
const MAC_EVERY = 4000;
async function checkMac() {
  const base = quizBase();
  if (!cfg.quiz.on || !base || (base.startsWith('http:') && location.protocol === 'https:')) { macMiss = 0; setMacLost(false); return; }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 3000);
  try {
    // basta una risposta qualsiasi: vale anche per il Cervellone
    await fetch(base.replace(/\/$/, '') + '/stato', { mode: 'no-cors', cache: 'no-store', signal: ctl.signal });
    macMiss = 0;
    // di nuovo raggiungibile: riapriamo il collegamento, quello vecchio può essere rimasto muto
    if (macLost || quiz.status === 'error') quizConnect();
    setMacLost(false);
  } catch { if (++macMiss >= 2) setMacLost(true); }
  clearTimeout(timer);
}
function setMacLost(lost) {
  if (lost && !macLost) {
    macHide = false;
    if (navigator.userActivation?.hasBeenActive) { try { navigator.vibrate?.([300, 150, 300]); } catch {} }
  }
  if (!lost && macLost && cfg.quiz.on) toast('Mac ricollegato ✓ le luci seguono di nuovo il gioco');
  macLost = lost;
  $('#macAlert').hidden = !lost || macHide;
}
(function loop() { setTimeout(async () => { await checkMac(); loop(); }, MAC_EVERY); })();
$('#macKeys').onclick = () => { document.querySelector('.tabs button[data-tab=quiz]').click(); $('#gameBox').scrollIntoView({ block: 'start' }); };
$('#macHide').onclick = () => { macHide = true; $('#macAlert').hidden = true; };
function quizConnect() {
  const base = quizBase();
  if (base.startsWith('http:') && location.protocol === 'https:') { quiz.close(); drawQuizStatus('mixed'); return; }
  quiz.connect(base);
  drawQuizStatus();
}
function drawQuizStatus(extra) {
  const t = isTombola();
  const st = quiz.status;
  $('#quizDot').className = 'qdot' + (st === 'ok' ? (cfg.quiz.on ? ' on' : ' ok') : st === 'off' ? '' : ' bad');
  const ph = quiz.state?.phase;
  const msg = extra === 'mixed' ? ['bad', 'Da questo indirizzo internet non si può parlare col Mac: apri le luci dal Mac (vedi sotto).']
    : st === 'ok' && otherGame ? ['bad', 'Sul Mac è accesa la tombola: chiudila e avvia Il Cervellone.']
    : st === 'ok' ? ['ok', t ? `Collegato alla tombola · ${(TOMBOLA.find(([k]) => k === tMoment(quiz.state))?.[1] || '—').toLowerCase()}` : `Collegato al Cervellone · ${PHASE_NAMES[ph] || ph || '—'}`]
    : st === 'connecting' ? ['wait', 'Cerco Il Cervellone… (è acceso sul Mac?)']
    : st === 'error' ? ['bad', 'Il Cervellone non risponde: è acceso sul Mac?']
    : ['', 'Non collegato: apri le luci dal Mac (vedi "Collegamento").'];
  $('#quizStatus').className = 'quiz-status ' + msg[0];
  $('#quizStatus').textContent = msg[1];
  const tg = $('#quizToggle');
  tg.textContent = cfg.quiz.on ? `■ Luci ${gameName()} ACCESE · tocca per comandare a mano` : `▶ Accendi luci ${gameName()}`;
  tg.classList.toggle('on', cfg.quiz.on);
}
$('#quizToggle').onclick = () => {
  cfg.quiz.on = !cfg.quiz.on;
  persist();
  drawQuizStatus();
  if (cfg.quiz.on) {
    if (quiz.status !== 'ok') toast('Luci accese: partono appena il gioco è collegato');
    quizMoment = isTombola() ? tMoment(quiz.state) : momentOf(quiz.state?.phase);
    if (quizMoment) quizCue(quizMoment);
  } else toast(`Luci ${gameName()} spente: comandi tu`);
};
$('#quizLevel').replaceChildren(fader({
  label: 'Luminosità durante le domande (per il proiettore)', min: 10, max: 100, value: Math.round(cfg.quiz.level * 100), fmt: pct,
  oninput: (v) => { cfg.quiz.level = v / 100; persist(); },
}), fader({
  label: 'Dissolvenza tra i momenti', min: 0, max: 5, step: 0.1, value: cfg.quiz.fade, fmt: (v) => (v ? v.toFixed(1) + ' s' : 'istantaneo'),
  oninput: (v) => { cfg.quiz.fade = v; persist(); },
}));
$('#quizFx').replaceChildren(h('div', { class: 'ctlrow quiz-fx' },
  toggle('Lampo col colore della squadra che si prenota', () => cfg.quiz.buzzFlash, (v) => (cfg.quiz.buzzFlash = v)),
  toggle('Lampo verde / rosso alla risposta', () => cfg.quiz.answerFlash, (v) => (cfg.quiz.answerFlash = v)),
  toggle('Battito negli ultimi 5 secondi', () => cfg.quiz.tick, (v) => (cfg.quiz.tick = v))));
$('#tombolaFx').replaceChildren(h('div', { class: 'ctlrow quiz-fx' },
  toggle('Lampo dorato a ogni numero estratto', () => cfg.quiz.numFlash, (v) => (cfg.quiz.numFlash = v))));
function drawQuizMap() {
  const names = sceneNames();
  const rows = (list) => list.map(([key, label]) => {
    const cur = quizScene(key);
    const sel = h('select', {}, h('option', { value: '' }, '— nessuna (non cambiare) —'),
      ...names.map((n) => h('option', { value: n, selected: n === cur }, n)));
    sel.addEventListener('change', () => { cfg.quiz.map[key] = sel.value; persist(); });
    return h('div', { class: 'qrow' + (key === quizMoment ? ' on' : '') },
      h('b', {}, label), sel,
      h('button', { class: 'btn sm', title: 'Prova', onclick: () => quizCue(key, true) }, '▶'));
  });
  $('#quizMap').replaceChildren(...rows(MOMENTS));
  $('#tombolaCard').hidden = !TOMBOLA_ON;
  if (TOMBOLA_ON) $('#tombolaMap').replaceChildren(...rows(TOMBOLA));
}
function drawQuizHow() {
  const here = location.pathname.startsWith('/luci');
  const urlIn = h('input', { type: 'text', placeholder: here ? location.host + ' (automatico)' : 'es. 192.168.1.61:3000', value: cfg.quiz.url });
  urlIn.addEventListener('change', () => { cfg.quiz.url = urlIn.value.trim(); persist(); quizConnect(); });
  $('#quizHow').replaceChildren(
    h('div', { class: 'how' },
      h('div', {}, h('b', {}, '🖥 Cavo DMX sul Mac'),
        h('ol', {}, h('li', {}, 'Sul Mac fai doppio clic su "Avvia Cervellone" (la tombola deve essere chiusa).'),
          h('li', {}, 'Collega il cavo DMX al Mac.'),
          h('li', {}, 'In Chrome sul Mac apri una nuova finestra su ', h('code', {}, 'localhost:3000/luci/')),
          h('li', {}, 'Impostazioni → Uscita DMX → "USB · Computer" e scegli il cavo.'),
          h('li', {}, 'Torna qui e premi "Accendi luci".'))),
      h('div', {}, h('b', {}, '📱 Cavo DMX sul tablet'),
        h('ol', {}, h('li', {}, 'Tablet sullo stesso Wi‑Fi del Mac.'),
          h('li', {}, 'In Chrome sul tablet apri ', h('code', {}, 'chrome://flags'), ', cerca "insecure origins" e aggiungi ', h('code', {}, 'http://IP-DEL-MAC:3000'),
            ' (l\'indirizzo lo scrive la finestra nera sul Mac), poi Riavvia.'),
          h('li', {}, 'Apri ', h('code', {}, 'IP-DEL-MAC:3000/luci/'), ', collega il cavo e premi "Accendi luci".')))),
    h('p', { class: 'hint' }, 'Le luci aperte da un indirizzo nuovo hanno scene e centratura a parte: usa Esporta / Importa configurazione per portarle.'),
    h('div', { class: 'ctlrow' }, 'Indirizzo del gioco', urlIn));
}

// ---------- GIOCO: tombola / Cervellone / ballo, con i tasti a mano ----------
const GAMES = [...(TOMBOLA_ON ? [['tombola', '🎲 Tombola']] : []), ['cervellone', '🧠 Il Cervellone'], ['ballo', '💃 Ballo']];
const KEY_LABEL = {
  't-attesa': 'Cartelle / attesa', 't-estrazione': 'Estrazione', 't-numero': 'Numero uscito', 't-dispari': '← Dispari',
  't-pari': 'Pari →', 't-pausa': 'Pausa', 't-verifica': 'Verifica cartella', 't-ambo': 'Ambo', 't-terno': 'Terno',
  't-quaterna': 'Quaterna', 't-cinquina': 'Cinquina', 't-tombola': 'TOMBOLA!', 't-tombolino': 'Tombolino', 't-premiazione': 'Premiazione',
};
function manualCue(key) {
  quizCue(key, true);
  quizMoment = key;
  drawGame();
}
function drawGame() {
  const box = $('#gameBox');
  if (!box) return;
  const scene = cfg.scenes[activeScene]?.name;
  const keys = cfg.game === 'tombola' ? TOMBOLA_KEYS.map((k) => [k, KEY_LABEL[k]])
    : cfg.game === 'cervellone' ? MOMENTS.map(([k, l]) => [k, l]) : [];
  box.replaceChildren(
    h('div', { class: 'ctlrow' }, 'Gioco', seg(GAMES, cfg.game, (v) => {
      cfg.game = v;
      if (v === 'ballo' && cfg.quiz.on) { cfg.quiz.on = false; drawQuizStatus(); toast('Luci del gioco spente: vai alla pagina Pista'); }
      persist(); drawGame();
    })),
    h('div', { class: 'now-scene' }, h('small', {}, 'Scena accesa adesso'), h('b', {}, scene || '—')),
    cfg.game === 'ballo'
      ? h('div', {}, h('p', { class: 'hint' }, 'Durante il ballo le luci non seguono nessun gioco: usa la pagina Pista.'),
        h('button', { class: 'btn big', onclick: () => document.querySelector('.tabs button[data-tab=pista]').click() }, '💃 Vai alla Pista'))
      : h('div', {},
        h('h4', { class: 'keys-title' }, cfg.game === 'tombola' ? 'Tasti del tombolone' : 'Tasti del Cervellone',
          h('small', {}, 'per comandare a mano se il collegamento col Mac si stacca')),
        h('div', { class: 'gamekeys' + (cfg.game === 'tombola' ? ' tombola' : '') }, ...keys.map(([k, l]) => h('button', {
          class: 'gkey k-' + k + (k === quizMoment ? ' on' : ''),
          onclick: () => manualCue(k),
        }, l))),
        cfg.game === 'tombola' && h('div', { class: 'ctlrow' },
          toggle('Inverti destra / sinistra (se le teste puntano dalla parte sbagliata)', () => cfg.lrFlip, (v) => (cfg.lrFlip = v)))),
  );
}

// ---------- PISTA: effetti per ballare, a portata di dito ----------
const GENRES = [['disco', 'Discoteca'], ['caraibico', 'Latino'], ['gruppo', 'Balli di gruppo'], ['lenti', 'Lenti'], ['liscio', 'Liscio'], ['giochi', 'Giochi di luce']];
const SPEEDS = [[0.5, 'Metà'], [1, 'Normale'], [2, 'Doppia']];
const SIDES = [['all', 'Tutti'], ['left', 'Solo sinistra'], ['right', 'Solo destra'], ['swap', 'Alterna ogni battuta']];
// coppie di colori: teste col primo, PAR col secondo (un colore guida + un accento)
const PALETTES = [
  ['Blu e bianco', '#2257ff', '#ffffff'], ['Magenta e ambra', '#ff1fa8', '#ffa21f'], ['Rosso e oro', '#ff1a1a', '#ffc23a'],
  ['Ciano e viola', '#18e0ff', '#8a2bff'], ['Verde e bianco', '#19e36b', '#ffffff'], ['Arancio e magenta', '#ff7a14', '#ff1fa8'],
  ['Viola e rosa', '#8a2bff', '#ff6fb5'], ['Caldo', '#ffb46b', '#ff8a2a'],
];
function applyPalette(a, b, name) {
  const snap = engine.snapshot();
  snap.fx = snap.fx.map((f, j) => { const [r, g, bl] = hexToRgb(isHead(j) ? a : b); return { ...f, r, g, b: bl }; });
  engine.apply(snap, Math.min(0.4, cfg.fade));
  toast(seq.on ? `Colori: ${name} (col pilota automatico valgono fino al prossimo cambio scena)` : `Colori: ${name}`);
}
const danceOn = () => seq.on && cfg.seqGroup === cfg.genre;
async function toggleDance() {
  if (danceOn()) { setSeq(false); return; }
  cfg.seqGroup = cfg.genre; drawSeqGroup(); persist();
  if (!beat.on) await toggleMic(true);
  setSeq(true, beat.on);
}

// ---------- SERATA: pochi tasti molto grandi ----------
let serataEdit = false;
function drawSerata() {
  const names = cfg.scenes.map((s) => s.name);
  $('#serataEdit').textContent = serataEdit ? '✓ Fatto' : '✎ Cambia tasti';
  const tiles = cfg.serata.map((name, k) => {
    if (serataEdit) {
      const pick = h('select', {}, ...(names.includes(name) ? [] : [h('option', { value: name, selected: true }, '— scegli —')]),
        ...names.filter((n, j) => shown(cfg.scenes[j])).map((n) => h('option', { value: n, selected: n === name }, n)));
      pick.addEventListener('change', () => { cfg.serata[k] = pick.value; persist(); });
      return h('div', { class: 'skey edit' }, h('small', {}, `Tasto ${k + 1}`), pick);
    }
    const i = names.indexOf(name);
    if (i < 0) return h('div', { class: 'skey empty' }, 'Scena tolta: ✎ Cambia tasti');
    return h('button', { class: 'skey' + (i === activeScene ? ' on' : ''), 'data-i': i,
      style: `--g:linear-gradient(135deg,${sceneColors(cfg.scenes[i].snap).join(',')})`,
      onclick: () => { stopShow(); holdScene(); recall(i); } }, h('span', {}, name));
  });
  const on = danceOn();
  $('#serataKeys').replaceChildren(...tiles, h('button', { class: 'skey auto' + (on ? ' on' : ''), onclick: toggleDance },
    h('span', {}, on ? '■ Ferma automatico' : '🎤 Ballo automatico'),
    h('small', {}, GENRES.find(([g]) => g === cfg.genre)[1]), h('small', { class: 'energy' })));
  drawEnergy();
}
$('#serataEdit').onclick = () => { serataEdit = !serataEdit; drawSerata(); };

function drawPista() {
  const list = cfg.scenes.map((s, i) => [s, i]).filter(([s]) => s.group === cfg.genre);
  const autoOn = seq.on && cfg.seqGroup === cfg.genre;
  $('#pistaGenre').replaceChildren(seg(GENRES, cfg.genre, (v) => { cfg.genre = v; persist(); drawPista(); }));
  $('#pistaScenes').replaceChildren(...(list.length ? list.map(([s, i]) => h('button', {
    class: 'pscene' + (i === activeScene ? ' on' : ''), 'data-i': i,
    style: `--g:linear-gradient(135deg,${sceneColors(s.snap).join(',')})`,
    onclick: () => { stopShow(); holdScene(); recall(i); drawPista(); },
  }, h('span', {}, s.name))) : [h('div', { class: 'empty' }, 'Nessuna scena in questo genere.')]));
  $('#pistaAuto').replaceChildren(
    h('button', { class: 'btn big auto-btn' + (autoOn ? ' on' : ''), onclick: toggleDance }, autoOn ? '■ Ferma automatico' : `▶ Automatico · ${GENRES.find(([g]) => g === cfg.genre)[1]}`),
    h('p', { class: 'hint' }, 'Ascolta la musica col microfono del tablet e cambia scena da sola, restando nel genere scelto. Tocca una scena per tenerla fissa.'),
    h('div', { class: 'ctlrow' }, toggle('Segui l\'energia: scene calme nei momenti calmi, più mosse quando la musica spinge', () => cfg.energy, (v) => { cfg.energy = v; }),
      h('b', { class: 'energy' })),
    h('div', { class: 'ctlrow' }, 'Cambia ogni', seg([[8, '8'], [16, '16'], [32, '32'], [64, '64']], cfg.seqBeats, (v) => { cfg.seqBeats = v; persist(); }), 'battiti'));
  drawEnergy();
  $('#pistaPal').replaceChildren(...PALETTES.map(([name, a, b]) => h('button', {
    class: 'pal', style: `--a:${a};--b:${b}`, onclick: () => applyPalette(a, b, name),
  }, h('i', {}), h('span', {}, name))));
  $('#pistaSide').replaceChildren(seg(SIDES, cfg.side, (v) => { cfg.side = v; }));
  $('#pistaPos').replaceChildren(...(cfg.positions.length
    ? cfg.positions.map((pos) => h('button', { class: 'btn', onclick: () => { goPos(pos); toast(`Teste su "${pos.name}"`); } }, '◎ ' + pos.name))
    : [h('span', { class: 'hint' }, 'Nessuna posizione salvata: si salvano nella pagina Live.')]));
  $('#pistaSpeed').replaceChildren(h('div', { class: 'ctlrow' }, 'Velocità effetti',
    seg(SPEEDS, cfg.speed, (v) => { cfg.speed = engine.speed = v; persist(); })));
  $('#pistaSafe').replaceChildren(...[
    toggle('Zona sicura: le teste restano sulla pista (niente fasci verso tavoli e occhi)', () => cfg.safe.on, (v) => { cfg.safe.on = v; drawPista(); }),
    cfg.safe.on && fader({ label: 'Larghezza zona (destra / sinistra)', min: 10, max: 50, value: Math.round(cfg.safe.pan * 100), fmt: pct,
      oninput: (v) => { cfg.safe.pan = v / 100; persist(); } }),
    cfg.safe.on && fader({ label: 'Profondità zona (avanti / indietro)', min: 10, max: 50, value: Math.round(cfg.safe.tilt * 100), fmt: pct,
      oninput: (v) => { cfg.safe.tilt = v / 100; persist(); } }),
    h('p', { class: 'hint' }, `Lo strobo tenuto premuto si spegne da solo dopo ${STROBE_MAX} secondi.`)].filter(Boolean));
}
document.querySelectorAll('.dropBtn').forEach((b) => b.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  drop = { at: Math.ceil(engine.phase) }; // parte sul prossimo battito
  document.querySelectorAll('.dropBtn').forEach((x) => x.classList.add('on'));
}));

// ---------- ciclo principale ----------
const stage = new Stage($('#stage'), {
  // tocco su un faro nel disegno: lo seleziona
  onPick: (i) => { selected = new Set([i]); drawSel(); syncLive(); },
  onMove: (i, x, y) => { cfg.patch[i].x = x; cfg.patch[i].y = y; },
  onMoveEnd: () => persist(),
});
// ---------- PROVA FARI: uno alla volta, con nome e posizione ----------
const PROVA_COL = [['ROSSO', 1, 0, 0], ['VERDE', 0, 1, 0], ['BLU', 0, 0, 1], ['BIANCO', 1, 1, 1]];
const PROVA_T = 1.2; // secondi per colore
function startProva(i) {
  if (seq.on) setSeq(false);
  stopShow();
  overrides.clear();
  drawTest();
  prova = { i, t: 0, c: 0 };
  drawProva();
}
function stopProva() { if (prova) { prova = null; drawProva(); } }
function drawProva() {
  if (!prova) {
    $('#prova').replaceChildren(h('button', { class: 'btn big', onclick: () => startProva(0) }, '▶ Inizia la prova'),
      h('p', { class: 'hint' }, 'Guarda se si accende il faro giusto, con i colori giusti. Faro sbagliato o spento = controlla indirizzo e cavo. Colori sbagliati = controlla il profilo canali.'));
    return;
  }
  const { i } = prova, p = cfg.patch[i], c = PROVA_COL[prova.c];
  $('#prova').replaceChildren(
    h('div', { class: 'prova-now' }, h('b', {}, p.name), h('span', {}, placeOf(cfg.patch, i)),
      h('small', {}, `faro ${i + 1} di ${N} · indirizzo ${String(p.address).padStart(3, '0')}`),
      h('em', { style: `--c:${rgbToHex(c[1], c[2], c[3])}` }, c[0])),
    h('div', { class: 'row' },
      h('button', { class: 'btn big', disabled: i === 0, onclick: () => startProva(i - 1) }, '◀ Prima'),
      h('button', { class: 'btn big on', onclick: () => (i + 1 < N ? startProva(i + 1) : (stopProva(), toast('Prova finita: tutti i fari controllati'))) }, i + 1 < N ? '✓ Va bene, prossimo ▶' : '✓ Finito'),
      h('button', { class: 'btn big', onclick: stopProva }, '■ Ferma')));
}
// i colori girano sul faro in prova finché non passi al prossimo; gli altri restano spenti
function provaOut(out, dt) {
  if (!prova) return out;
  prova.t += dt;
  const c = Math.floor(prova.t / PROVA_T) % PROVA_COL.length;
  const [label, r, g, b] = PROVA_COL[c];
  if (c !== prova.c) { // aggiorna solo il colore: ridisegnare i tasti farebbe perdere i tocchi
    prova.c = c;
    const em = $('#prova em');
    em.textContent = label;
    em.style.setProperty('--c', rgbToHex(r, g, b));
  }
  return out.map((o, i) => (i === prova.i ? { ...o, pan: 0.5, tilt: 0.5, dim: 1, strobe: 0, r, g, b } : { ...o, dim: 0, strobe: 0 }));
}

function setLayoutEdit(on) {
  stage.editing = on;
  $('#stage').style.touchAction = on ? 'none' : '';
  $('#layoutBtn').textContent = on ? '✓ Fatto' : '✥ Sposta fari';
  $('#layoutBtn').classList.toggle('on', on);
  $('#layoutReset').hidden = !on;
  if (on) toast('Trascina i fari dove sono davvero: in alto = appesi, in basso = a terra');
}
$('#layoutBtn').onclick = () => setLayoutEdit(!stage.editing);
$('#layoutReset').onclick = () => {
  cfg.patch.forEach((p) => { delete p.x; delete p.y; });
  defaultLayout(cfg.patch);
  persist();
};
let last = performance.now();
function step(now) {
  engine.setPositions(cfg.patch.map((p) => p.x));
  const dt = Math.max(0, Math.min(0.25, (now - last) / 1000));
  last = now;

  followBeat(dt);
  drawMicBeat();
  if (seq.on) {
    const step = Math.floor(engine.phase / cfg.seqBeats);
    const since = engine.phase - (seq.at ?? -99);
    // cambio normale, saltato se la scena è appena cambiata per l'energia
    if (step !== seq.last) { seq.last = step; if (since > Math.min(4, cfg.seqBeats) - 0.5) seqNext(); }
    else if (energyTurn && since >= 4 && engine.phase % 1 < 0.2) seqNext();
    $('#seqProg').style.width = ((engine.phase / cfg.seqBeats) % 1) * 100 + '%';
  } else $('#seqProg').style.width = '0';

  const sh = player.tick(dt);
  showBump = sh?.bump || null;
  const cd = $('#countdown');
  const label = sh ? (sh.count ?? sh.text ?? '') : '';
  cd.hidden = !label;
  if (label && cd.textContent !== String(label)) cd.textContent = label;
  cd.classList.toggle('txt', typeof label === 'string' && label.length > 3);

  const out = provaOut(groupOut(bumpOut(sideOut(quizOut(calibOut(engine.tick(dt)), now / 1000)))), dt);
  renderUniverse(universe, cfg.patch, cfg.profiles, out, overrides, now / 1000);
  // trasmetti solo fino all'ultimo canale usato (+ quelli toccati in Test canali)
  universe.size = Math.max(...cfg.patch.map((p, i) => p.address + chCount(i) - 1), ...overrides.keys());
  stage.draw(out, cfg.patch, now / 1000, selected);

  // punti nel pad XY
  engine.fx.forEach((f, i) => {
    const p = pts[i];
    if (!p) return;
    p.style.left = f.pan * 100 + '%';
    p.style.top = (1 - f.tilt) * 100 + '%';
    p.style.background = rgbToHex(f.r, f.g, f.b);
    p.classList.toggle('dim', !selected.has(i));
  });
}
function frame(now) {
  step(now);
  requestAnimationFrame(frame);
}
// finestra nascosta: il browser ferma i fotogrammi, ma le luci devono continuare
everyTick(() => { if (performance.now() - last > 100) step(performance.now()); });

drawSel();
syncLive();
drawScenes();
drawOuts();
drawPatch();
drawProfile();
drawCalib();
drawShows();
drawProva();
drawPositions();
drawLayer();
micUi();
drawQuizMap();
drawQuizHow();
drawGame();
drawPista();
drawSerata();
drawCrea();
$('#appVer').textContent = APP_VERSION;
quizConnect();
updatePill();
autoConnect();
setLocked(cfg.locked);
requestAnimationFrame(frame);

// file salvati nel tablet: l'app si apre anche senza Wi‑Fi e senza Mac
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
