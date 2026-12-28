// Simulatore grafico: vista frontale della sala.
// Ogni faro sta dove l'hai messo tu (patch.x / patch.y, da 0 a 1):
// nella metà alta è "appeso" (luce verso il basso), nella metà bassa è "a terra" (luce verso l'alto).
import { strobeOff } from './engine.js?v=2812-1930';
import { typeOf } from './fixtures.js?v=2812-1930';

const MX = 28, MT = 26, MB = 40; // margini (px)

// Schema definitivo (foto del set "Hollywood Christmas Night"), struttura 3x3 m della stampa:
// barra alta, da sinistra: Testa 1 · Barra 2 (orizzontale) · PAR 2 · PAR 3 · Barra 3 (orizzontale) · Testa 4
// montanti: Barra 1 e Barra 4 in verticale · tavolo: Testa 2 e Testa 3 · treppiedi: PAR 1 e PAR 4 dentro la lycra.
const PLAN = {
  head: [[0.18, 0.08], [0.33, 0.62], [0.67, 0.62], [0.82, 0.08]],
  par: [[0.1, 0.92], [0.45, 0.08], [0.55, 0.08], [0.9, 0.92]],
  bar: [[0.2, 0.4], [0.32, 0.13], [0.68, 0.13], [0.8, 0.4]],
};
export function defaultLayout(patch) {
  const count = {}, seen = {};
  for (const p of patch) count[typeOf(p)] = (count[typeOf(p)] || 0) + 1;
  for (const p of patch) {
    const t = typeOf(p);
    const k = (seen[t] = (seen[t] ?? -1) + 1);
    const plan = count[t] === PLAN[t]?.length ? PLAN[t][k] : null;
    if (typeof p.x !== 'number') p.x = plan ? plan[0] : (k + 0.5) / count[t];
    if (typeof p.y !== 'number') p.y = plan ? plan[1] : t === 'head' ? 0.85 : t === 'bar' ? 0.95 : 0.08;
  }
}

export const isHung = (p) => p.y < 0.5;

