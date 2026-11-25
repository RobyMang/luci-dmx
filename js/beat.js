// Tempo automatico dalla musica: ascolta il microfono del tablet, trova i colpi di cassa
// e ricava i BPM. Funziona meglio con la musica a volume da festa e il tablet non in tasca.

export class BeatDetector {
  constructor() {
    this.on = false;
    this.onBeat = () => {}; // chiamata a ogni colpo rilevato
    this.onTempo = () => {}; // chiamata quando il tempo stimato è affidabile (bpm)
    this.level = 0; // 0..1, livello dei bassi (per il misuratore)
  }

  static supported() {
    return !!navigator.mediaDevices?.getUserMedia && !!(window.AudioContext || window.webkitAudioContext);
  }

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const src = this.ctx.createMediaStreamSource(this.stream);
    // solo i bassi (cassa): sotto i 150 Hz
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 150;
    this.an = this.ctx.createAnalyser();
    this.an.fftSize = 1024;
    src.connect(lp).connect(this.an);
    this.buf = new Float32Array(this.an.fftSize);
    this.hist = []; // energia recente
    this.onsets = []; // tempi dei colpi (ms)
    this.lastBeat = 0;
    this.on = true;
    this._tick();
  }

  stop() {
    this.on = false;
    clearTimeout(this.timer);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close().catch(() => {});
    this.level = 0;
  }

  _tick() {
    if (!this.on) return;
    this.an.getFloatTimeDomainData(this.buf);
    let e = 0;
    for (const v of this.buf) e += v * v;
    e = Math.sqrt(e / this.buf.length);
    const now = performance.now();

    // soglia adattiva: media + 1,4 deviazioni dell'ultimo secondo circa
    this.hist.push(e);
    if (this.hist.length > 60) this.hist.shift();
    const mean = this.hist.reduce((a, b) => a + b, 0) / this.hist.length;
    const sd = Math.sqrt(this.hist.reduce((a, b) => a + (b - mean) ** 2, 0) / this.hist.length);
    const peak = Math.max(...this.hist, 1e-4);
    this.level = Math.min(1, e / peak);

    if (e > mean + 1.4 * sd && e > 0.01 && now - this.lastBeat > 280) {
      this.lastBeat = now;
      this.onsets.push(now);
      this.onsets = this.onsets.filter((t) => now - t < 8000);
      this.onBeat();
      this._estimate();
    }
    this.timer = setTimeout(() => this._tick(), 16);
  }

  // BPM dagli intervalli tra i colpi: riportati tra 80 e 160 e votati
  _estimate() {
    const t = this.onsets;
    if (t.length < 6) return;
    const votes = new Map();
    for (let i = 1; i < t.length; i++) {
      for (let j = i - 1; j >= Math.max(0, i - 4); j--) {
        let bpm = 60000 / (t[i] - t[j]);
        if (bpm < 40 || bpm > 400) continue;
        while (bpm < 80) bpm *= 2;
        while (bpm > 160) bpm /= 2;
        const key = Math.round(bpm);
        for (const k of [key - 1, key, key + 1]) votes.set(k, (votes.get(k) || 0) + (k === key ? 2 : 1));
      }
    }
    let best = 0, score = 0, total = 0;
    for (const [k, v] of votes) { total += v; if (v > score) { score = v; best = k; } }
    if (best && score / total > 0.12) this.onTempo(best);
  }
}
