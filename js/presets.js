// Scene pronte, divise in gruppi. Si adattano alla patch (quante teste e quanti PAR ci sono).
import { hexToRgb, hsv, MOVE_FX, COLOR_FX } from './engine.js?v=2812-2100';
import { typeOf, mirrorOf } from './fixtures.js?v=2812-2100';

export const PRESETS_REV = 11;
export const GROUPS = [
  ['tombola', 'Tombola'],
  ['colori', 'Colori'],
  ['misti', 'Colori misti'],
  ['giochi', 'Giochi automatici'],
  ['disco', 'Discoteca'],
  ['caraibico', 'Latino / caraibico'],
  ['gruppo', 'Balli di gruppo'],
  ['lenti', 'Balli lenti'],
  ['liscio', 'Liscio'],
  ['momenti', 'Momenti della festa'],
  ['quiz', 'Quiz (Il Cervellone)'],
  ['mie', 'Le mie scene'],
];

const C = {
  rosso: '#ff0000', arancio: '#ff4a00', ambra: '#ff9a00', giallo: '#ffe600', lime: '#7dff00',
  verde: '#00ff2a', acqua: '#00ffa0', ciano: '#00e5ff', azzurro: '#0077ff', blu: '#1500ff',
  viola: '#7a00ff', magenta: '#ff00e1', rosa: '#ff2a6d', caldo: '#ffb070', bianco: '#ffffff',
};

const STILL = { type: 'none', size: 0.4, rate: 1, spread: true };
const FIXED = { type: 'none', rate: 1, spread: true };

// colorOf(info) -> hex | [hex, dim]; info = { i, head, k, n } (k = posizione tra i fari dello stesso tipo)
function scene(patch, name, group, colorOf, opts = {}) {
  // le barre copiano i PAR (vedi mirrorOf): qui si calcolano solo teste e PAR
  const heads = patch.filter((p) => typeOf(p) === 'head').length;
  const pars = patch.filter((p) => typeOf(p) === 'par').length;
  const mirror = mirrorOf(patch);
  let kh = 0, kp = 0;
  const fx = patch.map((p, i) => {
    if (typeOf(p) === 'bar') return null;
    const head = typeOf(p) === 'head';
    const k = head ? kh++ : kp++;
    const n = head ? heads : pars;
    let c = colorOf({ i, head, k, n, all: heads + pars });
    let dim = 1;
    if (Array.isArray(c)) [c, dim] = c;
    const [r, g, b] = hexToRgb(c);
    const side = n > 1 ? k / (n - 1) - 0.5 : 0;
    const pos = opts.pos ? opts.pos(side, k) : [0.5 + side * 0.2, 0.62];
    return { pan: pos[0], tilt: pos[1], dim, strobe: opts.strobe || 0, r, g, b };
  });
  // opts.bars: colore proprio per le barre (hex o [hex, dim]); altrimenti copiano i PAR
  if (opts.bars) fx.forEach((f, i) => {
    if (f) return;
    let [c, dim] = Array.isArray(opts.bars) ? opts.bars : [opts.bars, 1];
    const [r, g, b] = hexToRgb(c);
    fx[i] = { pan: 0.5, tilt: 0.5, dim, strobe: 0, r, g, b };
  });
  fx.forEach((f, i) => { if (!f) fx[i] = { ...(fx[mirror[i]] || { pan: 0.5, tilt: 0.5, dim: 1, strobe: 0, r: 1, g: 1, b: 1 }) }; });
  return {
    name, group, preset: true,
    snap: { fx, move: { ...STILL, ...opts.move }, color: { ...FIXED, ...opts.color }, master: 1 },
  };
}

const alt = (a, b) => ({ k }) => (k % 2 ? b : a);
const cycle = (...cs) => ({ k }) => cs[k % cs.length];
const byType = (headCol, parCol) => ({ head }) => (head ? headCol : parCol);
const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');

