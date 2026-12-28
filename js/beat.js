// Tempo automatico dalla musica: ascolta il microfono del tablet e ricava BPM e posizione del battito.
// Non guarda solo la cassa (i microfoni dei tablet i bassi li sentono poco) e non dipende dal volume:
// misura gli "attacchi" su tutte le frequenze e cerca ogni quanto si ripetono.

const HZ = 50; // campioni al secondo della curva degli attacchi
const LEN = HZ * 8; // memoria: 8 secondi
const BANDS = [60, 120, 200, 320, 500, 800, 1300, 2100, 3400, 5500];
const MIN_BPM = 70, MAX_BPM = 170;
const MIN_CONF = 0.16; // sotto: non c'è un ritmo chiaro (silenzio, voci, brusio)

// Parte di solo calcolo: riceve i livelli (dB) delle bande e restituisce il tempo.
export class TempoTracker {
  constructor() { this.env = []; this.prev = []; this.t0 = null; this.acc = 0; this.n = 0; }

  push(ms, db) {
    // attacco = quanto sale il suono rispetto a ~50 ms fa (in dB: uguale a volume alto o basso)
    const old = this.prev[0];
    let flux = 0;
    if (old) db.forEach((v, i) => { flux += Math.min(20, Math.max(0, v - old[i] - 1)) * (i < 3 ? 1.5 : 1); });
    this.prev.push(db);
    if (this.prev.length > 3) this.prev.shift();
    // curva a passo costante, anche se il tablet a volte ritarda
    if (this.t0 === null) this.t0 = ms;
    this.acc += flux; this.n++;
    const val = this.acc / this.n;
    if (ms - this.t0 > 1000) { this.env = []; this.t0 = ms; } // buco lungo: si riparte
    let wrote = false;
    while (ms - this.t0 >= 1000 / HZ) { this.env.push(val); this.t0 += 1000 / HZ; wrote = true; }
    if (wrote) { this.acc = 0; this.n = 0; }
    while (this.env.length > LEN) this.env.shift();
    return flux;
  }

  // -> { bpm, conf, ago } (ago = battiti passati dall'ultimo colpo) oppure null
  estimate() {
    const N = this.env.length;
    if (N < HZ * 4) return null;
    const mean = this.env.reduce((a, b) => a + b, 0) / N;
    const raw = this.env.map((v) => v - mean);
    const x = raw.map((v, i) => 0.25 * (raw[i - 1] ?? v) + 0.5 * v + 0.25 * (raw[i + 1] ?? v));
    let e0 = 0;
    for (const v of x) e0 += v * v;
    e0 /= N;
    if (e0 < 1e-6) return null;
    const maxLag = Math.min(N - HZ, Math.ceil((4 * 60 * HZ) / MIN_BPM) + 1);
    const ac = new Float32Array(maxLag + 1);
    for (let l = 1; l <= maxLag; l++) {
      let s = 0;
      for (let i = l; i < N; i++) s += x[i] * x[i - l];
      ac[l] = s / (N - l) / e0;
    }
    let best = null;
    for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm += 0.5) {
      const p = (60 * HZ) / bpm;
      let s = 0, k = 0;
      for (let m = 1; m <= 4; m++) { // il ritmo deve ripetersi dopo 1, 2, 3 e 4 battiti
        const q = m * p, i = Math.floor(q);
        if (i + 1 > maxLag) break;
        s += ac[i] + (ac[i + 1] - ac[i]) * (q - i); k++;
      }
      if (!k) continue;
      const conf = s / k;
      const score = conf * Math.exp(-0.5 * (Math.log2(bpm / 118) / 0.7) ** 2); // tra doppio e metà, preferisce il ballabile
      if (!best || score > best.score) best = { bpm, conf, score };
    }
    if (!best || best.conf < MIN_CONF) return null;
    // dove cade il battito: lo spostamento che raccoglie più attacchi
    const p = (60 * HZ) / best.bpm;
    let ago = 0, top = -Infinity;
    for (let o = 0; o < p; o += 0.5) {
      let s = 0, w = 1;
      for (let q = N - 1 - o; q >= 1; q -= p) { const i = Math.floor(q); s += w * (x[i] + ((x[i + 1] ?? x[i]) - x[i]) * (q - i)); w *= 0.9; }
      if (s > top) { top = s; ago = o; }
    }
    return { bpm: best.bpm, conf: best.conf, ago: ago / p };
  }
}

