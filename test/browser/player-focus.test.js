'use strict';
// SH-06: keyboard focus in the timed player never rests on a faded, invisible control.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness');

// Where focus is, and whether that element can be seen (no faded ancestor).
const focusState = page => page.evaluate(() => {
  const a = document.activeElement; let vis = true;
  for (let n = a; n && n !== document.body; n = n.parentElement) if (parseFloat(getComputedStyle(n).opacity) === 0) vis = false;
  return { id: a.id || a.className, label: a.getAttribute('aria-label') || a.textContent.trim().slice(0, 30), visible: vis, idle: document.querySelector('#player').classList.contains('idle') };
});

test('player controls stay visible while they hold keyboard focus', { skip: H.skip, timeout: 60000 }, async () => {
  const srv = await H.startServer(); const browser = await H.launch();
  try {
    const p = await browser.newPage();
    await p.clock.install();
    await p.goto(srv.url + '/practice/#practice'); await H.appReady(p);
    await p.waitForFunction(() => !document.querySelector('#startBtn').disabled);
    await p.click('#durChips .chip >> text=1m');   // long enough poses for the checks
    await p.focus('#startBtn'); await p.keyboard.press('Enter');
    await p.waitForSelector('#player:not([hidden])');

    // Pause and resume with Space; the toolbar fades and focus leaves it for the player itself.
    await p.keyboard.press('Space'); await p.keyboard.press('Space');
    await p.clock.runFor(3500);
    let f = await focusState(p);
    assert.equal(f.idle, true, 'controls faded');
    assert.equal(f.id, 'player', 'focus moved off the faded controls: ' + JSON.stringify(f));
    // shortcuts still work from there
    await p.keyboard.press('Space');
    assert.match(await p.getAttribute('#plPause', 'aria-label'), /Resume/);
    await p.keyboard.press('Space');

    // Tab brings the controls back and they stay while focus is in them.
    await p.keyboard.press('Tab');
    await p.clock.runFor(4000);
    f = await focusState(p);
    assert.equal(f.idle, false); assert.equal(f.visible, true, JSON.stringify(f));
    await p.keyboard.press('Tab'); await p.keyboard.press('Tab');
    await p.clock.runFor(4000);
    f = await focusState(p); assert.equal(f.visible, true, JSON.stringify(f));

    // Shift+Tab from the first control wraps inside the player.
    for (let i = 0; i < 20; i++) await p.keyboard.press('Shift+Tab');
    assert.equal(await p.evaluate(() => document.querySelector('#player').contains(document.activeElement)), true, 'focus stays in the player');

    // Escape ends the session, Escape again closes it and focus returns to Start session.
    await p.keyboard.press('Escape');
    await p.waitForSelector('#plEnd:not([hidden])');
    await p.keyboard.press('Escape');
    await p.waitForSelector('#player', { state: 'hidden' });
    await p.clock.runFor(100);
    assert.equal(await p.evaluate(() => document.activeElement.id), 'startBtn');
  } finally { await browser.close(); srv.stop(); }
});
