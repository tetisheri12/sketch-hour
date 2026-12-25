'use strict';
// The session player at phone sizes, portrait and landscape: nothing overlaps or leaves the screen, the
// image keeps most of the space, and the zoom buttons can always be pressed. Simulated in Chrome.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness');

const SIZES = [[320, 568], [360, 740], [375, 667], [390, 844], [430, 932]];

function measure(page) {
  return page.evaluate(() => {
    const box = s => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    const o = { frame: box('#plFrame'), info: box('.pl-info'), end: box('#plEndBtn'), clock: box('#plClock'), ctrls: box('.pl-ctrls'), opts: box('.pl-opts') };
    const hit = (a, b) => a && b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
    const overlaps = [['clock', 'ctrls'], ['clock', 'opts'], ['ctrls', 'opts'], ['info', 'end']].filter(([a, b]) => hit(o[a], o[b])).map(x => x.join('/'));
    const out = [...document.querySelectorAll('#player button')].filter(b => b.getClientRects().length && !b.closest('[hidden]') && !b.closest('#plEnd')).filter(b => { const r = b.getBoundingClientRect(); return r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5; }).map(b => b.id);
    // can each zoom button be pressed where it is drawn (nothing else on top of it)?
    const zoomBlocked = [...document.querySelectorAll('#plZoomBar button')].filter(b => b.getClientRects().length).filter(b => { const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !e || !b.contains(e); }).map(b => b.id);
    return { vw: innerWidth, docW: document.documentElement.scrollWidth, vh: innerHeight, frame: o.frame, overlaps, out, zoomBlocked };
  });
}

for (const [w, h] of SIZES) for (const land of [false, true]) {
  const [vw, vh] = land ? [h, w] : [w, h];
  test(`player at ${vw}×${vh}`, { skip: H.skip, timeout: 90000 }, async () => {
    const srv = await H.startServer(); const browser = await H.launch();
    try {
      const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      const p = await ctx.newPage(); await p.clock.install();
      await p.goto(srv.url + '/practice/#practice'); await H.appReady(p);
      await p.waitForFunction(() => !document.querySelector('#startBtn').disabled);
      await p.tap('#startBtn'); await p.waitForSelector('#player:not([hidden])');
      for (const phase of ['running', 'paused', 'zoomed', 'zoomed-idle']) {
        if (phase === 'paused') await p.tap('#plPause');
        if (phase === 'zoomed') { await p.tap('#plPause'); await p.keyboard.press('+'); }
        if (phase === 'zoomed-idle') await p.clock.runFor(3500);
        const m = await measure(p);
        const tag = `${vw}×${vh} ${phase}`;
        assert.equal(m.vw, vw, `${tag}: page not wider than the screen (${m.vw})`);
        assert.equal(m.docW, vw, `${tag}: no sideways scroll`);
        assert.deepEqual(m.overlaps, [], `${tag}: overlapping`);
        assert.deepEqual(m.out, [], `${tag}: off screen`);
        const share = (m.frame.b - m.frame.t) / vh;
        assert.ok(share >= (land ? 0.9 : 0.55), `${tag}: image gets ${(share * 100).toFixed(0)}% of the height`);
        if (phase.startsWith('zoomed')) assert.deepEqual(m.zoomBlocked, [], `${tag}: zoom buttons covered`);
      }
    } finally { await browser.close(); srv.stop(); }
  });
}

test('turning the phone mid-session keeps zoom usable', { skip: H.skip, timeout: 90000 }, async () => {
  const srv = await H.startServer(); const browser = await H.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const p = await ctx.newPage(); await p.clock.install();
    await p.goto(srv.url + '/practice/#practice'); await H.appReady(p);
    await p.waitForFunction(() => !document.querySelector('#startBtn').disabled);
    await p.tap('#startBtn'); await p.waitForSelector('#player:not([hidden])');
    await p.keyboard.press('+'); await p.keyboard.press('+');
    for (const [w, h] of [[844, 390], [390, 844], [844, 390]]) {
      await p.setViewportSize({ width: w, height: h }); await p.clock.runFor(200);
      const m = await measure(p);
      assert.deepEqual(m.zoomBlocked, [], `${w}×${h}: zoom buttons usable`);
      assert.equal(m.docW, w);
      // pan offset stays within the image after the frame changed size
      const ok = await p.evaluate(() => { const t = /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([\d.]+)\)/.exec(document.querySelector('#plPan').style.transform); const fr = document.querySelector('#plFrame'), im = document.querySelector('#plImg'); const k = Math.min(fr.clientWidth / im.naturalWidth, fr.clientHeight / im.naturalHeight); const z = +t[3]; return Math.abs(+t[1]) <= Math.max(0, (im.naturalWidth * k * z - fr.clientWidth) / 2) + 0.5 && Math.abs(+t[2]) <= Math.max(0, (im.naturalHeight * k * z - fr.clientHeight) / 2) + 0.5; });
      assert.ok(ok, `${w}×${h}: pan clamped to the new size`);
    }
    await p.tap('#plZoomReset');
    assert.equal(await p.isHidden('#plZoomBar'), true);
  } finally { await browser.close(); srv.stop(); }
});