export function buildPresets(patch) {
  const s = (...a) => scene(patch, ...a);
  const one = (c) => () => c;
  const oro = '#ffa020', abete = '#00c020';
  // teste ferme e uguali in tutta la giocata: a ogni numero cambia solo la luce, i motori non corrono 90 volte
  const tav = (side) => [0.5 + side * 0.3, 0.72];
  return [
    // --- Tombola: PAR chiari per leggere le cartelle, teste basse; a ogni premio la festa cresce ---
    s('Tombola · cartelle', 'tombola', ({ head, k }) => (head ? [k % 2 ? abete : C.rosso, 0.6] : oro), {
      move: { type: 'circle', size: 0.25, rate: 0.25 } }),
    s('Tombola · si gioca', 'tombola', ({ head }) => (head ? [oro, 0.25] : C.caldo), { pos: tav }),
    s('Tombola · estrazione', 'tombola', ({ head }) => (head ? [oro, 0.6] : C.rosso), {
      pos: tav, color: { type: 'chase', rate: 4 } }),
    s('Tombola · verifica cartella', 'tombola', ({ head }) => (head ? [C.bianco, 0.5] : C.azzurro), {
      pos: tav, color: { type: 'breathe', rate: 0.5, spread: false } }),
    s('Tombola · pausa', 'tombola', ({ head, k }) => (head ? [C.viola, 0.4] : k % 2 ? C.rosa : C.ambra), {
      move: { type: 'random', size: 0.25, rate: 0.25 } }),
    s('Tombola · ambo', 'tombola', byType(C.verde, C.lime), {
      move: { type: 'pan', size: 0.3, rate: 1 }, color: { type: 'alternate', rate: 1 } }),
    s('Tombola · terno', 'tombola', byType(C.ciano, C.azzurro), {
      move: { type: 'fan', size: 0.4, rate: 1 }, color: { type: 'alternate', rate: 1 } }),
    s('Tombola · quaterna', 'tombola', byType(C.magenta, C.viola), {
      move: { type: 'eight', size: 0.45, rate: 1 }, color: { type: 'wave', rate: 2 } }),
    s('Tombola · cinquina', 'tombola', byType(oro, C.rosso), {
      move: { type: 'circle', size: 0.55, rate: 1 }, color: { type: 'chase', rate: 2 } }),
    s('Tombola · TOMBOLA!', 'tombola', cycle(C.rosso, oro, abete, C.magenta), {
      move: { type: 'circle', size: 0.7, rate: 1 }, color: { type: 'rainbow', rate: 4 } }),
    s('Tombola · tombolino', 'tombola', cycle(C.rosa, C.ciano, C.ambra), {
      move: { type: 'random', size: 0.5, rate: 1 }, color: { type: 'rainbow', rate: 1 } }),
    s('Tombola · premiazione', 'tombola', byType(C.bianco, oro), { pos: () => [0.5, 0.5] }),
    // tombola in piedi: le teste indicano da che parte spostarsi (se è al contrario: "Inverti destra/sinistra")
    s('Tombola · pari → destra', 'tombola', ({ head }) => (head ? C.verde : [C.verde, 0.8]), {
      pos: (side) => [0.8 + side * 0.08, 0.6] }),
    s('Tombola · dispari ← sinistra', 'tombola', ({ head }) => (head ? C.azzurro : [C.azzurro, 0.8]), {
      pos: (side) => [0.2 + side * 0.08, 0.6] }),

    s('Onda arcobaleno', 'disco', one(C.bianco), { color: { type: 'rainbow', rate: 2 }, move: { type: 'circle', size: 0.3, rate: 1 } }),

    // --- tutti dello stesso colore ---
    s('Rosso', 'colori', one(C.rosso)),
    s('Arancio', 'colori', one(C.arancio)),
    s('Ambra', 'colori', one(C.ambra)),
    s('Giallo', 'colori', one(C.giallo)),
    s('Verde', 'colori', one(C.verde)),
    s('Acqua', 'colori', one(C.acqua)),
    s('Ciano', 'colori', one(C.ciano)),
    s('Blu', 'colori', one(C.blu)),
    s('Viola', 'colori', one(C.viola)),
    s('Magenta', 'colori', one(C.magenta)),
    s('Rosa', 'colori', one(C.rosa)),
    s('Bianco caldo', 'colori', one(C.caldo)),
    s('Bianco', 'colori', one(C.bianco)),

    // --- combinazioni ---
    s('Rosso e blu', 'misti', alt(C.rosso, C.blu)),
    s('Fuoco', 'misti', cycle(C.rosso, C.arancio, C.ambra)),
    s('Ghiaccio', 'misti', cycle(C.blu, C.ciano, C.bianco)),
    s('Tramonto', 'misti', byType(C.magenta, C.arancio)),
    s('Neon', 'misti', alt(C.magenta, C.ciano)),
    s('Italia', 'misti', cycle(C.verde, C.bianco, C.rosso)),
    s('Foresta', 'misti', cycle(C.verde, C.lime, C.acqua)),
    s('Mare', 'misti', byType(C.ciano, C.blu)),
    s('Lounge', 'misti', byType(C.viola, C.ambra)),
    s('Teste bianche · PAR blu', 'misti', byType(C.bianco, C.blu)),
    s('Teste rosse · PAR viola', 'misti', byType(C.rosso, C.viola)),
    s('Arcobaleno fermo', 'misti', ({ i, all }) => hex(...hsv(i / all))),

    // --- effetti automatici a tempo ---
    s('Festa arcobaleno', 'giochi', one(C.bianco), {
      move: { type: 'circle', size: 0.5, rate: 0.5 }, color: { type: 'rainbow', rate: 1 } }),
    s('Discoteca', 'giochi', one(C.bianco), {
      move: { type: 'random', size: 0.7, rate: 1 }, color: { type: 'random', rate: 1 } }),
    s('Rincorsa rossa', 'giochi', one(C.rosso), {
      move: { type: 'fan', size: 0.6, rate: 0.5 }, color: { type: 'chase', rate: 2 } }),
    s('Alterna blu e magenta', 'giochi', alt(C.blu, C.magenta), {
      move: { type: 'tilt', size: 0.4, rate: 0.5 }, color: { type: 'alternate', rate: 1 } }),
    s('Respiro lento', 'giochi', cycle(C.viola, C.azzurro), {
      move: { type: 'eight', size: 0.3, rate: 0.25 }, color: { type: 'breathe', rate: 0.5 } }),
    s('Flash a tempo', 'giochi', one(C.bianco), {
      move: { type: 'pan', size: 0.5, rate: 1 }, color: { type: 'flash', rate: 1 } }),
    s('Onda di fuoco', 'giochi', cycle(C.rosso, C.arancio, C.ambra), {
      move: { type: 'tilt', size: 0.5, rate: 1 }, color: { type: 'breathe', rate: 1 } }),
    s('Otto neon', 'giochi', alt(C.magenta, C.ciano), {
      move: { type: 'eight', size: 0.6, rate: 0.5 } }),
    s('Strobo bianco', 'giochi', one(C.bianco), { strobe: 0.6 }),
    s('Strobo colori', 'giochi', one(C.bianco), { strobe: 0.4, color: { type: 'random', rate: 2 } }),

    // --- discoteca: veloce, tanti cambi a tempo ---
    s('Disco party', 'disco', one(C.bianco), {
      move: { type: 'random', size: 0.8, rate: 1 }, color: { type: 'random', rate: 1 } }),
    s('Disco fever', 'disco', one(C.bianco), {
      move: { type: 'circle', size: 0.6, rate: 1 }, color: { type: 'rainbow', rate: 2 } }),
    s('Laser verde', 'disco', alt(C.verde, C.lime), {
      move: { type: 'fan', size: 0.9, rate: 1 }, color: { type: 'alternate', rate: 2 } }),
    s('Techno strobo', 'disco', one(C.bianco), {
      strobe: 0.7, move: { type: 'tilt', size: 0.6, rate: 2 } }),
    s('House blu', 'disco', cycle(C.blu, C.ciano), {
      move: { type: 'eight', size: 0.5, rate: 0.5 }, color: { type: 'breathe', rate: 1 } }),
    s('Cassa dritta', 'disco', alt(C.magenta, C.ciano), {
      move: { type: 'pan', size: 0.6, rate: 1 }, color: { type: 'flash', rate: 1 } }),
    s('Rave', 'disco', one(C.bianco), {
      move: { type: 'random', size: 1, rate: 2 }, color: { type: 'random', rate: 2 } }),
    s('Anni 80', 'disco', cycle(C.magenta, C.ciano, C.giallo), {
      move: { type: 'circle', size: 0.4, rate: 0.5 }, color: { type: 'chase', rate: 1 } }),

    // --- discoteca, effetti nuovi: due colori per scena (un colore guida + un accento), movimenti da club ---
    s('Ballyhoo', 'disco', byType(C.bianco, C.blu), {
      move: { type: 'ballyhoo', size: 0.7, rate: 1 }, color: { type: 'pingpong', rate: 1 } }),
    s('Ola blu e bianco', 'disco', byType(C.bianco, C.blu), {
      move: { type: 'ola', size: 0.6, rate: 1 }, color: { type: 'wave', rate: 1 } }),
    s('Laser finto', 'disco', byType(C.ciano, C.blu), {
      move: { type: 'cross', size: 0.9, rate: 2 }, color: { type: 'sides', rate: 1 } }),
    s('Fulmini', 'disco', byType(C.azzurro, C.blu), {
      move: { type: 'random', size: 0.5, rate: 0.5 }, color: { type: 'lightning', rate: 1 } }),
    s('Spazzata viola', 'disco', byType(C.bianco, C.viola), {
      move: { type: 'sweep', size: 0.8, rate: 1 }, color: { type: 'chase', rate: 2 } }),
    s('Battito rosso', 'disco', byType(C.rosso, C.magenta), {
      move: { type: 'cancan', size: 0.5, rate: 1 }, color: { type: 'heartbeat', rate: 1 } }),
    s('Spirale', 'disco', alt(C.magenta, C.ciano), {
      move: { type: 'spiral', size: 0.7, rate: 1 }, color: { type: 'rainbow', rate: 0.5 } }),
    s('Mani in alto', 'disco', byType(C.bianco, C.ambra), {
      move: { type: 'ola', size: 0.9, rate: 2 }, color: { type: 'flash', rate: 1 } }),

    // --- caraibico: colori caldi e tropicali, movimento morbido a ritmo ---
    s('Salsa', 'caraibico', cycle(C.rosso, C.arancio, C.giallo), {
      move: { type: 'circle', size: 0.4, rate: 0.5 }, color: { type: 'alternate', rate: 1 } }),
    s('Bachata', 'caraibico', byType(C.magenta, C.ambra), {
      move: { type: 'eight', size: 0.3, rate: 0.25 }, color: { type: 'breathe', rate: 0.5 } }),
    s('Merengue', 'caraibico', cycle(C.giallo, C.verde, C.arancio), {
      move: { type: 'pan', size: 0.5, rate: 1 }, color: { type: 'chase', rate: 1 } }),
    s('Reggaeton', 'caraibico', alt(C.magenta, C.viola), {
      move: { type: 'tilt', size: 0.5, rate: 1 }, color: { type: 'flash', rate: 1 } }),
    s('Kizomba', 'caraibico', byType(C.rosso, C.viola), {
      move: { type: 'eight', size: 0.2, rate: 0.25 }, color: { type: 'breathe', rate: 0.25 } }),
    s('Tropicale', 'caraibico', cycle(C.verde, C.giallo, C.ciano, C.arancio), {
      move: { type: 'random', size: 0.4, rate: 0.5 }, color: { type: 'random', rate: 0.5 } }),
    s('Cuba', 'caraibico', cycle(C.rosso, C.bianco, C.azzurro), {
      move: { type: 'circle', size: 0.3, rate: 0.5 } }),
    s('Tramonto caraibico', 'caraibico', cycle(C.arancio, C.magenta, C.ambra), {
      color: { type: 'breathe', rate: 0.25 } }),

    s('Reggaeton colpi', 'caraibico', byType(C.magenta, C.viola), {
      move: { type: 'cancan', size: 0.4, rate: 1 }, color: { type: 'heartbeat', rate: 1 } }),
    s('Onda tropicale', 'caraibico', cycle(C.arancio, C.magenta, C.ambra), {
      move: { type: 'ola', size: 0.4, rate: 0.5 }, color: { type: 'wave', rate: 1 } }),
    s('Salsa ballyhoo', 'caraibico', byType(C.ambra, C.rosso), {
      move: { type: 'ballyhoo', size: 0.45, rate: 0.5 }, color: { type: 'pingpong', rate: 1 } }),

    // --- balli di gruppo: pista ben illuminata (si vedono i passi), colori allegri, cambi di lato ---
    s('Pista illuminata', 'gruppo', ({ head }) => (head ? C.caldo : C.ambra), { pos: (side) => [0.5 + side * 0.2, 0.5] }),
    s('Cambio di lato', 'gruppo', byType(C.caldo, C.magenta), {
      move: { type: 'sweep', size: 0.5, rate: 0.5 }, color: { type: 'sides', rate: 1 } }),
    s('Onda arcobaleno di gruppo', 'gruppo', ({ head }) => (head ? C.caldo : C.bianco), {
      move: { type: 'circle', size: 0.25, rate: 0.5 }, color: { type: 'rainbow', rate: 1 } }),
    s('Ping-pong allegro', 'gruppo', cycle(C.giallo, C.magenta, C.ciano, C.arancio), {
      move: { type: 'pan', size: 0.3, rate: 0.5 }, color: { type: 'pingpong', rate: 1 } }),
    s('Ola di gruppo', 'gruppo', byType(C.caldo, C.ambra), {
      move: { type: 'ola', size: 0.4, rate: 0.5 }, color: { type: 'wave', rate: 0.5 } }),
    s('Festa di paese', 'gruppo', cycle(C.rosso, C.giallo, C.verde, C.azzurro), {
      move: { type: 'ballyhoo', size: 0.35, rate: 0.5 }, color: { type: 'alternate', rate: 1 } }),

    // --- balli lenti: luci basse e calde, quasi ferme ---
    s('Lento romantico', 'lenti', () => [C.rosa, 0.7], {
      move: { type: 'eight', size: 0.15, rate: 0.125 }, color: { type: 'breathe', rate: 0.25 } }),
    s('Candele', 'lenti', ({ k }) => [[C.ambra, C.caldo, C.arancio][k % 3], 0.6], {
      color: { type: 'breathe', rate: 0.5 } }),
    s('Rosso passione', 'lenti', () => [C.rosso, 0.7], {
      move: { type: 'circle', size: 0.1, rate: 0.125 } }),
    s('Luna blu', 'lenti', ({ head }) => [head ? C.azzurro : C.blu, 0.6], {
      move: { type: 'tilt', size: 0.1, rate: 0.125 } }),
    s('Viola soft', 'lenti', ({ k }) => [k % 2 ? C.magenta : C.viola, 0.6], {
      color: { type: 'breathe', rate: 0.25 } }),
    s('Primo ballo', 'lenti', ({ head }) => [head ? C.caldo : C.rosa, 0.8], {
      pos: (side) => [0.5 - side * 0.25, 0.62] }),
    s('Occhio di bue', 'lenti', ({ head }) => [head ? C.caldo : C.rosa, head ? 0.85 : 0.35], { pos: () => [0.5, 0.5] }),
    s('Stelle', 'lenti', () => [C.bianco, 0.5], {
      move: { type: 'random', size: 0.2, rate: 0.125 }, color: { type: 'breathe', rate: 0.5 } }),

    // --- liscio: valzer, tango, polka, mazurka ---
    s('Valzer', 'liscio', cycle(C.caldo, C.ambra, C.rosa), {
      move: { type: 'circle', size: 0.4, rate: 0.75 }, color: { type: 'breathe', rate: 0.75 } }),
    s('Tango', 'liscio', alt(C.rosso, C.caldo), {
      move: { type: 'pan', size: 0.3, rate: 0.5 }, color: { type: 'alternate', rate: 0.5 } }),
    s('Polka', 'liscio', cycle(C.rosso, C.giallo, C.verde, C.blu), {
      move: { type: 'tilt', size: 0.3, rate: 1 }, color: { type: 'chase', rate: 2 } }),
    s('Mazurka', 'liscio', alt(C.ambra, C.rosa), {
      move: { type: 'eight', size: 0.3, rate: 0.5 } }),
    s('Sala da ballo', 'liscio', one(C.caldo)),

    // --- momenti della serata ---
    s('Entrata', 'momenti', one(C.bianco), {
      move: { type: 'pan', size: 0.7, rate: 0.5 }, color: { type: 'flash', rate: 1 } }),
    s('Taglio torta', 'momenti', ({ head }) => (head ? C.bianco : C.caldo), {
      pos: (side) => [0.5 - side * 0.25, 0.62] }),
    s('Brindisi', 'momenti', cycle(C.ambra, C.caldo), { color: { type: 'breathe', rate: 0.5 } }),
    s('Auguri!', 'momenti', one(C.bianco), {
      move: { type: 'circle', size: 0.6, rate: 1 }, color: { type: 'rainbow', rate: 2 } }),
    s('Fine serata', 'momenti', () => [C.azzurro, 0.3], { color: { type: 'breathe', rate: 0.25 } }),
    s('Luce di servizio', 'momenti', one(C.bianco), { pos: () => [0.5, 0.75] }),

    // --- Quiz (Il Cervellone): luci basse e lontane dallo schermo quando c'è da leggere ---
    s('Quiz · attesa', 'quiz', ({ head }) => [head ? C.viola : C.blu, 0.45], {
      move: { type: 'random', size: 0.25, rate: 0.25 }, color: { type: 'breathe', rate: 0.25 } }),
    s('Quiz · manche', 'quiz', cycle(C.magenta, C.ciano, C.ambra), {
      move: { type: 'circle', size: 0.6, rate: 1 }, color: { type: 'rainbow', rate: 1 } }),
    s('Quiz · domanda', 'quiz', ({ head }) => [head ? C.azzurro : C.viola, head ? 0.35 : 0.3], {
      pos: (side) => [0.5 + side * 0.3, 0.72] }),
    s('Quiz · prenotazione', 'quiz', ({ head }) => [head ? C.bianco : C.rosso, head ? 0.6 : 0.35], {
      pos: () => [0.5, 0.72], color: { type: 'breathe', rate: 1, spread: false } }),
    s('Quiz · risposta', 'quiz', ({ head }) => [head ? C.caldo : C.ambra, 0.55], {
      pos: (side) => [0.5 + side * 0.3, 0.72] }),
    s('Quiz · classifica', 'quiz', cycle(C.ambra, C.blu), {
      move: { type: 'fan', size: 0.5, rate: 0.5 }, color: { type: 'alternate', rate: 1 } }),
    s('Quiz · rullo di tamburi', 'quiz', one(C.rosso), {
      move: { type: 'random', size: 0.4, rate: 2 }, color: { type: 'chase', rate: 4 } }),
    s('Quiz · vincitore', 'quiz', cycle(C.ambra, C.magenta, C.ciano, C.verde), {
      move: { type: 'circle', size: 0.7, rate: 1 }, color: { type: 'rainbow', rate: 2 } }),
  ];
}

