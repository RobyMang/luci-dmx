// Motore: stato del "programmer" (valori base dei fari), effetti a tempo di BPM, dissolvenze,
// e traduzione finale in canali DMX.

export const MOVE_FX = [
  ['none', 'Fermo'],
  ['circle', 'Cerchio'],
  ['eight', 'Otto'],
  ['tilt', 'Su / giù'],
  ['pan', 'Destra / sinistra'],
  ['fan', 'Ventaglio'],
  ['random', 'Casuale'],
];

export const COLOR_FX = [
  ['none', 'Fisso'],
  ['rainbow', 'Arcobaleno'],
  ['chase', 'Rincorsa'],
  ['alternate', 'Alterna'],
  ['wave', 'Onda'],
  ['breathe', 'Respiro'],
  ['flash', 'Flash a tempo'],
  ['random', 'Colori casuali'],
];

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, k) => a + (b - a) * k;
const TAU = Math.PI * 2;
const KEYS = ['pan', 'tilt', 'dim', 'strobe', 'r', 'g', 'b'];

export function hsv(h, s = 1, v = 1) {
  h = ((h % 1) + 1) % 1;
  const i = Math.floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
}

export function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map((v) => Math.round(clamp01(v) * 255).toString(16).padStart(2, '0')).join('');
}

// pseudo-casuale deterministico (stesso risultato a ogni frame per lo stesso battito)
function rand(seed) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export class Engine {
  // moves[i] = true se il faro i è una testa mobile (i PAR ignorano pan/tilt e gli effetti di movimento)
  constructor(n, moves = Array(n).fill(true), mirror = []) {
    this.n = n;
    this.mirror = mirror; // mirror[i] = faro da copiare se la scena non ha un valore per i
    this.moves = moves;
    let k = 0;
    this.mi = moves.map((m) => (m ? k++ : -1)); // indice tra le sole teste
    this.mn = k;
    this.fx = Array.from({ length: n }, () => ({ pan: 0.5, tilt: 0.5, dim: 1, strobe: 0, r: 1, g: 1, b: 1 }));
    this.master = 1;
    this.blackout = false;
    this.bpm = 120;
    this.phase = 0; // battiti trascorsi
    this.move = { type: 'none', size: 0.4, rate: 1, spread: true };
    this.color = { type: 'none', rate: 1, spread: true };
    this.trans = null;
    this.out = [];
    this.xs = null; // posizione sul palco da sinistra (0) a destra (1): onde e rincorse vanno in quel verso
  }

  setPositions(xs) {
    const lo = Math.min(...xs), hi = Math.max(...xs);
    this.xs = xs.map((x) => (hi > lo ? (x - lo) / (hi - lo) : 0));
    const order = xs.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
    this.rank = [];
    order.forEach(([, i], k) => (this.rank[i] = k));
  }

  snapshot() {
    return {
      fx: this.fx.map((f) => ({ ...f })),
      move: { ...this.move },
      color: { ...this.color },
      master: this.master,
    };
  }

  // Applica una scena, con dissolvenza dei valori base (secondi).
  apply(snap, fade = 0) {
    this.move = { ...this.move, ...snap.move };
    this.color = { ...this.color, ...snap.color };
    if (typeof snap.master === 'number') this.master = snap.master;
    const target = this.fx.map((f, i) => ({ ...f, ...(snap.fx?.[i] || snap.fx?.[this.mirror[i]] || {}) }));
    // out0 = luce che si vede adesso: la dissolvenza parte da lì, così anche gli effetti (rincorse, onde,
    // movimenti) entrano sfumando invece di scattare
    if (fade > 0) this.trans = { from: this.fx.map((f) => ({ ...f })), to: target, out0: this.out.map((o) => ({ ...o })), t: 0, dur: fade };
    else { this.fx = target; this.trans = null; }
  }

  tick(dt) {
    this.phase += (dt * this.bpm) / 60;
    let mix = null;
    if (this.trans) {
      const tr = this.trans;
      tr.t += dt;
      const k = Math.min(1, tr.t / tr.dur);
      const e = k * k * (3 - 2 * k);
      this.fx = tr.from.map((a, i) => {
        const o = {};
        for (const key of KEYS) o[key] = lerp(a[key], tr.to[i][key], e);
        return o;
      });
      if (k >= 1) this.trans = null;
      else if (tr.out0.length === this.n) mix = { tr, e };
    }
    this.out = mix
      ? mix.tr.to.map((f, i) => this._mix(mix.tr.out0[i], this._compute(f, i), mix.e))
      : this.fx.map((f, i) => this._compute(f, i));
    return this.out;
  }

  _mix(a, b, e) {
    const o = {};
    for (const key of KEYS) o[key] = lerp(a[key], b[key], e);
    o.strobe = b.strobe; // lo strobo non si sfuma: passerebbe da lampi lentissimi
    if (this.blackout) o.dim = 0;
    // un faro spento prende subito il colore nuovo (niente lampo del colore vecchio mentre si accende)
    const c = a.dim < 0.02 ? b : b.dim < 0.02 ? a : o;
    o.r = c.r; o.g = c.g; o.b = c.b;
    return o;
  }

  _compute(f, i) {
    const n = this.n;
    let { pan, tilt, dim, strobe, r, g, b } = f;
    let dimMul = 1;

    const m = this.move;
    if (m.type !== 'none' && this.moves[i]) {
      const mn = this.mn;
      const j = this.mi[i]; // posizione tra le sole teste mobili
      const off = m.spread ? j / mn : 0;
      const p = (this.phase * m.rate) / 4 + off; // 1 giro per battuta (4 battiti) a velocità ×1
      const th = TAU * p;
      const A = m.size * 0.5;
      switch (m.type) {
        case 'circle': pan += A * 0.5 * Math.cos(th); tilt += A * Math.sin(th); break;
        case 'eight': pan += A * 0.5 * Math.sin(th); tilt += A * 0.5 * Math.sin(2 * th); break;
        case 'tilt': tilt += A * Math.sin(th); break;
        case 'pan': pan += A * 0.5 * Math.sin(th); break;
        case 'fan': {
          const side = mn > 1 ? j / (mn - 1) - 0.5 : 0;
          pan += A * side * (0.5 + 0.5 * Math.sin(TAU * ((this.phase * m.rate) / 4)));
          break;
        }
        case 'random': {
          const s = j * 7.31;
          pan += A * 0.5 * (Math.sin(th * 0.61 + s) * 0.6 + Math.sin(th * 1.37 + s * 2) * 0.4);
          tilt += A * (Math.sin(th * 0.83 + s * 3) * 0.6 + Math.sin(th * 1.71 + s) * 0.4);
          break;
        }
      }
    }

    const c = this.color;
    if (c.type !== 'none') {
      const beat = this.phase * c.rate;
      const x = this.xs ? this.xs[i] : i / n;
      const off = c.spread ? x : 0;
      switch (c.type) {
        case 'rainbow': [r, g, b] = hsv(beat / 8 + off); break;
        case 'chase': dimMul = Math.floor(beat) % n === (this.rank ? this.rank[i] : i) ? 1 : 0; break;
        // l'onda attraversa il palco da sinistra a destra in 2 battiti
        case 'wave': dimMul = 0.12 + 0.88 * (0.5 + 0.5 * Math.cos(TAU * (beat / 2 - x * 0.9))) ** 2; break;
        case 'alternate': dimMul = (Math.floor(beat) + i) % 2 === 0 ? 1 : 0; break;
        case 'breathe': dimMul = 0.5 - 0.5 * Math.cos(TAU * (beat / 2 + (c.spread ? off : 0))); break;
        case 'flash': dimMul = Math.exp(-(beat % 1) * 5); break;
        case 'random': [r, g, b] = hsv(rand(Math.floor(beat) * 13 + (c.spread ? i : 0))); break;
      }
    }

    return {
      pan: clamp01(pan),
      tilt: clamp01(tilt),
      dim: this.blackout ? 0 : clamp01(dim * dimMul * this.master),
      strobe: clamp01(strobe),
      r: clamp01(r), g: clamp01(g), b: clamp01(b),
    };
  }
}

