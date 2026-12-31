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

// La tombola (tombola_server.py) usa lo stesso collegamento e manda gioco:'tombola', phase, estratti, vinto, premio.
// chiave, nome, scena predefinita
// Tombolata del 30/12/2026 finita: tombola spenta. Con true torna tutto (scene, tasti, momenti): niente è stato cancellato.
export const TOMBOLA_ON = false;
export const TOMBOLA = [
  ['t-attesa', 'Vendita cartelle', 'Tombola · cartelle'],
  ['t-estrazione', 'Estrazione in corso', 'Tombola · estrazione'],
  ['t-numero', 'Numero uscito / si gioca', 'Tombola · si gioca'],
  ['t-pari', 'In piedi · pari → destra', 'Tombola · pari → destra'],
  ['t-dispari', 'In piedi · dispari ← sinistra', 'Tombola · dispari ← sinistra'],
  ['t-pausa', 'Pausa / scritta', 'Tombola · pausa'],
  ['t-ambo', 'Ambo!', 'Tombola · ambo'],
  ['t-terno', 'Terno!', 'Tombola · terno'],
  ['t-quaterna', 'Quaterna!', 'Tombola · quaterna'],
  ['t-cinquina', 'Cinquina!', 'Tombola · cinquina'],
  ['t-tombola', 'TOMBOLA!', 'Tombola · TOMBOLA!'],
  ['t-tombolino', 'Tombolino!', 'Tombola · tombolino'],
  ['t-verifica', 'Verifica cartella (a mano)', 'Tombola · verifica cartella'],
  ['t-premiazione', 'Premiazione (a mano)', 'Tombola · premiazione'],
];
// tasti a mano della pagina Tombola, nell'ordine della serata
export const TOMBOLA_KEYS = ['t-attesa', 't-estrazione', 't-numero', 't-dispari', 't-pari', 't-pausa', 't-verifica',
  't-ambo', 't-terno', 't-quaterna', 't-cinquina', 't-tombola', 't-tombolino', 't-premiazione'];
const PREMI = ['ambo', 'terno', 'quaterna', 'cinquina', 'tombola', 'tombolino'];
export function tombolaMoment(st) {
  if (st.phase === 'final') {
    // vinto = premio appena assegnato; se manca, è quello prima del prossimo in palio
    const k = PREMI.includes(st.vinto) ? PREMI.indexOf(st.vinto)
      : st.premio ? Math.max(0, PREMI.indexOf(st.premio.toLowerCase()) - 1) : PREMI.length - 1;
    return 't-' + PREMI[k];
  }
  // tombola in piedi: col numero uscito le teste indicano da che parte spostarsi
  if (st.phase === 'reveal' && st.walk && st.ultimo) return st.ultimo % 2 ? 't-dispari' : 't-pari';
  return { lobby: 't-attesa', drum: 't-estrazione', reveal: 't-numero', paused: 't-pausa' }[st.phase] || null;
}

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
