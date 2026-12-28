// Uscita DMX512: universo + driver per il cavo DSD TECH SH-RS09C (chip FTDI, tipo "Open DMX").
// Open DMX = il computer genera tutto il segnale: BREAK, poi start code 0 + 512 canali a 250000 baud 8N2.

import { sleep } from './clock.js?v=2812-1900';
export { sleep };

// Ogni byte DMX dura 44µs. Mandiamo solo i canali usati dai fari (non tutti i 512):
// il frame è più corto, sta tutto nel buffer del chip e non viene mai troncato dal BREAK successivo
// (un frame troncato sfasa i canali -> lampeggi).
const BYTE_MS = 0.044;
const FRAME_MS = 30; // ~33 aggiornamenti al secondo
// Il chip FT232R tiene in coda fino a ~256 byte (+64 del pacchetto USB) dopo che l'invio USB è finito:
// aspettiamo che li abbia trasmessi tutti, più un margine, prima del BREAK successivo.
const drainMs = (len) => Math.min(len, 320) * BYTE_MS + 4;

export class Universe {
  constructor() {
    this.data = new Uint8Array(513); // [0] = start code (sempre 0), [1..512] = canali
    this.size = 512; // quanti canali trasmettere (l'app lo imposta all'ultimo canale usato)
  }
  frame() {
    const n = Math.max(24, Math.min(512, this.size));
    return this.data.slice(0, n + 1);
  }
  set(ch, v) {
    if (ch >= 1 && ch <= 512) this.data[ch] = Math.max(0, Math.min(255, Math.round(v)));
  }
  get(ch) {
    return this.data[ch] ?? 0;
  }
  clear() {
    this.data.fill(0);
  }
}

class BaseOutput {
  constructor(universe) {
    this.u = universe;
    this.running = false;
    this.fps = 0;
    this.error = null;
    this.onchange = () => {};
    this._frames = 0;
    this._fpsTimer = null;
  }
  _startFps() {
    this._fpsTimer = setInterval(() => {
      this.fps = this._frames;
      this._frames = 0;
      this.onchange();
    }, 1000);
  }
  async _loop(sendFrame) {
    while (this.running) {
      const t0 = performance.now();
      try {
        await sendFrame(this.u.frame());
        this._frames++;
      } catch (e) {
        this.error = e.message || String(e);
        this.running = false;
        this.onchange();
        break;
      }
      const wait = FRAME_MS - (performance.now() - t0);
      if (wait > 0) await sleep(wait);
    }
  }
  _stopFps() {
    clearInterval(this._fpsTimer);
    this.fps = 0;
  }
}

// Computer (Windows / Mac) con Chrome o Edge: Web Serial sulla porta COM / usbserial del cavo.
export class WebSerialOutput extends BaseOutput {
  static supported() {
    return 'serial' in navigator;
  }
  get label() {
    return 'USB (computer)';
  }
  // porta già autorizzata in passato (nessuna finestra di scelta)
  static async known() {
    return (await navigator.serial.getPorts())[0] || null;
  }
  async connect(port) {
    this.port = port || (await navigator.serial.requestPort());
    await this.port.open({ baudRate: 250000, dataBits: 8, stopBits: 2, parity: 'none', bufferSize: 1024 });
    this.writer = this.port.writable.getWriter();
    this.running = true;
    this.error = null;
    this._startFps();
    this.onchange();
    this._loop(async (frame) => {
      await this.port.setSignals({ break: true });
      await sleep(1); // BREAK (min 88µs)
      await this.port.setSignals({ break: false }); // MAB
      await this.writer.write(frame);
      await sleep(drainMs(frame.length));
    });
  }
  async disconnect() {
    this.running = false;
    this._stopFps();
    await sleep(FRAME_MS + 10);
    try { this.writer?.releaseLock(); } catch {}
    try { await this.port?.close(); } catch {}
    this.onchange();
  }
}

// Tablet Android con Chrome: WebUSB, parliamo direttamente col chip FTDI (FT232R).
const FTDI = {
  RESET: 0x00, SET_FLOW: 0x02, SET_BAUD: 0x03, SET_DATA: 0x04, SET_LATENCY: 0x09,
  DATA_8N2: 0x0008 | (2 << 11), // 8 bit, nessuna parità, 2 stop bit
  BREAK_ON: 1 << 14,
};

export class WebUsbFtdiOutput extends BaseOutput {
  static supported() {
    return 'usb' in navigator;
  }
  get label() {
    return 'USB (tablet)';
  }
  async _ctl(request, value, index = 0) {
    const r = await this.dev.controlTransferOut({ requestType: 'vendor', recipient: 'device', request, value, index });
    if (r.status !== 'ok') throw new Error('Il cavo non risponde (' + r.status + ')');
  }
  // cavo già autorizzato in passato (nessuna finestra di scelta)
  static async known() {
    return (await navigator.usb.getDevices()).find((d) => d.vendorId === 0x0403) || null;
  }
  async connect(device) {
    this.dev = device || (await navigator.usb.requestDevice({ filters: [{ vendorId: 0x0403 }] }));
    if (this.dev.opened) { try { await this.dev.close(); } catch {} }
    await this.dev.open();
    if (this.dev.configuration === null) await this.dev.selectConfiguration(1);
    await this.dev.claimInterface(0);
    const alt = this.dev.configuration.interfaces[0].alternate;
    this.ep = alt.endpoints.find((e) => e.direction === 'out' && e.type === 'bulk')?.endpointNumber ?? 2;
    await this._ctl(FTDI.RESET, 0); // reset
    await this._ctl(FTDI.RESET, 1); // svuota RX
    await this._ctl(FTDI.RESET, 2); // svuota TX
    await this._ctl(FTDI.SET_BAUD, 12, 0); // 3 MHz / 12 = 250000 baud
    await this._ctl(FTDI.SET_DATA, FTDI.DATA_8N2);
    await this._ctl(FTDI.SET_FLOW, 0);
    await this._ctl(FTDI.SET_LATENCY, 2);
    this.running = true;
    this.error = null;
    this._startFps();
    this.onchange();
    this._loop(async (frame) => {
      // I comandi del BREAK partono tutti insieme, in fila: se il tablet si impunta (cambio scena, disegno)
      // la linea non resta mai bloccata a metà, che per i fari è "segnale perso" -> lampo.
      // BREAK_ON due volte: garantisce la durata minima anche se i comandi passano molto ravvicinati.
      await Promise.all([
        this._ctl(FTDI.SET_DATA, FTDI.DATA_8N2 | FTDI.BREAK_ON),
        this._ctl(FTDI.SET_DATA, FTDI.DATA_8N2 | FTDI.BREAK_ON),
        this._ctl(FTDI.SET_DATA, FTDI.DATA_8N2),
      ]);
      const r = await this.dev.transferOut(this.ep, frame);
      if (r.status !== 'ok') throw new Error('Invio fallito (' + r.status + ')');
      await sleep(drainMs(frame.length)); // lascia che il chip finisca di trasmettere prima del prossimo BREAK
    });
  }
  async disconnect() {
    this.running = false;
    this._stopFps();
    await sleep(FRAME_MS + 10);
    try { await this.dev?.close(); } catch {}
    this.onchange();
  }
}
