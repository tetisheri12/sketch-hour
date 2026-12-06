'use strict';
// SH-03: References → My boards must not claim "0" or "empty" before saved references have loaded.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness');
const { tinyPng } = H;

test('boards show a loading state until saved references are known', { skip: H.skip, timeout: 60000 }, async () => {
  const srv = await H.startServer();
  const browser = await H.launch();
  try {
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    // Save two references in an earlier visit.
    await p.goto(srv.url + '/practice/#library'); await H.appReady(p);
    await p.setInputFiles('#fileIn', [1, 2].map(i => ({ name: `ref${i}.png`, mimeType: 'image/png', buffer: tinyPng(i) })));
    await p.waitForFunction(() => /Poses2/.test(document.querySelector('#boardTabs').textContent.replace(/\s/g, '')));

    // Reload with the published-boards request held back, so loading takes a while.
    let release; const held = new Promise(r => { release = r; });
    await p.route('**/data/boards.json', async route => { await held; route.continue(); });
    await p.reload();
    await p.waitForSelector('#boardTabs .chip');
    const first = await p.evaluate(() => ({
      tabs: document.querySelector('#boardTabs').textContent, note: document.querySelector('#sampleNote').textContent,
      busy: document.querySelector('#grid').getAttribute('aria-busy')
    }));
    assert.doesNotMatch(first.tabs, /Poses\s*0/, 'no zero count while loading: ' + first.tabs);
    assert.doesNotMatch(first.note, /empty/, 'no empty message while loading');
    assert.match(first.note, /Loading/);
    assert.equal(first.busy, 'true');
    release();
    await p.waitForFunction(() => /Poses2/.test(document.querySelector('#boardTabs').textContent.replace(/\s/g, '')));
    assert.equal(await p.getAttribute('#grid', 'aria-busy'), 'false');
    assert.equal(await p.locator('#grid > *').count(), 2);
  } finally { await browser.close(); srv.stop(); }
});
