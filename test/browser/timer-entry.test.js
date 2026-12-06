'use strict';
// SH-02: the custom duration in Timer only. Ready, the preset chips and Start must agree with the fields.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness');

test('custom timer duration commits for typing, paste, spinner, blur and Enter', { skip: H.skip, timeout: 60000 }, async () => {
  const srv = await H.startServer();
  const browser = await H.launch();
  try {
    const p = await browser.newPage();
    const state = () => p.evaluate(() => ({
      min: document.querySelector('#tMin').value, sec: document.querySelector('#tSec').value,
      ready: document.querySelector('#tDigits').textContent,
      chip: [...document.querySelectorAll('#tPresets .chip[aria-pressed=true]')].map(c => c.textContent).join(),
      hint: document.querySelector('#tHint').textContent
    }));
    await p.goto(srv.url + '/practice/#timer'); await H.appReady(p);
    assert.deepEqual(await state(), { min: '5', sec: '00', ready: '05:00', chip: '5m', hint: '' });

    // Field fill, then focus moves on: 0 minutes is not rejected on its own while seconds follow.
    await p.fill('#tMin', '0'); await p.fill('#tSec', '5'); await p.focus('#tRounds');
    assert.deepEqual(await state(), { min: '0', sec: '05', ready: '00:05', chip: '', hint: '' });

    // Typed digits with Tab between the fields.
    await p.click('#tMin'); await p.keyboard.press('ControlOrMeta+A'); await p.keyboard.type('2');
    await p.keyboard.press('Tab'); await p.keyboard.press('ControlOrMeta+A'); await p.keyboard.type('0'); await p.keyboard.press('Tab');
    assert.deepEqual(await state(), { min: '2', sec: '00', ready: '02:00', chip: '2m', hint: '' });

    // Ready follows while still typing; Enter commits.
    await p.click('#tSec'); await p.keyboard.press('ControlOrMeta+A'); await p.keyboard.type('30');
    assert.equal((await state()).ready, '02:30');
    await p.keyboard.press('Enter');
    assert.deepEqual(await state(), { min: '2', sec: '30', ready: '02:30', chip: '', hint: '' });

    // Spinner (ArrowUp) on seconds.
    await p.press('#tSec', 'ArrowUp');
    assert.equal((await state()).ready, '02:31');

    // Paste.
    await p.click('#tMin'); await p.keyboard.press('ControlOrMeta+A');
    await p.evaluate(() => { const f = document.querySelector('#tMin'); f.value = '10'; f.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' })); });
    assert.equal((await state()).ready, '10:31');

    // Too short: kept as typed while editing, then put back to the last valid value with a visible reason.
    await p.fill('#tMin', '0'); await p.fill('#tSec', '3');
    assert.match((await state()).hint, /5 seconds/);
    assert.equal(await p.getAttribute('#tSec', 'aria-invalid'), '');
    await p.focus('#tRounds');
    // (0 minutes with 31 seconds was valid a moment earlier, so that is what stays)
    assert.deepEqual(await state(), { min: '0', sec: '31', ready: '00:31', chip: '', hint: 'Shortest timer is 5 seconds.' });

    // A preset clears the custom value; Start runs what Ready shows.
    await p.click('#tPresets .chip >> text=1m');
    assert.deepEqual(await state(), { min: '1', sec: '00', ready: '01:00', chip: '1m', hint: '' });
    await p.fill('#tMin', '0'); await p.fill('#tSec', '7');
    await p.click('#tStart');
    await p.waitForTimeout(1200);
    const r = await state();
    assert.ok(['00:06', '00:05'].includes(r.ready), 'counts down from 7 seconds, shows ' + r.ready);
    assert.match(await p.textContent('#tLabel'), /Running/);
  } finally { await browser.close(); srv.stop(); }
});
