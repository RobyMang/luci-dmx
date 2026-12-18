// Spettacoli: sequenze già preparate che partono con un tasto (conto alla rovescia, torta, brindisi…).
// Ogni passo dura `dur` secondi e può: richiamare una scena per nome (con dissolvenza `fade`),
// accendere un "tasto" (flash / strobe / black) per `bumpFor` secondi, mostrare un numero grande (`count`)
// o una scritta (`text`). L'ultimo passo resta acceso finché non cambi scena.

const countdown = (from) => Array.from({ length: from }, (_, k) => ({
  dur: 1, count: from - k, bump: 'flash', bumpFor: 0.22,
}));

export const SHOWS = [
  {
    id: 'countdown', icon: '🕛', name: 'Conto alla rovescia', note: '10 secondi, poi festa',
    steps: [
      { dur: 1.2, scene: 'Luna blu', fade: 1 },
      ...countdown(10),
      { dur: 2.5, text: 'AUGURI!', bump: 'strobe', bumpFor: 2.5, scene: 'Auguri!', fade: 0 },
      { dur: 0, scene: 'Auguri!', fade: 0 },
    ],
  },
  {
    id: 'torta', icon: '🎂', name: 'Taglio torta', note: 'buio, poi luce calda al centro',
    steps: [
      { dur: 1.5, bump: 'black', bumpFor: 1.5 },
      { dur: 0, scene: 'Taglio torta', fade: 2.5, text: '🎂' },
    ],
  },
  {
    id: 'brindisi', icon: '🥂', name: 'Brindisi', note: 'luce soffusa, flash al "cin cin"',
    steps: [
      { dur: 4, scene: 'Candele', fade: 2 },
      { dur: 1, text: 'CIN CIN!', bump: 'flash', bumpFor: 0.4 },
      { dur: 0, scene: 'Brindisi', fade: 1 },
    ],
  },
  {
    id: 'entrata', icon: '✨', name: 'Entrata', note: 'buio, poi occhi di bue',
    steps: [
      { dur: 2, bump: 'black', bumpFor: 2 },
      { dur: 0, scene: 'Entrata', fade: 1 },
    ],
  },
  {
    id: 'finale', icon: '🎆', name: 'Gran finale', note: 'strobo e arcobaleno, poi saluti',
    steps: [
      { dur: 6, scene: 'Festa arcobaleno', fade: 0 },
      { dur: 2.5, bump: 'strobe', bumpFor: 2.5 },
      { dur: 0, scene: 'Fine serata', fade: 3 },
    ],
  },
];

// Esecuzione: tick(dt) restituisce cosa fare in questo istante.
export class ShowPlayer {
  constructor({ recallByName, onEnd }) {
    this.recallByName = recallByName;
    this.onEnd = onEnd;
    this.show = null;
  }
  get running() { return !!this.show; }
  start(show) { this.show = show; this.i = -1; this.t = 0; this._next(); }
  stop() { if (this.show) { this.show = null; this.onEnd?.(); } }
  _next() {
    this.i++;
    this.t = 0;
    const st = this.show.steps[this.i];
    if (!st) return this.stop();
    if (st.scene) this.recallByName(st.scene, st.fade ?? 1);
    if (!st.dur) this.stop(); // ultimo passo: resta acceso
  }
  // -> { bump, count, text } per il fotogramma attuale
  tick(dt) {
    if (!this.show) return null;
    const st = this.show.steps[this.i];
    this.t += dt;
    const res = { bump: st.bump && this.t < (st.bumpFor ?? st.dur) ? st.bump : null, count: st.count, text: st.text };
    if (this.t >= st.dur) this._next();
    return res;
  }
}
