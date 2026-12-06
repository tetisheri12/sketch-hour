'use strict';
// SH-10: the Studio downloads. Checks dimensions, that guides are drawn into the guided crop only, that the
// comparison keeps the sketch's orientation, that the palette PNG and .swatches hold the shown colors, and
// that the brush kit is a valid archive. Importing into Procreate needs an iPad and a person.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const zlib = require('zlib');
const H = require('./harness');

// Reads a ZIP's central directory and checks every stored entry against its CRC.
function readZip(buf) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  assert.ok(e >= 0, 'end of central directory found');
  const n = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16); const out = {};
  for (let i = 0; i < n; i++) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50);
    const method = buf.readUInt16LE(p + 10), crc = buf.readUInt32LE(p + 16), size = buf.readUInt32LE(p + 20);
    const nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nl).toString('utf8');
    assert.equal(buf.readUInt32LE(off), 0x04034b50, name + ': local header');
    const lnl = buf.readUInt16LE(off + 26), lxl = buf.readUInt16LE(off + 28);
    const data = buf.slice(off + 30 + lnl + lxl, off + 30 + lnl + lxl + size);
    assert.equal(method, 0, name + ': stored'); assert.equal(zlib.crc32(data), crc, name + ': CRC matches');
    out[name] = data; p += 46 + nl + xl + cl;
  }
  return out;
}
function hsbToHex(h, s, v) {
  const f = n => { const k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return '#' + [f(5), f(3), f(1)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}
const hexDist = (a, b) => Math.max(...[1, 3, 5].map(i => Math.abs(parseInt(a.substr(i, 2), 16) - parseInt(b.substr(i, 2), 16))));

test('Studio exports are complete and correct', { skip: H.skip, timeout: 120000 }, async () => {
  const srv = await H.startServer(); const browser = await H.launch();
  try {
    const ctx = await browser.newContext({ acceptDownloads: true });
    const p = await ctx.newPage();
    const download = async sel => { const [d] = await Promise.all([p.waitForEvent('download'), p.click(sel)]); return { name: d.suggestedFilename(), buf: fs.readFileSync(await d.path()) }; };
    // decode an image file in the page: size and pixels at given fractions
    const pixels = (buf, mime, pts) => p.evaluate(async ([b64, mime, pts]) => {
      const img = new Image(); img.src = `data:${mime};base64,${b64}`; await img.decode();
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      return { w: c.width, h: c.height, px: pts.map(([fx, fy]) => Array.from(x.getImageData(Math.floor(fx), Math.floor(fy), 1, 1).data.slice(0, 3))) };
    }, [buf.toString('base64'), mime, pts]);

    await p.goto(srv.url + '/practice/#studio'); await H.appReady(p);
    await p.waitForFunction(() => !document.querySelector('#srcChips').textContent.includes('…'));

    // Analyze: palette PNG, .swatches, brush kit
    await p.click('#stModeSeg [data-mode=analyze]'); await p.click('#stSample');
    await p.waitForFunction(() => document.querySelector('#stCompBadge').textContent.includes('%'));
    await p.click('[data-sub=pal]');
    const shown = await p.$$eval('#stPalSwatches .st-swatch b', bs => bs.map(b => b.textContent.toUpperCase()));
    assert.ok(shown.length >= 3, 'swatches shown');

    const pal = await download('#stDlPalPng');
    assert.match(pal.name, /-palette\.png$/);
    const W = Math.max(640, shown.length * 110), pad = 24, gap = 10, bw = (W - pad * 2 - gap * (shown.length - 1)) / shown.length;
    const pp = await pixels(pal.buf, 'image/png', shown.map((_, i) => [pad + i * (bw + gap) + bw / 2, 125]));
    assert.deepEqual([pp.w, pp.h], [W, 260]);
    pp.px.forEach((rgb, i) => assert.ok(hexDist('#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase(), shown[i]) <= 2, `palette PNG swatch ${i} is ${shown[i]}`));

    const sw = await download('#stDlSwatches');
    assert.match(sw.name, /\.swatches$/);
    const swz = readZip(sw.buf);
    const doc = JSON.parse(swz['Swatches.json'].toString('utf8'));
    const got = doc[0].swatches.filter(Boolean).map(s => hsbToHex(s.hue, s.saturation, s.brightness));
    assert.equal(doc[0].swatches.length, 30, 'Procreate palette has 30 slots');
    assert.equal(got.length, shown.length);
    got.forEach((hx, i) => assert.ok(hexDist(hx, shown[i]) <= 2, `.swatches color ${i}: ${hx} vs ${shown[i]}`));

    await p.click('[data-sub=brush]');
    const kit = await download('#stDlBrushPack');
    const kz = readZip(kit.buf);
    const names = Object.keys(kz).sort();
    assert.ok(names.includes('Shape.png') && names.includes('Grain.png') && names.includes('Procreate-Brush-Recipe.txt') && names.some(n => n.endsWith('.swatches')), names.join());
    for (const n of ['Shape.png', 'Grain.png']) assert.deepEqual([...kz[n].slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], n + ' is a PNG');
    readZip(kz[names.find(n => n.endsWith('.swatches'))]);   // the nested palette is a valid archive too

    // Compose: a fixed 1:1 crop, with and without guides
    await p.click('#stModeSeg [data-mode=compose]');
    await p.click('#stRatios button >> text=1:1');
    await p.click('#stFix');
    const g = await download('#stDownload'), plain = await download('#stDownloadPlain');
    assert.equal(g.name, 'composition-with-guides.jpg'); assert.equal(plain.name, 'composition.jpg');
    const gi = await pixels(g.buf, 'image/jpeg', [[0, 0]]), pi = await pixels(plain.buf, 'image/jpeg', [[0, 0]]);
    assert.equal(gi.w, gi.h, 'guided crop is square'); assert.deepEqual([pi.w, pi.h], [gi.w, gi.h], 'same size with or without guides');
    // the guides are drawn on the thirds lines: compare a column of pixels on the 1/3 line
    const col = Array.from({ length: 20 }, (_, i) => [gi.w / 3, (i + 0.5) * gi.h / 20]);
    const ga = await pixels(g.buf, 'image/jpeg', col), pa = await pixels(plain.buf, 'image/jpeg', col);
    const diff = ga.px.reduce((a, c, i) => a + Math.abs(c[0] - pa.px[i][0]) + Math.abs(c[1] - pa.px[i][1]) + Math.abs(c[2] - pa.px[i][2]), 0) / col.length;
    console.log(`  crop ${gi.w}x${gi.h}; guide line differs from plain by ${diff.toFixed(1)} on average`);
    assert.ok(diff > 20, 'guides are in the guided export and not in the plain one');

    // Compare: a sketch that is red on the left and blue on the right keeps that orientation, also mirrored on screen
    await p.click('#stModeSeg [data-mode=compare]');
    const sk = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const x = c.getContext('2d'); x.fillStyle = '#ff0000'; x.fillRect(0, 0, 200, 300); x.fillStyle = '#0000ff'; x.fillRect(200, 0, 200, 300); return c.toDataURL('image/png').split(',')[1]; });
    await p.setInputFiles('#stSketchFile', { name: 'sketch.png', mimeType: 'image/png', buffer: Buffer.from(sk, 'base64') });
    await p.click('#stViewSeg [data-v=photo]');
    await p.fill('#stOpacity', '100');
    await p.click('#stMirrorBtn');   // mirror the screen view; the export must not be mirrored
    assert.equal(await p.getAttribute('#stMirrorBtn', 'aria-pressed'), 'true', 'screen view is mirrored');
    const cmp = await download('#stCmpDownload');
    assert.equal(cmp.name, 'sketch-check.jpg');
    const ci = await pixels(cmp.buf, 'image/jpeg', [[0, 0]]);
    const row = await pixels(cmp.buf, 'image/jpeg', [[ci.w * 0.25, ci.h / 2], [ci.w * 0.75, ci.h / 2]]);
    const [L, R] = row.px;
    console.log(`  comparison ${ci.w}x${ci.h}; left ${L}, right ${R}`);
    assert.ok(L[0] - L[2] > R[0] - R[2], 'left side is redder than the right: orientation kept');
  } finally { await browser.close(); srv.stop(); }
});
