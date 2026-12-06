'use strict';
// SH-11, SH-12, SH-13: the explanations that say what a number counts, and when samples step aside.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness');
const { tinyPng } = H;

test('Analyze names what each color and composition number measures', { skip: H.skip, timeout: 60000 }, async () => {
  const srv = await H.startServer(); const browser = await H.launch();
  try {
    const p = await browser.newPage();
    await p.goto(srv.url + '/practice/#studio'); await H.appReady(p);
    // the built-in samples are drawn after load; Places is the last set (its count stops showing "…")
    await p.waitForFunction(() => !document.querySelector('#srcChips').textContent.includes('…'));
    await p.click('#stModeSeg [data-mode=analyze]');
    await p.click('#stSample');
    await p.waitForFunction(() => document.querySelector('#stCompBadge').textContent.includes('%'));
    const how = await p.textContent('#stCompHow');
    assert.match(how, /Fit scores, not odds/); assert.match(how, /don’t add up to 100/); assert.match(how, /Symmetry \d+% compares/);
    await p.click('[data-sub=pal]');
    const note = await p.textContent('#stPalHarmonyNote'), temp = await p.textContent('#stPalTemp');
    assert.match(note, /Read from the .* swatch/); assert.match(note, /Colors wheel counts every pixel/);
    assert.match(temp, /among the colored swatches|No colored swatches/);
    await p.click('#stColorsBtn');
    await p.waitForFunction(() => document.querySelector('#stScheme').textContent.length > 0);
    const scheme = await p.textContent('#stScheme');
    assert.match(scheme, /colored pixels/); assert.match(scheme, /Grays and near-blacks make up \d+% of the picture/);
    console.log('  composition:', how, '\n  palette:', note, '|', temp, '\n  colors:', scheme);
  } finally { await browser.close(); srv.stop(); }
});

test('Practice says when your photos replace the starter samples', { skip: H.skip, timeout: 60000 }, async () => {
  const srv = await H.startServer(); const browser = await H.launch();
  try {
    const p = await browser.newPage();
    await p.goto(srv.url + '/practice/#practice'); await H.appReady(p);
    await p.waitForFunction(() => /sample reference/.test(document.querySelector('#stripMeta').textContent));
    assert.match(await p.textContent('#srcAddNote'), /samples there step aside/);
    assert.match(await p.textContent('#startHint'), /step aside as soon as you/);
    await p.click('#countChips .chip >> text=5');
    await p.setInputFiles('#pracFileIn', [1, 2].map(i => ({ name: `r${i}.png`, mimeType: 'image/png', buffer: tinyPng(i) })));
    await p.waitForFunction(() => /2 of your own references/.test(document.querySelector('#stripMeta').textContent));
    assert.match(await p.textContent('#startHint'), /replaced the samples/);
    assert.doesNotMatch(await p.textContent('#srcAddNote'), /step aside/);
  } finally { await browser.close(); srv.stop(); }
});