export class Stage {
  // cb: { onPick(i) tocco su un faro, onMove(i, x, y) durante il trascinamento, onMoveEnd() }
  constructor(canvas, cb = {}) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.cb = cb;
    this.editing = false;
    this.hits = [];
    this.drag = null;
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    canvas.addEventListener('pointerdown', (e) => this._down(e));
    canvas.addEventListener('pointermove', (e) => this._move(e));
    ['pointerup', 'pointercancel'].forEach((ev) => canvas.addEventListener(ev, () => this._up()));
  }

  resize() {
    const r = this.c.getBoundingClientRect();
    const d = window.devicePixelRatio || 1;
    this.w = r.width;
    this.h = r.height;
    this.c.width = Math.max(1, r.width * d);
    this.c.height = Math.max(1, r.height * d);
    this.ctx.setTransform(d, 0, 0, d, 0, 0);
  }

  // coordinate 0..1 <-> pixel
  px(p) { return [MX + p.x * (this.w - 2 * MX), MT + p.y * (this.h - MT - MB)]; }
  _norm(x, y) {
    return [
      Math.max(0, Math.min(1, (x - MX) / (this.w - 2 * MX))),
      Math.max(0, Math.min(1, (y - MT) / (this.h - MT - MB))),
    ];
  }
  _pos(e) {
    const r = this.c.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  _hit(x, y) {
    let best = null, bd = 34 * 34;
    for (const hh of this.hits) {
      const d = (hh.x - x) ** 2 + (hh.y - y) ** 2;
      if (d < bd) { bd = d; best = hh; }
    }
    return best;
  }
  _down(e) {
    const [x, y] = this._pos(e);
    const hit = this._hit(x, y);
    if (!hit) return;
    if (!this.editing) { this.cb.onPick?.(hit.i); return; }
    this.c.setPointerCapture(e.pointerId);
    this.drag = { i: hit.i, dx: hit.x - x, dy: hit.y - y };
    e.preventDefault();
  }
  _move(e) {
    if (!this.drag) return;
    const [x, y] = this._pos(e);
    const [nx, ny] = this._norm(x + this.drag.dx, y + this.drag.dy);
    this.cb.onMove?.(this.drag.i, nx, ny);
  }
  _up() {
    if (!this.drag) return;
    this.drag = null;
    this.cb.onMoveEnd?.();
  }

  static visible(o, t) {
    return !o || !strobeOff(o.strobe, t);
  }

  draw(out, patch, t, selected) {
    const { ctx, w, h } = this;
    if (!w || !h) return;
    const floorY = h - MB + 14;
    const col = (o) => `${Math.round(o.r * 255)},${Math.round(o.g * 255)},${Math.round(o.b * 255)}`;
    const items = patch.map((p, i) => {
      const [x, y] = this.px(p);
      return { i, p, x, y, hung: isHung(p), head: typeOf(p) === 'head', bar: typeOf(p) === 'bar', o: out[i] };
    });
    this.hits = items;

    // sfondo, pavimento
    ctx.globalCompositeOperation = 'source-over';
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#04040a');
    bg.addColorStop(1, '#0c0c18');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const fl = ctx.createLinearGradient(0, floorY, 0, h);
    fl.addColorStop(0, '#15152a');
    fl.addColorStop(1, '#08080f');
    ctx.fillStyle = fl;
    ctx.fillRect(0, floorY, w, h - floorY);

    if (this.editing) {
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = '#3a3a5a';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#6a6a90';
      ctx.font = '600 11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('↑ APPESI (luce verso il basso)', 10, h / 2 - 8);
      ctx.fillText('↓ A TERRA (luce verso l\'alto)', 10, h / 2 + 16);
    }

    // americana corta sopra i fari appesi
    for (const it of items) {
      if (!it.hung) continue;
      ctx.fillStyle = '#1a1a2a';
      ctx.strokeStyle = '#2a2a40';
      ctx.lineWidth = 1;
      const ty = it.y - (it.head ? 30 : 18);
      ctx.fillRect(it.x - 34, ty, 68, 5);
      for (let x = it.x - 32; x < it.x + 30; x += 10) {
        ctx.beginPath(); ctx.moveTo(x, ty); ctx.lineTo(x + 5, ty + 5); ctx.stroke();
      }
    }

    ctx.globalCompositeOperation = 'lighter';

    // luce dei PAR: cono largo e morbido
    for (const it of items) {
      if (it.head) continue;
      const o = it.o;
      const I = o && Stage.visible(o, t) ? o.dim : 0;
      if (I < 0.01) continue;
      const c = col(o);
      const dir = it.hung ? 1 : -1;
      const end = it.hung ? floorY + 6 : 0;
      const L = Math.max(20, Math.abs(end - it.y));
      const half = Math.max(50, Math.min(160, L * 0.45)) * (it.bar ? 1.35 : 1);
      const w0 = it.bar ? 30 : 9; // la barra è larga: la luce parte da tutta la sua lunghezza
      const g = ctx.createLinearGradient(0, it.y, 0, it.y + dir * L);
      g.addColorStop(0, `rgba(${c},${0.38 * I})`);
      g.addColorStop(1, `rgba(${c},${0.06 * I})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(it.x - w0, it.y);
      ctx.lineTo(it.x + w0, it.y);
      ctx.lineTo(it.x + half, it.y + dir * L);
      ctx.lineTo(it.x - half, it.y + dir * L);
      ctx.closePath();
      ctx.fill();
      // pozza di luce dove arriva
      const py = it.hung ? floorY + 6 : 8;
      const pool = ctx.createRadialGradient(it.x, py, 0, it.x, py, half * 1.1);
      pool.addColorStop(0, `rgba(${c},${0.45 * I})`);
      pool.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = pool;
      ctx.beginPath();
      ctx.ellipse(it.x, py, half * 1.1, 16, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // fasci delle teste mobili (appese: il fascio è specchiato verso il basso)
    for (const it of items) {
      if (!it.head) continue;
      const o = it.o;
      const I = o && Stage.visible(o, t) ? o.dim : 0;
      if (I < 0.01) continue;
      // pan/tilt 0.5 = il centro tarato in Impostazioni (centro pista): il fascio punta lì,
      // pan lo gira a destra/sinistra, tilt lo allunga (verso il pubblico) o lo accorcia
      const cx = w / 2, cy = floorY;
      const base = Math.atan2(cy - it.y, cx - it.x);
      const ang = base + Math.max(-1.4, Math.min(1.4, (o.pan - 0.5) * 2.4));
      const L = Math.hypot(cx - it.x, cy - it.y) * 1.25 * (1 + Math.max(-0.5, Math.min(0.7, (o.tilt - 0.5) * 1.6)));
      const spread = 0.09;
      const c = col(o);
      const g = ctx.createRadialGradient(it.x, it.y, 0, it.x, it.y, L);
      g.addColorStop(0, `rgba(${c},${0.6 * I})`);
      g.addColorStop(0.5, `rgba(${c},${0.18 * I})`);
      g.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = g;
      for (const s of [spread, spread * 0.35]) {
        ctx.beginPath();
        ctx.moveTo(it.x, it.y);
        ctx.lineTo(it.x + Math.cos(ang - s) * L, it.y + Math.sin(ang - s) * L);
        ctx.lineTo(it.x + Math.cos(ang + s) * L, it.y + Math.sin(ang + s) * L);
        ctx.closePath();
        ctx.fill();
      }
    }

    // corpi dei fari
    ctx.globalCompositeOperation = 'source-over';
    ctx.font = '600 11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.textAlign = 'center';
    const lens = (o, x, y, r) => {
      const I = o && Stage.visible(o, t) ? o.dim : 0;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#0a0a12';
      ctx.fill();
      if (I > 0.01) {
        ctx.save();
        ctx.globalAlpha = 0.25 + 0.75 * I;
        ctx.shadowColor = `rgb(${col(o)})`;
        ctx.shadowBlur = 18 * I;
        ctx.fillStyle = `rgb(${col(o)})`;
        ctx.beginPath();
        ctx.arc(x, y, r - 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    };
    for (const it of items) {
      const sel = selected.has(it.i);
      const dragging = this.drag?.i === it.i;
      ctx.fillStyle = sel ? '#2b2b4a' : '#1b1b2c';
      ctx.strokeStyle = dragging ? '#ffffff' : sel ? '#8b7bff' : '#2e2e48';
      ctx.lineWidth = 1.5;
      const s = it.hung ? -1 : 1; // da che parte sta il corpo rispetto alla lente
      if (it.head) {
        roundRect(ctx, it.x - 22, it.hung ? it.y - 24 : it.y + 12, 44, 12, 4);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#23233a';
        roundRect(ctx, it.x - 17, it.y - 10 + s * 4, 34, 20, 6);
        ctx.fill();
        lens(it.o, it.x, it.y, 11);
      } else if (it.bar) {
        roundRect(ctx, it.x - 32, it.hung ? it.y - 10 : it.y - 2, 64, 12, 4);
        ctx.fill(); ctx.stroke();
        const I = it.o && Stage.visible(it.o, t) ? it.o.dim : 0;
        for (let k = 0; k < 8; k++) {
          const lx = it.x - 26 + k * 7.4;
          ctx.fillStyle = I > 0.01 ? `rgba(${col(it.o)},${0.3 + 0.7 * I})` : '#0a0a12';
          ctx.fillRect(lx, it.y + s * 2 - 2, 5, 5);
        }
      } else {
        roundRect(ctx, it.x - 14, it.hung ? it.y - 14 : it.y - 2, 28, 16, 5);
        ctx.fill(); ctx.stroke();
        lens(it.o, it.x, it.y + s, 9);
      }
      if (this.editing) {
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = dragging ? '#ffffff' : '#8b7bff';
        ctx.beginPath();
        ctx.arc(it.x, it.y, 30, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const ly = Math.max(12, Math.min(h - 4, it.y + (it.head ? (it.hung ? 26 : 40) : it.hung ? 24 : 32)));
      ctx.fillStyle = sel ? '#e9e6ff' : '#8a8aa8';
      ctx.fillText(`${it.p.name} · ${String(it.p.address).padStart(3, '0')}`, it.x, ly);
    }
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
