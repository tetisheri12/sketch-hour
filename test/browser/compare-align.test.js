'use strict';
// SH-07: Two points alignment works with the keyboard alone.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness');

test('Two points can be placed with arrow keys and Enter', { skip: H.skip, timeout: 60000 }, async () => {
  const srv = await H.startServer(); const browser = await H.launch();
  try {
    const p = await browser.newPage();
    await p.goto(srv.url + '/practice/#studio'); await H.appReady(p);
    await p.waitForFunction(() => !document.querySelector('#srcChips').textContent.includes('…'));
    await p.click('#stModeSeg [data-mode=compare]');
    await p.click('#stSample');
    await p.setInputFiles('#stSketchFile', { name: 'sketch.png', mimeType: 'image/png', buffer: H.tinyPng(3, 300, 400) });
    await p.waitForSelector('#stTwoPts:visible');

    await p.focus('#stTwoPts'); await p.keyboard.press('Enter');
    let hint = await p.textContent('#stHint');
    assert.match(hint, /^1 of 4/); assert.match(hint, /Cross at 50% across, 50% down/);
    assert.equal(await p.evaluate(() => document.activeElement.id), 'stStage', 'focus moves to the canvas');

    const move = async (key, n) => { for (let i = 0; i < n; i++) await p.keyboard.press(key); };
    await move('Shift+ArrowUp', 6); await p.keyboard.press('Enter');          // point 1 on the reference
    assert.match(await p.textContent('#stHint'), /^2 of 4/);
    await move('Shift+ArrowDown', 6); await p.keyboard.press('Space');        // point 2
    hint = await p.textContent('#stHint');
    assert.match(hint, /^3 of 4/); assert.match(hint, /Cross at 50% across/);
    await move('Shift+ArrowUp', 5); await p.keyboard.press('Enter');          // point 3 on the sketch
    await move('Shift+ArrowDown', 5); await move('ArrowRight', 3);
    assert.match(await p.textContent('#stHint'), /^4 of 4 .*Cross at \d+% across, \d+% down/);
    await p.keyboard.press('Enter');                                          // point 4
    await p.waitForFunction(() => /Lined up/.test(document.querySelector('#toast').textContent));
    assert.equal(await p.isHidden('#stAlignBar'), true);

    // Cancel still works from the keyboard while the cross is active
    await p.focus('#stTwoPts'); await p.keyboard.press('Enter');
    await p.focus('#stAlignCancel'); await p.keyboard.press('Enter');
    assert.equal(await p.isHidden('#stAlignBar'), true, 'Cancel pressed with Enter');

    // Escape cancels a started alignment
    await p.focus('#stTwoPts'); await p.keyboard.press('Enter');
    await p.keyboard.press('Escape');
    assert.equal(await p.isHidden('#stAlignBar'), true);
  } finally { await browser.close(); srv.stop(); }
});
