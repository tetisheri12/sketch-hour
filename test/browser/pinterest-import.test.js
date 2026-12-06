'use strict';
// SH-04 and SH-05: Pinterest board links are checked before anything is sent, feedback stays next to
// the field, and the same board written different ways is recognised (Sketch Hour's or your own).
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness');

const pins = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, image: `https://i.pinimg.com/736x/${i}.jpg`, w: 600, h: 800, title: 'pin ' + i }));
const PUBLISHED = { boards: [{ id: 'pub-heads', name: '100 heads', url: 'https://www.pinterest.com/sketchhour/100-heads/', count: 50, syncedAt: Date.now(), pins: pins(50) }] };

async function setup(page, apiCalls) {
  await page.route('**/data/boards.json', r => r.fulfill({ json: PUBLISHED }));
  await page.route('https://sketchhour-api-*.azurewebsites.net/**', r => {
    const link = new URL(r.request().url()).searchParams.get('url');
    apiCalls.push(link);
    const m = /pinterest\.[a-z.]+\/([^/]+)\/([^/?#]+)/i.exec(link) || [];
    const name = String(m[2]).toLowerCase() === '100-heads' ? '100 heads' : 'Hands';
    r.fulfill({ json: { board: { url: `https://www.pinterest.com/${String(m[1]).toLowerCase()}/${String(m[2]).toLowerCase()}/`, name, count: 50 }, pins: pins(50), via: 'widget', fetchedAt: Date.now() } });
  });
  // the pins themselves are never needed here
  await page.route('https://i.pinimg.com/**', r => r.fulfill({ status: 204, body: '' }));
}
const msg = page => page.evaluate(() => { const m = document.querySelector('#pinBoardMsg'); return { hidden: m.hidden, kind: m.dataset.kind, text: m.textContent, invalid: document.querySelector('#pinBoardUrl').hasAttribute('aria-invalid') }; });

test('board links are validated before import, and errors stay with the field', { skip: H.skip, timeout: 60000 }, async () => {
  const srv = await H.startServer(); const browser = await H.launch();
  try {
    const p = await browser.newPage(); const calls = [];
    await setup(p, calls);
    await p.goto(srv.url + '/practice/#sources'); await H.appReady(p);

    await p.fill('#pinBoardUrl', 'example.com/some/page'); await p.click('#pinBoardGo');
    let m = await msg(p);
    assert.equal(m.hidden, false); assert.equal(m.kind, 'error'); assert.match(m.text, /Pinterest board link/); assert.ok(m.invalid);
    assert.equal(await p.textContent('#pinBoardGo'), 'Add board', 'no loading state for an invalid link');
    assert.equal(calls.length, 0, 'nothing sent to the server');

    await p.fill('#pinBoardUrl', 'https://www.pinterest.com/pin/12345/'); await p.click('#pinBoardGo');
    assert.match((await msg(p)).text, /not a board/);

    // typing clears the error
    await p.type('#pinBoardUrl', 'x');
    assert.equal((await msg(p)).hidden, true); assert.equal((await msg(p)).invalid, false);

    // an error doesn't follow you to other pages, and the toast region keeps no stale text
    await p.fill('#pinBoardUrl', 'nope'); await p.click('#pinBoardGo');
    assert.equal((await msg(p)).kind, 'error');
    await p.click('a.tab[href="#studio"]');
    assert.equal(await p.evaluate(() => document.querySelector('#pinBoardMsg').hidden), true);
    assert.equal(await p.evaluate(() => [...document.querySelectorAll('[role=status],[aria-live]')].some(n => /Pinterest board link/.test(n.textContent))), false);
    assert.equal(calls.length, 0);
  } finally { await browser.close(); srv.stop(); }
});

test('the same Pinterest board is recognised across URL variants and labelled apart', { skip: H.skip, timeout: 60000 }, async () => {
  const srv = await H.startServer(); const browser = await H.launch();
  try {
    const p = await browser.newPage(); const calls = [];
    await setup(p, calls);
    await p.goto(srv.url + '/practice/#sources'); await H.appReady(p);

    // Sketch Hour's own board, written differently: offered to open it, nothing fetched.
    await p.fill('#pinBoardUrl', 'http://de.pinterest.com/SketchHour/100-Heads?utm=x'); await p.click('#pinBoardGo');
    let m = await msg(p);
    assert.equal(m.kind, 'info'); assert.match(m.text, /one of Sketch Hour's boards/); assert.equal(calls.length, 0);

    // Deliberately add a personal copy: it gets its own visible and accessible label.
    await p.click('#pinBoardMsg >> text=Add my own copy');
    await p.waitForFunction(() => /your copy/.test(document.querySelector('#myPinList').textContent));
    assert.equal(calls.length, 1);
    await p.click('a.tab[href="#library"]');
    const tabs = await p.$$eval('#boardTabs .chip', bs => bs.map(b => ({ text: b.textContent.trim(), name: b.getAttribute('aria-label') || b.textContent.trim() })));
    const heads = tabs.filter(t => /100 heads/.test(t.text));
    assert.equal(heads.length, 2, JSON.stringify(tabs));
    assert.notEqual(heads[0].name, heads[1].name, 'accessible names differ');
    assert.notEqual(heads[0].text, heads[1].text, 'visible labels differ');

    // Adding it again in yet another form finds your copy instead of a third board.
    await p.goto(srv.url + '/practice/#sources'); await H.appReady(p);
    await p.fill('#pinBoardUrl', 'pinterest.com/sketchhour/100-heads/'); await p.click('#pinBoardGo');
    // Sketch Hour's board matches first; your copy is reported through its own route
    assert.equal((await msg(p)).kind, 'info');
    assert.equal(calls.length, 1, 'no second fetch');

    // Your own board under a new address form: recognised as yours, refreshable.
    await p.fill('#pinBoardUrl', 'pinterest.com/artist/hands'); await p.click('#pinBoardGo');
    await p.waitForFunction(() => /Hands/.test(document.querySelector('#myPinList').textContent));
    await p.fill('#pinBoardUrl', 'https://www.pinterest.co.uk/Artist/Hands/?invite=1'); await p.click('#pinBoardGo');
    m = await msg(p);
    assert.match(m.text, /added this board already/);
    assert.equal(await p.locator('#myPinList li').count(), 2, 'still two boards of your own');
  } finally { await browser.close(); srv.stop(); }
});
