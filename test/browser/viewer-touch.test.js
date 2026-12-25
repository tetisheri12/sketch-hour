'use strict';
// References viewer on a phone: the same gesture rules as the session player (simulated multi-touch).
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness');

const view = p => p.evaluate(() => {
  const st = document.querySelector('#vwStage').getBoundingClientRect(), pan = document.querySelector('#vwPan').getBoundingClientRect();
  return { label: document.querySelector('#vwZoom').textContent, st: { l: st.left, t: st.top, r: st.right, b: st.bottom }, pan: { l: pan.left, t: pan.top, r: pan.right, b: pan.bottom, w: pan.width, h: pan.height } };
});

test('viewer pinch, double tap, pan limits and stuck pointers', { skip: H.skip, timeout: 90000 }, async () => {
  const srv = await H.startServer(); const browser = await H.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const p = await ctx.newPage(); await p.clock.install();
    await p.goto(srv.url + '/practice/#library'); await H.appReady(p);
    await p.waitForSelector('#grid > *');
    await p.tap('#grid > *:first-child'); await p.waitForSelector('#viewer:not([hidden])');
    await p.clock.runFor(300);
    const t = await H.touch(p);
    const v0 = await view(p); const cx = (v0.st.l + v0.st.r) / 2, cy = (v0.st.t + v0.st.b) / 2;
    assert.equal(v0.label, 'Fit');

    for (let i = 0; i < 3; i++) {
      await t.pinch(cx, cy, 60, 240); await p.clock.runFor(400);
      assert.notEqual((await view(p)).label, 'Fit', 'zoomed in');
      await t.pinch(cx, cy, 240, 60); await p.clock.runFor(400);
      const l = (await view(p)).label; assert.ok(l === 'Fit' || parseInt(l) <= 100, 'zoomed back out: ' + l);
    }
    await p.tap('#vwZoom');                                   // Fit button
    assert.equal((await view(p)).label, 'Fit');

    // touch double tap zooms and fits
    await t.tap(cx, cy); await p.clock.runFor(100); await t.tap(cx, cy); await p.clock.runFor(400);
    assert.equal((await view(p)).label, '250%');
    // panning stops at the edges: no empty screen
    await t.swipe(cx, cy, cx + 3000, cy + 3000); await p.clock.runFor(400);
    let v = await view(p);
    assert.ok(v.pan.l <= v.st.l + 0.5 || v.pan.w < v.st.r - v.st.l, 'left edge not dragged into view: ' + JSON.stringify(v));
    await t.tap(cx, cy); await p.clock.runFor(100); await t.tap(cx, cy); await p.clock.runFor(400);
    assert.equal((await view(p)).label, 'Fit');

    // a pointer the browser never ended doesn't block pinching
    await p.evaluate(() => document.querySelector('#vwStage').dispatchEvent(new PointerEvent('pointerdown', { pointerId: 999, pointerType: 'touch', isPrimary: false, clientX: 5, clientY: 5, bubbles: true })));
    await t.pinch(cx, cy, 60, 240); await p.clock.runFor(400);
    assert.notEqual((await view(p)).label, 'Fit', 'pinch still works');
    // a cancelled gesture leaves nothing stuck
    await t.down({ a: [cx - 30, cy], b: [cx + 30, cy] }); await t.cancel();
    await t.pinch(cx, cy, 240, 40); await p.clock.runFor(400);
    assert.ok(parseInt((await view(p)).label) < 100 || (await view(p)).label === 'Fit');

    // zoom buttons and close still answer one tap
    await p.tap('#vwZin'); await p.tap('#vwZout'); await p.tap('#vwClose');
    await p.waitForSelector('#viewer', { state: 'hidden' });
  } finally { await browser.close(); srv.stop(); }
});
