// Scene pronte, divise in gruppi. Si adattano alla patch (quante teste e quanti PAR ci sono).
import { hexToRgb, hsv } from './engine.js';
import { typeOf, mirrorOf } from './fixtures.js';

export const PRESETS_REV = 10;
export const GROUPS = [
  ['tombola', 'Tombola'],
  ['hollywood', 'Hollywood (set stampa)'],
  ['natale', 'Natale'],
  ['colori', 'Colori'],
  ['misti', 'Colori misti'],
  ['giochi', 'Giochi automatici'],
  ['disco', 'Discoteca'],
  ['caraibico', 'Caraibico'],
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

    // --- Hollywood: pensate per il set con la stampa (barre oro, PAR rossi, teste a fascio) ---
    s('Red carpet', 'hollywood', byType(C.caldo, C.rosso), {
      bars: oro, pos: (side) => [0.5 + side * 0.35, 0.7] }),
    s('Notte degli Oscar', 'hollywood', byType(oro, C.rosso), {
      bars: oro, move: { type: 'fan', size: 0.5, rate: 0.25 }, color: { type: 'breathe', rate: 0.5 } }),
    s('Prima del film', 'hollywood', byType(C.bianco, C.rosso), {
      bars: C.ambra, move: { type: 'random', size: 0.5, rate: 0.5 } }),
    s('Hollywood Christmas', 'hollywood', ({ head, k }) => (head ? [C.rosso, abete][k % 2] : C.rosso), {
      bars: oro, move: { type: 'circle', size: 0.4, rate: 0.5 }, color: { type: 'alternate', rate: 1 } }),
    s('Paparazzi', 'hollywood', byType(C.bianco, C.rosso), {
      bars: C.bianco, move: { type: 'random', size: 0.7, rate: 1 }, color: { type: 'flash', rate: 2 } }),
    s('Insegna luminosa', 'hollywood', ({ head }) => (head ? [oro, 0] : [C.rosso, 0.6]), {
      bars: oro }),
    s('Lento da film', 'hollywood', byType([C.magenta, 0.6], [C.rosso, 0.7]), {
      bars: [C.ambra, 0.7], move: { type: 'circle', size: 0.25, rate: 0.12 } }),

    // cena con le luci della sala accese: PAR pieni e colori saturi sulla struttura (sennò non si vedono),
    // teste spente (niente fasci negli occhi a tavola)
    s('Discorso', 'hollywood', ({ head, k, n }) => (head ? [C.caldo, k === 0 || k === n - 1 ? 0.8 : 0] : C.ambra), {
      bars: oro, pos: (side) => [0.5 - side * 0.25, 0.62] }),
    s('Cena · antipasti', 'hollywood', ({ head, k }) => (head ? [oro, 0] : k % 2 ? C.rosso : oro), {
      bars: oro }),
    s('Cena · primi', 'hollywood', ({ head, k }) => (head ? [oro, 0] : k % 2 ? oro : C.rosso), {
      bars: C.rosso }),
    // giochi in sala: PAR e barre chiari e fissi per vedere chi gioca, le teste colorate si muovono piano
    s('Giochi', 'hollywood', ({ head, k }) => (head ? [[C.rosso, C.ambra, C.magenta, abete][k % 4], 0.8] : C.caldo), {
      bars: oro, move: { type: 'circle', size: 0.35, rate: 0.5 } }),
    s('Onda dorata', 'hollywood', ({ head }) => (head ? [oro, 0.8] : oro), { bars: oro, color: { type: 'wave', rate: 1 } }),
    s('Onda di Natale', 'natale', cycle(C.rosso, abete), { bars: C.rosso, color: { type: 'wave', rate: 1 } }),
    s('Onda arcobaleno', 'disco', one(C.bianco), { color: { type: 'rainbow', rate: 2 }, move: { type: 'circle', size: 0.3, rate: 1 } }),
    s('Dolce', 'hollywood', ({ head, k }) => (head ? [oro, 0] : k % 2 ? C.viola : C.rosa), {
      bars: C.rosa }),

    // --- Natale ---
    s('Natale classico', 'natale', cycle(C.rosso, abete, C.caldo)),
    s('Albero', 'natale', byType(abete, oro), { color: { type: 'breathe', rate: 0.5 } }),
    s('Lucine', 'natale', cycle(C.rosso, abete, oro, C.azzurro), {
      color: { type: 'chase', rate: 2 } }),
    s('Neve', 'natale', ({ head }) => (head ? C.bianco : C.azzurro), {
      move: { type: 'random', size: 0.3, rate: 0.25 }, color: { type: 'breathe', rate: 0.5 } }),
    s('Bastoncino di zucchero', 'natale', alt(C.rosso, C.bianco), {
      move: { type: 'pan', size: 0.4, rate: 0.5 }, color: { type: 'alternate', rate: 1 } }),
    s('Stella cometa', 'natale', ({ head }) => (head ? oro : C.blu), {
      move: { type: 'circle', size: 0.5, rate: 0.25 } }),
    s('Camino', 'natale', ({ k }) => [[C.rosso, C.arancio, C.ambra][k % 3], 0.75], {
      color: { type: 'breathe', rate: 1 } }),
    s('Babbo Natale', 'natale', byType(C.rosso, C.bianco), {
      move: { type: 'eight', size: 0.4, rate: 0.5 } }),
    s('Festa di Natale', 'natale', cycle(C.rosso, abete, oro), {
      move: { type: 'circle', size: 0.5, rate: 1 }, color: { type: 'alternate', rate: 1 } }),
    s('Mezzanotte', 'natale', one(oro), {
      move: { type: 'fan', size: 0.8, rate: 1 }, color: { type: 'flash', rate: 1 } }),
    s('Notte santa', 'natale', ({ head }) => [head ? C.caldo : C.blu, 0.5], {
      color: { type: 'breathe', rate: 0.25 } }),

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