// Strobo: da 1 a 12 lampi al secondo; luce accesa per il 35% di ogni lampo.
export const strobeHz = (s) => 1 + s * 11;
export function strobeOff(s, t) {
  return s > 0.01 && (t * strobeHz(s)) % 1 > 0.35;
}

// Traduce i valori calcolati nei 512 canali dell'universo.
// profiles = { head: {...}, par: {...} }; t = secondi (per lo strobo simulato).
export function renderUniverse(u, patch, profiles, out, overrides, t = 0) {
  u.data.fill(0, 1);
  patch.forEach((fx, i) => {
    const o = out[i];
    const profile = profiles[fx.type] || profiles.head;
    if (!o || !profile) return;
    const hasDimmer = profile.channels.some((c) => c.role === 'dimmer');
    // calibrazione: spostamento che fa puntare il "centro" di ogni testa allo stesso punto della pista
    const lp = clamp01(o.pan + (fx.panOff || 0)), lt = clamp01(o.tilt + (fx.tiltOff || 0));
    const pan = fx.invertPan ? 1 - lp : lp;
    const tilt = fx.invertTilt ? 1 - lt : lt;
    const p16 = Math.round(pan * 65535), t16 = Math.round(tilt * 65535);
    // Nelle mini teste Wash il canale "dimmer" a metà corsa fa lo strobo (135-239 circa): lo usiamo solo
    // tutto aperto o chiuso, e la luminosità la facciamo coi colori. Così le mezze luci non lampeggiano.
    const gate = fx.type === 'head';
    let k = hasDimmer && !gate ? 1 : o.dim; // senza canale dimmer (o testa), scaliamo i colori
    // Strobo fatto da noi (accendiamo/spegniamo dimmer e colori): funziona su qualunque faro,
    // anche se il suo canale strobo ha valori diversi, ed è sincronizzato tra teste e PAR.
    const off = strobeOff(o.strobe, t);
    if (off) k = 0;
    profile.channels.forEach((c, idx) => {
      let v = c.def;
      switch (c.role) {
        case 'pan': v = p16 >> 8; break;
        case 'panFine': v = p16 & 255; break;
        case 'tilt': v = t16 >> 8; break;
        case 'tiltFine': v = t16 & 255; break;
        case 'dimmer': v = off ? 0 : gate ? (o.dim > 0.002 ? 255 : 0) : o.dim * 255; break;
        case 'strobe': v = c.def; break;
        case 'red': v = o.r * k * 255; break;
        case 'green': v = o.g * k * 255; break;
        case 'blue': v = o.b * k * 255; break;
        case 'white': v = Math.min(o.r, o.g, o.b) * k * 255; break;
      }
      u.set(fx.address + idx, v);
    });
  });
  for (const [ch, v] of overrides) u.set(ch, v);
}