// ---------- scene create in automatico ----------
// Per ogni genere: colori, movimenti ed effetti che ci stanno bene. Mai strobo, flash o fulmini.
const PAL = {
  'Blu e bianco': [C.blu, C.bianco], 'Magenta e ciano': [C.magenta, C.ciano], 'Verde e blu': [C.verde, C.blu], 'Viola e ambra': [C.viola, C.ambra],
  'Rosso e blu': [C.rosso, C.blu], 'Rosa e azzurro': [C.rosa, C.azzurro], 'Lime e viola': [C.lime, C.viola], 'Magenta, ciano e giallo': [C.magenta, C.ciano, C.giallo],
  'Rosso e giallo': [C.rosso, C.giallo], 'Arancio e magenta': [C.arancio, C.magenta], 'Verde e giallo': [C.verde, C.giallo], 'Acqua e arancio': [C.acqua, C.arancio],
  'Rosso, bianco e verde': [C.rosso, C.bianco, C.verde], 'Ambra e rosa': [C.ambra, C.rosa], 'Caldo e ambra': [C.caldo, C.ambra],
  'Rosa e viola': [C.rosa, C.viola], 'Blu e viola': [C.blu, C.viola], 'Rosso e caldo': [C.rosso, C.caldo], 'Azzurro e bianco': [C.azzurro, C.bianco],
};
const FORTI = ['Blu e bianco', 'Magenta e ciano', 'Verde e blu', 'Viola e ambra', 'Rosso e blu', 'Rosa e azzurro', 'Lime e viola', 'Magenta, ciano e giallo'];
const CALDI = ['Rosso e giallo', 'Arancio e magenta', 'Verde e giallo', 'Acqua e arancio', 'Ambra e rosa', 'Lime e viola'];
const DOLCI = ['Caldo e ambra', 'Rosa e viola', 'Blu e viola', 'Rosso e caldo', 'Azzurro e bianco', 'Ambra e rosa'];
const STYLES = {
  disco: { pal: FORTI, move: ['circle', 'eight', 'fan', 'random', 'ballyhoo', 'ola', 'cancan', 'sweep', 'cross', 'spiral'], size: [0.5, 0.9], mr: [0.5, 1, 1],
    color: ['rainbow', 'chase', 'alternate', 'wave', 'pingpong', 'sides', 'heartbeat', 'random'], cr: [1, 1, 2] },
  caraibico: { pal: CALDI, move: ['circle', 'eight', 'pan', 'ola', 'fan', 'spiral'], size: [0.35, 0.65], mr: [0.5, 1], color: ['wave', 'alternate', 'pingpong', 'sides', 'none'], cr: [0.5, 1] },
  gruppo: { pal: [...FORTI, ...CALDI, 'Rosso, bianco e verde'], move: ['pan', 'tilt', 'ola', 'cancan', 'sweep', 'cross'], size: [0.4, 0.7], mr: [0.5, 1], color: ['alternate', 'sides', 'wave', 'chase', 'pingpong'], cr: [1] },
  lenti: { pal: DOLCI, move: ['circle', 'eight', 'pan', 'none'], size: [0.12, 0.3], mr: [0.25], color: ['breathe', 'wave', 'none'], cr: [0.25, 0.5] },
  liscio: { pal: [...DOLCI, 'Verde e giallo'], move: ['circle', 'eight', 'pan', 'fan'], size: [0.2, 0.4], mr: [0.25, 0.5], color: ['wave', 'breathe', 'none'], cr: [0.5] },
  giochi: { pal: [...FORTI, ...CALDI], move: ['fan', 'cross', 'ola', 'sweep', 'spiral', 'cancan'], size: [0.5, 0.9], mr: [0.5, 1], color: ['chase', 'pingpong', 'sides', 'wave', 'rainbow'], cr: [1, 2] },
};
export function randomScene(patch, group, prev) {
  const st = STYLES[group] || STYLES.disco;
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const other = (a, old) => pick(a.length > 1 ? a.filter((x) => x !== old) : a); // sempre diversa da quella di prima
  const pal = other(st.pal, prev?.gen?.pal), move = other(st.move, prev?.snap.move.type), color = other(st.color, prev?.snap.color.type);
  const cs = PAL[pal];
  // colori alternati tra i fari, oppure un colore alle teste e uno ai PAR
  const colorOf = Math.random() < 0.5 ? cycle(...cs) : ({ head, k }) => (head ? cs[0] : cs[1 + (k % (cs.length - 1))]);
  const size = Math.round((st.size[0] + Math.random() * (st.size[1] - st.size[0])) * 20) / 20;
  const open = pick([0.2, 0.2, 0.3, -0.2]); // teste aperte a ventaglio o incrociate
  const mn = MOVE_FX.find(([v]) => v === move)[1], cn = COLOR_FX.find(([v]) => v === color)[1];
  const s = scene(patch, `${['rainbow', 'random'].includes(color) ? cn : pal} · ${mn}`, group, colorOf,
    { pos: (side) => [0.5 + side * open, 0.62], move: { type: move, size, rate: pick(st.mr) }, color: { type: color, rate: pick(st.cr) } });
  delete s.preset; // è una scena tua: gli aggiornamenti dell'app non la toccano
  return { ...s, gen: { pal }, info: `${pal} · movimento: ${mn} · effetto: ${cn}` };
}
