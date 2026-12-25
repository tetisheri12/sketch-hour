'use strict';
/*
 * The session player on a phone: pinch, double tap, pan, swipe, cancelled gestures, the zoom buttons and
 * every control, with simulated multi-touch in Chrome (see harness.touch). A real iPhone and Android phone
 * still need checking by hand; these tests don't stand in for them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness');

async function startSession(p, url, poses = '10') {
  await p.goto(url + '/practice/#practice'); await H.appReady(p);
  await p.waitForFunction(() => !document.querySelector('#startBtn').disabled);
  await p.tap('#durChips .chip >> text=1m');
  await p.tap(`#countChips .chip >> text=${poses}`);
  await p.tap('#startBtn');
  await p.waitForSelector('#player:not([hidden])');
  await p.waitForFunction(() => document.querySelector('#plImg').naturalWidth > 0);
}
// zoom, pan offset, whether the zoom buttons show, which pose, whether the controls are faded
const state = p => p.evaluate(() => {
  const t = document.querySelector('#plPan').style.transform;
  const m = /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([\d.]+)\)/.exec(t);
  return {
    z: m ? +m[3] : 1, x: m ? +m[1] : 0, y: m ? +m[2] : 0,
    bar: !document.querySelector('#plZoomBar').hidden, pose: document.querySelector('#plCount').textContent,
    idle: document.querySelector('#player').classList.contains('idle'), paused: document.querySelector('#player').classList.contains('paused')
  };
});
const frameCentre = p => p.evaluate(() => { const r = document.querySelector('#plFrame').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; });

test('pinch, double tap, pan and swipe on the session image', { skip: H.skip, timeout: 120000 }, async () => {
  const srv = await H.startServer(); const browser = await H.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const p = await ctx.newPage(); await p.clock.install();
    await startSession(p, srv.url);
    const t = await H.touch(p);
    const [cx, cy, fw, fh] = await frameCentre(p);
    const gap = () => p.clock.runFor(400);   // keeps two separate taps from counting as a double tap

    // Pinch out and back in, five times over.
    for (let i = 0; i < 5; i++) {
      await t.pinch(cx, cy, 60, 220); await gap();
      let s = await state(p); assert.ok(s.z > 2.5, `zoomed in (${s.z})`); assert.equal(s.bar, true, 'zoom buttons show');
      await t.pinch(cx, cy, 220, 40); await gap();
      s = await state(p); assert.equal(s.z, 1, 'back to fit by pinching'); assert.equal(s.bar, false);
    }
    assert.equal((await state(p)).pose, 'Pose 1 of 10', 'pinching never changes the pose');

    // Double tap zooms in, double tap again resets. A single tap never zooms.
    await t.tap(cx, cy); await gap();
    assert.equal((await state(p)).z, 1, 'single tap does not zoom');
    await t.tap(cx, cy); await p.clock.runFor(100); await t.tap(cx + 5, cy + 5); await gap();
    assert.ok((await state(p)).z > 2, 'double tap zooms');
    await t.tap(cx, cy); await p.clock.runFor(100); await t.tap(cx, cy); await gap();
    assert.equal((await state(p)).z, 1, 'double tap resets');
    // two taps far apart are not a double tap
    await t.tap(cx - 120, cy); await p.clock.runFor(100); await t.tap(cx + 120, cy); await gap();
    assert.equal((await state(p)).z, 1);

    // One finger pans when zoomed, and stops at the picture's edge.
    await t.pinch(cx, cy, 60, 220); await gap();
    let s0 = await state(p);
    await t.swipe(cx, cy, cx - 2000, cy - 2000); await gap();
    let s1 = await state(p);
    assert.equal(s1.pose, 'Pose 1 of 10', 'a pan is not a swipe to the next pose');
    const lim = await p.evaluate(() => { const fr = document.querySelector('#plFrame'), im = document.querySelector('#plImg'); const k = Math.min(fr.clientWidth / im.naturalWidth, fr.clientHeight / im.naturalHeight); return [im.naturalWidth * k, im.naturalHeight * k]; });
    const maxX = Math.max(0, (lim[0] * s1.z - fw) / 2), maxY = Math.max(0, (lim[1] * s1.z - fh) / 2);
    assert.ok(Math.abs(s1.x) <= maxX + 0.5 && Math.abs(s1.y) <= maxY + 0.5, `pan stays inside the picture: ${JSON.stringify(s1)} max ${maxX},${maxY}`);
    assert.ok(Math.abs(s1.x) > 1 || Math.abs(s1.y) > 1, 'it did pan');

    // Two fingers down, one lifted, the other keeps panning; lifting it does nothing else.
    await t.down({ a: [cx - 40, cy], b: [cx + 40, cy] });
    await t.move({ a: [cx - 80, cy], b: [cx + 80, cy] });
    await t.up('b');
    const mid = await state(p);
    await t.move({ a: [cx + 60, cy + 40] });
    const after = await state(p);
    assert.ok(after.x !== mid.x || after.y !== mid.y || Math.abs(mid.x) >= maxX, 'remaining finger pans');
    await t.up(); await gap();
    assert.equal((await state(p)).pose, 'Pose 1 of 10');

    // An interrupted gesture (the system cancels the touches) leaves nothing stuck.
    await t.down({ a: [cx - 40, cy], b: [cx + 40, cy] }); await t.move({ a: [cx - 90, cy], b: [cx + 90, cy] });
    await t.cancel(); await gap();
    // and a pointer the browser "forgot" to end doesn't block the next pinch
    await p.evaluate(() => document.querySelector('#plFrame').dispatchEvent(new PointerEvent('pointerdown', { pointerId: 999, pointerType: 'touch', isPrimary: false, clientX: 10, clientY: 10, bubbles: true })));
    await t.pinch(cx, cy, 220, 40); await gap();
    assert.equal((await state(p)).z, 1, 'can still zoom back out');

    // Swipe at fitted size goes to the next pose; a swipe right after a pinch does not.
    await t.swipe(cx + 100, cy, cx - 100, cy, 4); await gap();
    assert.equal((await state(p)).pose, 'Pose 2 of 10');
    await t.down({ a: [cx - 40, cy], b: [cx + 40, cy] }); await t.move({ a: [cx - 45, cy], b: [cx + 45, cy] }); await t.up('b');
    await t.move({ a: [cx - 200, cy] }, 4); await t.up(); await gap();
    assert.equal((await state(p)).pose, 'Pose 2 of 10', 'pinch-then-drag never navigates');
  } finally { await browser.close(); srv.stop(); }
});

test('zoom buttons stay usable, zoom resets on a new pose, controls answer the first tap', { skip: H.skip, timeout: 120000 }, async () => {
  const srv = await H.startServer(); const browser = await H.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const p = await ctx.newPage(); await p.clock.install();
    await startSession(p, srv.url);
    const t = await H.touch(p);
    const [cx, cy] = await frameCentre(p);

    // Zoom, let the controls fade: the zoom buttons stay visible, big enough, and work.
    await t.pinch(cx, cy, 60, 220); await p.clock.runFor(3500);
    let s = await state(p); assert.equal(s.idle, true, 'toolbar faded'); assert.equal(s.bar, true);
    for (const id of ['plZoomIn', 'plZoomReset', 'plZoomOut']) {
      const r = await p.evaluate(id => { const e = document.getElementById(id), b = e.getBoundingClientRect(); let o = 1; for (let n = e; n; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity); return { w: b.width, h: b.height, o, pe: getComputedStyle(e).pointerEvents }; }, id);
      assert.ok(r.w >= 44 && r.h >= 44, `${id} is ${r.w}×${r.h}`); assert.equal(r.o, 1, `${id} not faded`); assert.notEqual(r.pe, 'none');
    }
    const z0 = s.z;
    await p.tap('#plZoomIn'); assert.ok((await state(p)).z > z0, 'zoom in button');
    await p.tap('#plZoomOut'); await p.tap('#plZoomOut');
    assert.ok((await state(p)).z < z0, 'zoom out button');
    await p.tap('#plZoomReset'); s = await state(p);
    assert.equal(s.z, 1); assert.equal(s.bar, false);
    assert.equal(s.pose, 'Pose 1 of 10', 'zoom buttons never navigate');

    // Zoom resets when the pose changes: automatically and with Next.
    await t.pinch(cx, cy, 60, 220);
    await p.clock.runFor(61000);
    s = await state(p); assert.equal(s.pose, 'Pose 2 of 10'); assert.equal(s.z, 1, 'reset on automatic advance'); assert.equal(s.bar, false);
    await t.pinch(cx, cy, 60, 220); await p.clock.runFor(400);
    await t.tap(cx, cy);   // bring the controls up if they faded
    await p.clock.runFor(50);
    await p.tap('#plNext');
    s = await state(p); assert.equal(s.pose, 'Pose 3 of 10'); assert.equal(s.z, 1, 'reset on Next');

    // Tap on the image when faded brings the controls up; a tap while they show hides them; paused keeps them.
    await p.clock.runFor(3500); assert.equal((await state(p)).idle, true);
    await t.tap(cx, cy); assert.equal((await state(p)).idle, false, 'tap shows controls at once');
    await p.clock.runFor(400);
    await t.tap(cx, cy); await p.clock.runFor(400); assert.equal((await state(p)).idle, true, 'tap hides them');
    await t.tap(cx, cy); await p.clock.runFor(400);
    await p.tap('#plPause'); assert.equal((await state(p)).paused, true);
    await p.clock.runFor(5000); assert.equal((await state(p)).idle, false, 'stay up while paused');
    await t.tap(cx, cy); await p.clock.runFor(400); assert.equal((await state(p)).idle, false, 'tap does not hide them while paused');

    // Every control answers one tap.
    const pressed = id => p.getAttribute('#' + id, 'aria-pressed');
    await p.tap('#plPause'); assert.equal((await state(p)).paused, false, 'resume');
    await p.tap('#plPause'); assert.equal((await state(p)).paused, true, 'pause');
    await p.tap('#plPrev'); assert.equal((await state(p)).pose, 'Pose 2 of 10', 'previous');
    await p.tap('#plNext'); assert.equal((await state(p)).pose, 'Pose 3 of 10', 'next');
    for (const id of ['plGray', 'plFlip', 'plGridBtn']) { const a = await pressed(id); await p.tap('#' + id); assert.notEqual(await pressed(id), a, id); }
    const snd = await pressed('plSound'); await p.tap('#plSound'); assert.notEqual(await pressed('plSound'), snd, 'sound');
    await p.tap('#plZoomInOpt'); assert.ok((await state(p)).z > 1, 'zoom in from the toolbar');
    assert.equal(await p.isHidden('#plHide'), true, 'hide photo is only for Pinterest pins (not on sample poses)');
    // controls tapped while they are still fading out still work
    await p.tap('#plPause'); await p.clock.runFor(2700);   // running; fade has just begun
    assert.equal((await state(p)).idle, true);
    await p.tap('#plGray'); assert.equal((await state(p)).idle, false, 'a fading control takes the tap');
    // fullscreen: the button asks the browser (headless Chrome may refuse; it must not break anything)
    await p.tap('#plFs').catch(() => {});
    await p.tap('#plEndBtn');
    await p.waitForSelector('#plEnd:not([hidden])');

    // Keyboard zoom: + − 0
    await p.tap('#plAgain'); await p.waitForSelector('#plEnd', { state: 'hidden' });
    await p.keyboard.press('+'); assert.ok((await state(p)).z > 1);
    await p.keyboard.press('-'); await p.keyboard.press('+'); await p.keyboard.press('0'); assert.equal((await state(p)).z, 1);
  } finally { await browser.close(); srv.stop(); }
});

test('browser zoom stays available outside the image', { skip: H.skip }, async () => {
  const fs = require('fs'), path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'app', 'practice', 'index.html'), 'utf8');
  const vp = /<meta name="viewport" content="([^"]+)"/.exec(html)[1];
  assert.doesNotMatch(vp, /user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\D|$)/, 'page zoom is not disabled');
  const css = fs.readFileSync(path.join(__dirname, '..', '..', 'app', 'assets', 'styles.css'), 'utf8');
  assert.match(css, /\.pl-frame\{[^}]*touch-action:none/, 'only the image takes over pinch');
  assert.doesNotMatch(css, /\.player\{[^}]*touch-action:none/, 'not the whole player');
});
