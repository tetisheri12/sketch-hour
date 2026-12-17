'use strict';
// The public lesson pages written by tools/build_curriculum.py: one per unit, findable and linked.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const APP = path.join(__dirname, '..', 'app');
const cur = JSON.parse(fs.readFileSync(path.join(APP, 'assets', 'curriculum.json'), 'utf8'));
const units = cur.tracks.flatMap(t => t.units.map(u => ({ t, u })));
const sitemap = fs.readFileSync(path.join(APP, 'sitemap.xml'), 'utf8');
const curPage = fs.readFileSync(path.join(APP, 'curriculum', 'index.html'), 'utf8');

test('every unit has its own lesson page', () => {
  const slugs = new Set();
  for (const { t, u } of units) {
    assert.match(u.slug || '', /^[a-z0-9-]+$/, u.id + ' has a slug');
    assert.ok(!slugs.has(u.slug), 'slug is unique: ' + u.slug); slugs.add(u.slug);
    const f = path.join(APP, 'learn', u.slug, 'index.html');
    assert.ok(fs.existsSync(f), 'page exists for ' + u.id);
    const html = fs.readFileSync(f, 'utf8');
    const url = `https://sketchhour.com/learn/${u.slug}/`;
    assert.ok(html.includes(`<link rel="canonical" href="${url}">`), u.id + ' canonical');
    assert.match(html, /<title>[^<]+ · Sketch Hour<\/title>/);
    assert.match(html, /<meta name="description" content="[^"]{20,}">/);
    assert.equal((html.match(/<h1>/g) || []).length, 1, u.id + ' has one h1');
    assert.ok(html.includes(`href="/practice/#learn/${u.id}"`), u.id + ' links into the app');
    for (const e of u.ex) assert.ok(html.includes(e.title.replace(/&/g, '&amp;')), `${u.id} lists exercise "${e.title}"`);
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    assert.equal(ld[0]['@type'], 'LearningResource'); assert.equal(ld[0].url, url);
    assert.equal(ld[1]['@type'], 'BreadcrumbList');
    assert.ok(sitemap.includes(`<loc>${url}</loc>`), u.id + ' in sitemap');
    assert.ok(curPage.includes(`href="/learn/${u.slug}/"`), u.id + ' linked from /curriculum/');
    if (u.media && u.media.guide) assert.match(html, new RegExp(`<img src="/${u.media.guide.src}"[^>]+alt="[^"]{5,}"`), u.id + ' guide drawing with alt text');
  }
  const pages = fs.readdirSync(path.join(APP, 'learn'));
  assert.equal(pages.length, units.length, 'no leftover lesson folders');
});

test('lesson addresses stay as recorded', () => {
  const rec = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', 'learn-pages.json'), 'utf8'));
  for (const { u } of units) assert.equal(rec[u.id].slug, u.slug, u.id);
});
