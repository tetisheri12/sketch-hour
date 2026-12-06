'use strict';
// SH-01: completions recorded in two tabs that were open at the same time must both survive,
// next to the history that was already saved, and a completion logged twice must stay one entry.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness');

const BASELINE = [
  // an older entry without an id, as saved before entries had one
  { kind: 'session', label: 'Earlier session', secs: 150, poses: 5, at: Date.now() - 86400000 },
  { id: 'timer:earlier', kind: 'timer', label: 'Timer', secs: 60, rounds: 1, at: Date.now() - 3600000 }
];

test('practice log keeps entries from two tabs and the saved history', { skip: H.skip, timeout: 120000 }, async () => {
  const srv = await H.startServer();
  const browser = await H.launch();
  try {
    const ctx = await browser.newContext();
    const seed = await ctx.newPage();
    await seed.goto(srv.url + '/robots.txt');
    await H.seedMeta(seed, { log: BASELINE, pins: [], learn: { done: {}, secs: {} }, hidden: {} });
    await seed.close();

    // Both tabs load the same saved history before either one finishes anything.
    const a = await ctx.newPage(), b = await ctx.newPage();
    await b.clock.install();
    await a.goto(srv.url + '/practice/#timer'); await H.appReady(a);
    await b.goto(srv.url + '/practice/#practice'); await H.appReady(b);

    // Tab A: a 6-second standalone timer, typed into the custom fields.
    await a.fill('#tMin', '0'); await a.fill('#tSec', '6'); await a.press('#tSec', 'Enter');
    assert.equal(await a.textContent('#tDigits'), '00:06');
    await a.click('#tStart');
    await a.waitForFunction(() => /Done/.test(document.querySelector('#tLabel').textContent), null, { timeout: 15000 });

    // Tab B: a timed practice session of two 30-second poses, run on a fake clock.
    await b.click('#modeSeg [data-mode=fixed]');
    await b.click('#durChips .chip >> text=30s');
    await b.click('#countChips .chip >> text=5');
    await b.click('#startBtn');
    await b.clock.runFor(5 * 30 * 1000 + 2000);
    await b.waitForSelector('#plEnd:not([hidden])');
    // Finishing the same session again (a second click on End) must not add a second entry.
    await b.evaluate(() => document.querySelector('#plEndBtn').click());

    // A fresh tab sees everything.
    await a.waitForTimeout(300);
    const fresh = await ctx.newPage();
    await fresh.goto(srv.url + '/practice/'); await H.appReady(fresh);
    const log = await H.readLog(fresh);
    const labels = log.map(e => e.label);
    assert.ok(labels.includes('Earlier session'), 'old entry without id survives: ' + labels);
    assert.ok(log.some(e => e.id === 'timer:earlier'), 'old timer entry survives');
    assert.equal(log.filter(e => e.kind === 'timer' && e.secs === 6).length, 1, 'tab A timer logged once: ' + JSON.stringify(log));
    assert.equal(log.filter(e => e.kind === 'session' && e.label !== 'Earlier session').length, 1, 'tab B session logged once');
    assert.equal(log.length, 4);
    // and the fresh tab shows them in its recent list
    assert.equal(await fresh.locator('#recent li').count(), 4);
  } finally { await browser.close(); srv.stop(); }
});

test('a checked exercise in one tab survives a save from another tab', { skip: H.skip, timeout: 120000 }, async () => {
  const srv = await H.startServer();
  const browser = await H.launch();
  try {
    const ctx = await browser.newContext();
    const a = await ctx.newPage(), b = await ctx.newPage();
    await b.clock.install();
    await a.goto(srv.url + '/practice/#learn/fig-1'); await H.appReady(a);
    await b.goto(srv.url + '/practice/#timer'); await H.appReady(b);
    await a.waitForSelector('.ln-exs .ln-ex');
    await a.check('.ln-exs .ln-ex:nth-child(2) input[type=checkbox]');
    await a.waitForTimeout(300);
    // tab B, which loaded before the check, finishes a 1-minute timer
    await b.click('#tPresets .chip >> text=1m'); await b.click('#tStart'); await b.clock.runFor(62000);
    await b.waitForFunction(() => /Done/.test(document.querySelector('#tLabel').textContent));
    await b.waitForTimeout(300);
    const fresh = await ctx.newPage();
    await fresh.goto(srv.url + '/practice/#learn/fig-1'); await H.appReady(fresh);
    await fresh.waitForSelector('.ln-exs .ln-ex');
    assert.equal(await fresh.isChecked('.ln-exs .ln-ex:nth-child(2) input[type=checkbox]'), true, 'exercise still checked');
    assert.equal((await H.readLog(fresh)).filter(e => e.kind === 'timer').length, 1);
    // the still-open tab A shows tab B's entry without a reload
    await a.evaluate(() => { location.hash = '#practice'; });
    await a.waitForFunction(() => document.querySelectorAll('#recent li').length === 1);
  } finally { await browser.close(); srv.stop(); }
});
