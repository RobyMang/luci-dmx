// Orologio che non rallenta quando la finestra è nascosta (per esempio dietro il Cervellone sul Mac).
// Chrome rallenta i timer delle pagine nascoste a uno al secondo, ma non quelli di un Worker.
let worker = null;
let nextId = 0;
const waiting = new Map();
let onTick = null;
try {
  const code = `setInterval(() => postMessage(0), 33);
    onmessage = (e) => setTimeout(() => postMessage(e.data.id), e.data.ms);`;
  worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
  worker.onmessage = (e) => {
    if (e.data === 0) { onTick?.(); return; }
    waiting.get(e.data)?.();
    waiting.delete(e.data);
  };
  worker.onerror = () => { worker = null; waiting.forEach((f) => f()); waiting.clear(); };
} catch { worker = null; }

export const sleep = (ms) => new Promise((done) => {
  if (!worker || !document.hidden) { setTimeout(done, ms); return; }
  waiting.set(++nextId, done);
  worker.postMessage({ id: nextId, ms });
});
// fn viene chiamata circa 30 volte al secondo, anche a finestra nascosta
export const everyTick = (fn) => { onTick = fn; };
