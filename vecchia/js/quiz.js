// Collegamento con Il Cervellone (il quiz sul Mac): riceve le fasi del gioco e le trasforma in "momenti" per le luci.
// Funziona quando questa app è aperta dal server del Cervellone (http://…:3000/luci/).

export const MOMENTS = [
  // chiave, nome, scena predefinita, fasi del gioco
  ['attesa', 'Attesa / iscrizioni', 'Quiz · attesa', ['lobby']],
  ['manche', 'Presentazione manche', 'Quiz · manche', ['intro']],
  ['domanda', 'Domanda in corso', 'Quiz · domanda', ['ready', 'running', 'collect']],
  ['prenotazione', 'Prenotazione / pausa', 'Quiz · prenotazione', ['paused']],
  ['risposta', 'Risposta svelata', 'Quiz · risposta', ['reveal']],
  ['classifica', 'Classifica', 'Quiz · classifica', ['board']],
  ['rullo', 'Rullo di tamburi', 'Quiz · rullo di tamburi', ['drum']],
  ['vincitore', 'Vincitore finale', 'Quiz · vincitore', ['final']],
];
export const momentOf = (phase) => MOMENTS.find((m) => m[3].includes(phase))?.[0] || null;

export class QuizLink {
  constructor() {
    this.es = null;
    this.url = '';
    this.status = 'off'; // off | connecting | ok | error
    this.state = null;
    this.at = 0; // quando è arrivato l'ultimo stato (performance.now)
    this.onState = () => {};
    this.onStatus = () => {};
  }
  connect(base) {
    this.close();
    this.url = base;
    if (!base) return;
    this._set('connecting');
    try {
      this.es = new EventSource(base.replace(/\/$/, '') + '/events?role=luci');
    } catch { this._set('error'); return; }
    this.es.onopen = () => this._set('ok');
    this.es.onerror = () => this._set(this.es?.readyState === 2 ? 'error' : 'connecting');
    this.es.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.type !== 'state' || !m.state) return;
      this.state = m.state;
      this.at = performance.now();
      this._set('ok');
      this.onState(m.state);
    };
  }
  close() {
    this.es?.close();
    this.es = null;
    this._set('off');
  }
  // secondi che mancano alla fine della domanda (stimati tra un aggiornamento e l'altro)
  remaining() {
    const s = this.state;
    if (!s || s.phase !== 'running' || typeof s.remaining !== 'number') return null;
    return s.remaining - (performance.now() - this.at) / 1000;
  }
  _set(st) {
    if (st === this.status) return;
    this.status = st;
    this.onStatus(st);
  }
}
