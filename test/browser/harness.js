'use strict';
/*
 * Shared setup for the in-browser tests. They drive the real app with Playwright against the
 * local preview server (test/dev-server.js).
 *
 *   npm i -g playwright && npx playwright install chromium   (once)
 *   node --test test/browser/*.test.js
 *
 * CHROME_PATH=/path/to/chrome uses an installed Chrome instead of Playwright's Chromium.
 * Without Playwright the tests are skipped, so the plain `node --test test/*.test.js` run is unaffected.
 */
const { spawn } = require('child_process');
const path = require('path');
const net = require('net');

let playwright = null;
try { playwright = require('playwright'); } catch {}

function freePort() {
  return new Promise((res, rej) => {
    const s = net.createServer(); s.unref(); s.on('error', rej);
    s.listen(0, () => { const { port } = s.address(); s.close(() => res(port)); });
  });
}

async function startServer() {
  const port = await freePort();
  const proc = spawn(process.execPath, [path.join(__dirname, '..', 'dev-server.js')], { env: Object.assign({}, process.env, { PORT: String(port) }), stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((res, rej) => {
    proc.stdout.on('data', d => { if (String(d).includes('preview')) res(); });
    proc.on('exit', c => rej(new Error('dev server exited ' + c)));
  });
  return { url: `http://localhost:${port}`, stop: () => proc.kill() };
}

async function launch() {
  const opts = {};
  if (process.env.CHROME_PATH) opts.executablePath = process.env.CHROME_PATH;
  return playwright.chromium.launch(opts);
}

// Waits until the app has opened its storage (the status line says where things are saved).
async function appReady(page) {
  await page.waitForFunction(() => {
    const t = document.querySelector('#statusText');
    return t && /Saved in this browser|Not saved/.test(t.textContent);
  });
}

// Reads the stored practice log straight from IndexedDB, as a fresh tab would.
function readLog(page) {
  return page.evaluate(() => new Promise((res, rej) => {
    const r = indexedDB.open('sketch-hour', 1);
    r.onsuccess = () => {
      const g = r.result.transaction('meta').objectStore('meta').get('state');
      g.onsuccess = () => { res((g.result && g.result.log) || []); r.result.close(); };
      g.onerror = () => rej(g.error);
    };
    r.onerror = () => rej(r.error);
  }));
}

// Writes a stored meta record before the app opens, like history from an earlier visit.
function seedMeta(page, meta) {
  return page.evaluate(m => new Promise((res, rej) => {
    const r = indexedDB.open('sketch-hour', 1);
    r.onupgradeneeded = () => { const d = r.result; for (const [n, k] of [['refs', 'id'], ['boards', 'id'], ['meta', 'k']]) if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: k }); };
    r.onsuccess = () => {
      const t = r.result.transaction('meta', 'readwrite'); t.objectStore('meta').put(Object.assign({ k: 'state' }, m));
      t.oncomplete = () => { r.result.close(); res(); }; t.onerror = () => rej(t.error);
    };
    r.onerror = () => rej(r.error);
  }), meta);
}

// A tiny valid PNG, a different colour each time.
function tinyPng(seed, w = 8, hgt = 8) {
  const zlib = require('zlib');
  const crc = buf => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } c = 0xffffffff; for (const b of buf) c = t[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const raw = Buffer.alloc((w * 3 + 1) * hgt);
  for (let y = 0; y < hgt; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = (seed * 80) & 255; raw[o + 1] = x * 30; raw[o + 2] = y * 30; }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(hgt, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/*
 * Multi-finger touch through the Chrome DevTools protocol (Playwright's touchscreen only taps).
 * Chrome turns these into real touch and pointer events, so the page's own handlers run.
 *   const t = await H.touch(page); await t.down({ a: [100, 200], b: [200, 200] }); await t.move({ a: [80, 200], b: [220, 200] }); await t.up('b'); ...
 * These are simulated touches in desktop Chrome: they don't replace a check on a real phone.
 */
async function touch(page) {
  const cdp = await page.context().newCDPSession(page);
  const live = new Map(); let next = 0;
  const pts = () => [...live.values()].map(p => ({ x: p.x, y: p.y, id: p.id, radiusX: 6, radiusY: 6, force: 1 }));
  const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  return {
    async down(map) { for (const [k, [x, y]] of Object.entries(map)) live.set(k, { x, y, id: next++ }); await send('touchStart', pts()); },
    async move(map, steps = 6) {
      const from = new Map([...live].map(([k, p]) => [k, { x: p.x, y: p.y }]));
      for (let i = 1; i <= steps; i++) {
        for (const [k, [x, y]] of Object.entries(map)) { const f = from.get(k), p = live.get(k); p.x = f.x + (x - f.x) * i / steps; p.y = f.y + (y - f.y) * i / steps; }
        await send('touchMove', pts());
      }
    },
    async up(...keys) { for (const k of keys.length ? keys : [...live.keys()]) live.delete(k); await send('touchEnd', pts()); },
    async cancel() { live.clear(); await send('touchCancel', []); },
    async tap(x, y) { live.set('t', { x, y, id: next++ }); await send('touchStart', pts()); live.delete('t'); await send('touchEnd', pts()); },
    // two fingers around a centre, spreading from d0 to d1 apart (d1 > d0 zooms in)
    async pinch(cx, cy, d0, d1, steps = 8) {
      await this.down({ a: [cx - d0 / 2, cy], b: [cx + d0 / 2, cy] });
      await this.move({ a: [cx - d1 / 2, cy], b: [cx + d1 / 2, cy] }, steps);
      await this.up();
    },
    async swipe(x0, y0, x1, y1, steps = 6) { await this.down({ s: [x0, y0] }); await this.move({ s: [x1, y1] }, steps); await this.up(); }
  };
}

module.exports = { touch, tinyPng, playwright, startServer, launch, appReady, readLog, seedMeta, skip: playwright ? false : 'Playwright is not installed' };