// Quanto spinge la canzone rispetto a sé stessa: 'calma' | 'media' | 'forte'.
// Confronta il volume degli ultimi secondi con quello dell'ultimo minuto: non conta quanto è alto l'impianto.
export class EnergyTracker {
  constructor() { this.level = 'media'; this.fast = this.slow = null; this.age = 0; this.held = 0; this.ms = null; }
  push(ms, db) {
    const dt = this.ms === null ? 0 : Math.min(0.25, (ms - this.ms) / 1000);
    this.ms = ms;
    const loud = 10 * Math.log10(db.reduce((s, v) => s + 10 ** (v / 10), 0));
    if (loud < -90) return this.level; // silenzio tra una canzone e l'altra: non conta
    if (this.fast === null) this.fast = this.slow = loud;
    this.age += dt; this.held += dt;
    this.fast += (loud - this.fast) * (1 - Math.exp(-dt / 1.5));
    this.slow += (loud - this.slow) * (1 - Math.exp(-dt / Math.min(40, 3 + this.age)));
    const d = this.fast - this.slow, was = this.level;
    if (this.age < 8 || this.held < (d > 2 ? 0.5 : 4)) return this.level; // quando riparte forte, subito
    // per uscire da un livello serve meno che per entrarci: così non va avanti e indietro
    if (d < -3.5) this.level = 'calma';
    else if (d > 2) this.level = 'forte';
    else if ((was === 'calma' && d > -2) || (was === 'forte' && d < 1)) this.level = 'media';
    if (this.level !== was) this.held = 0;
    return this.level;
  }
}

export class BeatDetector {
  constructor() {
    this.on = false;
    this.locked = false; // true = ha trovato il ritmo
    this.onTempo = () => {}; // (bpm, ago) mentre il ritmo è riconosciuto
    this.onState = () => {}; // quando trova o perde il ritmo
    this.energy = 'media';
    this.onEnergy = () => {}; // (livello, livello di prima)
  }

  static supported() {
    return !!navigator.mediaDevices?.getUserMedia && !!(window.AudioContext || window.webkitAudioContext);
  }

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.an = this.ctx.createAnalyser();
    this.an.fftSize = 2048;
    this.an.smoothingTimeConstant = 0;
    this.ctx.createMediaStreamSource(this.stream).connect(this.an);
    this.spec = new Float32Array(this.an.frequencyBinCount);
    const hz = this.ctx.sampleRate / this.an.fftSize;
    this.edges = BANDS.slice(1).map((f, i) => [Math.max(1, Math.round(BANDS[i] / hz)), Math.max(2, Math.round(f / hz))]);
    this.tr = new TempoTracker();
    this.en = new EnergyTracker();
    this.energy = 'media';
    this.last = 0;
    this.lastOk = 0;
    this.cand = null;
    this.locked = false;
    this.on = true;
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); // alcuni tablet lo aprono in pausa
    this._tick();
  }

  stop() {
    this.on = false;
    this.locked = false;
    clearTimeout(this.timer);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close().catch(() => {});
  }

  _tick() {
    if (!this.on) return;
    const now = performance.now();
    this.an.getFloatFrequencyData(this.spec);
    const db = this.edges.map(([a, b]) => {
      let s = 1e-11; // -110 dB: silenzio
      for (let i = a; i < b; i++) s += 10 ** (this.spec[i] / 10);
      return 10 * Math.log10(s);
    });
    this.tr.push(now, db);
    const was = this.energy;
    this.energy = this.en.push(now, db);
    if (this.energy !== was) this.onEnergy(this.energy, was);
    if (now - this.last > 500) {
      this.last = now;
      const r = this.tr.estimate();
      // vale solo se due stime di fila sono d'accordo
      if (r && this.cand && Math.abs(r.bpm - this.cand) < 4) {
        this.lastOk = now;
        if (!this.locked) { this.locked = true; this.onState(); }
        this.onTempo(r.bpm, r.ago);
      } else if (this.locked && now - this.lastOk > 5000) { this.locked = false; this.onState(); }
      this.cand = r?.bpm ?? null;
    }
    this.timer = setTimeout(() => this._tick(), 16);
  }
}
