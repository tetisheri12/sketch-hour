'use strict';
// SH-08: at phone widths with a touch pointer, nothing scrolls sideways, no control is cut off at the
// screen edge, and controls are big enough to tap (32px is the floor checked here; most are 44px).
// Native touch accuracy still needs a real phone.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness');

function audit(page, root) {
  return page.evaluate(root => {
    const vw = document.documentElement.clientWidth, out = { overflow: document.documentElement.scrollWidth - vw, clipped: [], small: [] };
    for (const el of (root ? document.querySelector(root) : document).querySelectorAll('button, input, select, [role=tab], .tab, .seg-link')) {
      const rc = el.getBoundingClientRect(); if (!rc.width || !rc.height) continue;
      let gone = false;
      for (let n = el; n; n = n.parentElement) { const cs = getComputedStyle(n); if (n.hidden || cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) { gone = true; break; } }
      if (gone) continue;
      // the custom file inputs are hidden behind labels; a range input's hit area is its box
      const nm = (el.id ? '#' + el.id : el.className) + ' "' + (el.getAttribute('aria-label') || el.textContent.trim()).slice(0, 20) + '"';
      // inside a sideways-scrolling strip (thumbnail rows) being off screen is expected
      let strip = false;
      for (let n = el.parentElement; n; n = n.parentElement) { const ox = getComputedStyle(n).overflowX; if ((ox === 'auto' || ox === 'scroll') && n.scrollWidth > n.clientWidth) { strip = true; break; } }
      if (!strip && (rc.right > vw + 1 || rc.left < -1)) out.clipped.push(nm);
      const tgt = el.closest('label') || el;
      const tr = tgt.getBoundingClientRect();
      if (Math.min(tr.width, tr.height) < 32) out.small.push(`${nm} ${Math.round(tr.width)}x${Math.round(tr.height)}`);
    }
    return out;
  }, root);
}

for (const vp of [{ width: 390, height: 844 }, { width: 360, height: 740 }, { width: 320, height: 568 }]) {
  test(`phone layout at ${vp.width}px`, { skip: H.skip, timeout: 120000 }, async () => {
    const srv = await H.startServer(); const browser = await H.launch();
    try {
      const ctx = await browser.newContext({ viewport: vp, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      const p = await ctx.newPage();
      const check = async (name, root) => {
        const r = await audit(p, root);
        assert.equal(r.overflow, 0, `${name}: page scrolls sideways by ${r.overflow}px`);
        assert.deepEqual(r.clipped, [], `${name}: controls cut off`);
        assert.deepEqual(r.small, [], `${name}: controls too small to tap`);
      };
      await p.goto(srv.url + '/practice/#library'); await H.appReady(p);
      await p.waitForFunction(() => !document.querySelector('#srcChips').textContent.includes('…'));
      await check('navigation', 'header');
      await check('References · My boards', '#v-library');
      await p.tap('#grid > *:first-child'); await p.waitForSelector('#viewer:not([hidden])');
      await check('reference viewer', '#viewer');
      await p.keyboard.press('Escape');
      await p.goto(srv.url + '/practice/#studio'); await H.appReady(p);
      await p.waitForFunction(() => !document.querySelector('#srcChips').textContent.includes('…'));
      for (const m of ['analyze', 'compose', 'compare']) {
        await p.tap(`#stModeSeg [data-mode=${m}]`);
        if (await p.isVisible('#stSample')) await p.tap('#stSample');
        if (m === 'compare') await p.setInputFiles('#stSketchFile', { name: 's.png', mimeType: 'image/png', buffer: H.tinyPng(3, 300, 400) });
        await p.waitForTimeout(600);
        await check('Studio ' + m, '#v-studio');
      }
      await p.goto(srv.url + '/practice/#learn/fig-1'); await H.appReady(p);
      await p.waitForSelector('.ln-exs .ln-ex');
      await check('Learn unit', '#v-learn');
    } finally { await browser.close(); srv.stop(); }
  });
}
