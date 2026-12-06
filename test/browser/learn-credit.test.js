'use strict';
// SH-09: the session summary says whether a Learn exercise was checked off, apart from the practice log.
// Rules (finishSession): the session reaches its last pose and at least half the planned pose time was drawn.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness');

async function openUnit(p, url) {
  await p.goto(url + '/practice/#learn/fig-1'); await H.appReady(p);
  await p.waitForSelector('.ln-exs .ln-ex');
}
const credit = p => p.evaluate(() => { const c = document.querySelector('#plCredit'); return { hidden: c.hidden, ok: c.dataset.ok, text: c.textContent }; });
const stat = p => p.$$eval('#plStats div', ds => ds.map(d => d.textContent));

test('exercise credit is explained separately from logging', { skip: H.skip, timeout: 90000 }, async () => {
  const srv = await H.startServer(); const browser = await H.launch();
  try {
    const p = await browser.newPage();
    await p.clock.install();
    await openUnit(p, srv.url);
    const start = () => p.click('.ln-exs .ln-ex:first-child button.btn');

    // 1. Skipping through: 2 poses drawn (~35 s of 10 min) then Next to the end → logged, not checked off.
    await start(); await p.waitForSelector('#player:not([hidden])');
    await p.clock.runFor(20000); await p.keyboard.press('ArrowRight');
    await p.clock.runFor(15000);
    for (let i = 0; i < 19; i++) await p.keyboard.press('ArrowRight');
    await p.waitForSelector('#plEnd:not([hidden])');
    let c = await credit(p);
    assert.equal(c.hidden, false); assert.equal(c.ok, 'false'); assert.match(c.text, /at least half/);
    assert.ok((await stat(p)).some(s => /Logged/.test(s)), 'logged as practice');
    await p.click('#plDone');
    await p.waitForSelector('.ln-exs .ln-ex');
    assert.equal(await p.isChecked('.ln-exs .ln-ex:first-child input[type=checkbox]'), false);

    // 2. Ending early → not checked off, says why.
    await start(); await p.waitForSelector('#player:not([hidden])');
    await p.clock.runFor(40000);
    await p.keyboard.press('Escape');
    await p.waitForSelector('#plEnd:not([hidden])');
    c = await credit(p); assert.equal(c.ok, 'false'); assert.match(c.text, /ended before its last pose/);
    await p.click('#plDone'); await p.waitForSelector('.ln-exs .ln-ex');

    // 3. A full session → checked off, and the unit shows it.
    await start(); await p.waitForSelector('#player:not([hidden])');
    await p.clock.runFor(20 * 30 * 1000 + 3000);
    await p.waitForSelector('#plEnd:not([hidden])');
    c = await credit(p); assert.equal(c.ok, 'true'); assert.match(c.text, /checked off in the unit/);
    assert.match(await p.textContent('#plEndKicker'), /exercise done/);
    await p.click('#plDone'); await p.waitForSelector('.ln-exs .ln-ex');
    assert.equal(await p.isChecked('.ln-exs .ln-ex:first-child input[type=checkbox]'), true);

    // 4. Already done, short attempt → says nothing changed; manual check persists.
    await start(); await p.waitForSelector('#player:not([hidden])');
    await p.clock.runFor(40000); await p.keyboard.press('Escape');
    await p.waitForSelector('#plEnd:not([hidden])');
    c = await credit(p); assert.equal(c.ok, 'true'); assert.match(c.text, /already checked off/);

    // Practice outside Learn shows no exercise line.
    await p.keyboard.press('Escape');
    await p.goto(srv.url + '/practice/#practice'); await H.appReady(p);
    await p.waitForFunction(() => !document.querySelector('#startBtn').disabled);
    await p.click('#startBtn'); await p.clock.runFor(40000); await p.keyboard.press('Escape');
    await p.waitForSelector('#plEnd:not([hidden])');
    assert.equal((await credit(p)).hidden, true);
  } finally { await browser.close(); srv.stop(); }
});
