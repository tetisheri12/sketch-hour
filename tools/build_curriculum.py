#!/usr/bin/env python3
"""Builds app/assets/curriculum.json from the curriculum text below, the rendered images in
app/refs/ and the museum picks in tools/museum.json.

Run from the project folder:  python3 tools/build_curriculum.py
"""
import html, json, os, re, struct, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
REFS = os.path.join(ROOT, 'app', 'refs')
OUT = os.path.join(ROOT, 'app', 'assets', 'curriculum.json')
PAGE = os.path.join(ROOT, 'app', 'curriculum', 'index.html')


def webp_size(path):
    with open(path, 'rb') as f:
        d = f.read(40)
    if d[12:16] == b'VP8 ':
        w, h = struct.unpack('<HH', d[26:30]); return w & 0x3fff, h & 0x3fff
    if d[12:16] == b'VP8L':
        b = d[21:25]; v = int.from_bytes(b, 'little'); return (v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1
    if d[12:16] == b'VP8X':
        return int.from_bytes(d[24:27], 'little') + 1, int.from_bytes(d[27:30], 'little') + 1
    raise ValueError(path)


# ------------------------------------------------------------------ reference sets
LOCAL = {
    'fig-gesture': 'Mannequin poses',
    'fig-foreshort': 'Mannequin from high and low',
    'head-lines': 'Head forms with construction lines',
    'head-forms': 'Head forms, turned and tilted',
    'head-light': 'Head forms in strong light',
    'forms-light': 'Simple forms in one light',
    'still-life': 'Still lifes in light, middle and dark',
    'persp-boxes': 'Boxes in one, two and three point',
    'persp-cyl': 'Cylinders and ellipses',
    'persp-scenes': 'Rooms and streets',
    'color-forms': 'Colored forms in warm and cool light',
}
MUSEUM = {
    'm-figures': ('figures', 'Master figure drawings'),
    'm-heads': ('heads', 'Master heads and portraits'),
    'm-values': ('values', 'Master value drawings'),
    'm-color': ('color', 'Still lifes and interiors in color'),
    'm-landscape': ('landscape', 'Landscapes and seascapes'),
    'm-composition': ('composition', 'Scenes with people'),
    'm-animals': ('animals', 'Animals'),
}

# ------------------------------------------------------------------ curriculum
# The text and structure of the curriculum live in tools/curriculum-content.json, imported from Notion with
# tools/notion_import.py. Drawings and demo clips for each unit are found by file name in app/assets/img/learn/:
#   <unit>-guide.webp     the hand-drawn guide sheet for the unit (2:1 landscape)
#   <unit>-clip.mp4       a short demo time-lapse (optional <unit>-clip.webp as its still)
#   <unit>-step-1.webp …  small sketches for the "How to do it" steps, numbered from 1
CONTENT = os.path.join(HERE, 'curriculum-content.json')
LEARN_IMG = os.path.join(ROOT, 'app', 'assets', 'img', 'learn')


def unit_media(uid):
    """Which drawings and clips exist for a unit, by file name."""
    if not os.path.isdir(LEARN_IMG):
        return None
    have = set(os.listdir(LEARN_IMG))
    m = {}
    if f'{uid}-guide.webp' in have:
        w, h = webp_size(os.path.join(LEARN_IMG, f'{uid}-guide.webp'))
        m['guide'] = {'src': f'assets/img/learn/{uid}-guide.webp', 'w': w, 'h': h}
    if f'{uid}-clip.mp4' in have:
        m['clip'] = {'src': f'assets/img/learn/{uid}-clip.mp4'}
        if f'{uid}-clip.webp' in have:
            m['clip']['poster'] = f'assets/img/learn/{uid}-clip.webp'
    steps, n = [], 1
    while f'{uid}-step-{n}.webp' in have:
        steps.append(f'assets/img/learn/{uid}-step-{n}.webp'); n += 1
    if steps:
        m['steps'] = steps
    return m or None


def page_body(cur):
    """The generated part of the /curriculum/ web page."""
    esc = html.escape
    units = {u['id']: (t, u) for t in cur['tracks'] for u in t['units']}
    n_units = len(units); n_ex = sum(len(u['ex']) for _, u in units.values())
    n_img = sum(len(s['items']) for s in cur['sets'].values())
    n_rendered = sum(len(s['items']) for s in cur['sets'].values() if s['items'] and 'src' in s['items'][0])
    terms = ''.join(
        f'<li class="cur-term"><span class="cur-n">{i + 1}</span><ul>' + ''.join(
            f'<li><a href="/practice/#learn/{uid}"><small>{esc(units[uid][0]["name"])} {units[uid][1]["level"]}</small>{esc(units[uid][1]["title"])}</a></li>' for uid in ids) + '</ul></li>'
        for i, ids in enumerate(cur['path']))
    tracks = ''.join(
        f'<section class="cur-track" id="{t["id"]}"><h3>{esc(t["name"])}</h3><p class="muted">{esc(t["blurb"])}</p><ol>' + ''.join(
            f'<li><a href="/practice/#learn/{u["id"]}"><b>{esc(u["title"])}</b></a><span>{esc(u["goal"])}</span></li>' for u in t['units']) + '</ol></section>'
        for t in cur['tracks'])
    return f"""<!-- generated:curriculum (tools/build_curriculum.py) -->
<header class="page-head">
  <span class="lbl">Curriculum</span>
  <h1>A path through the skills of drawing</h1>
  <p>{len(cur['tracks'])} skill tracks and {n_units} units, each practiced with timed references. Follow the suggested order in {len(cur['path'])} terms, or pick any track.</p>
  <div class="cta-row"><a class="btn primary big" href="/practice/#learn">Start the curriculum</a></div>
</header>
<section class="stats">
  <div class="stat"><b>{n_units}</b><span class="stat-label">units in {len(cur['path'])} terms</span><p>Three units a term, mixing subjects so you don’t spend months on one. {esc(cur['pace'])}</p></div>
  <div class="stat"><b>{n_ex}</b><span class="stat-label">exercises</span><p>Timed poses, longer studies, Studio exercises you check against the reference, and drawing from memory.</p></div>
  <div class="stat"><b>{n_img}</b><span class="stat-label">references</span><p>{n_rendered} rendered for practice, and {n_img - n_rendered} public-domain master works from the Art Institute of Chicago.</p></div>
</section>
<section class="band-in">
  <div class="sec-head"><h2>The suggested path</h2><p>Each term takes three units from different tracks. Click a unit to open it in the app.</p></div>
  <ol class="cur-terms">{terms}</ol>
</section>
<section class="band-in">
  <div class="sec-head"><h2>The tracks</h2><p>Every track starts simple and ends with studies from the masters.</p></div>
  <div class="cur-tracks">{tracks}</div>
</section>
<!-- /generated:curriculum -->"""


def update_page(cur):
    if not os.path.exists(PAGE):
        return False
    page = open(PAGE, encoding='utf-8').read()
    new, n = re.subn(r'<!-- generated:curriculum.*?<!-- /generated:curriculum -->', lambda m: page_body(cur), page, flags=re.S)
    if n:
        open(PAGE, 'w', encoding='utf-8').write(new)
    return bool(n)


def main():
    sets = {}
    for sid, name in LOCAL.items():
        d = os.path.join(REFS, sid)
        files = sorted(f for f in os.listdir(d) if f.endswith('.webp'))
        items = []
        for f in files:
            w, h = webp_size(os.path.join(d, f))
            items.append({'src': f'refs/{sid}/{f}', 'w': w, 'h': h})
        sets[sid] = {'name': name, 'credit': 'Rendered by Sketch Hour', 'items': items}
    museum = json.load(open(os.path.join(HERE, 'museum.json'), encoding='utf-8'))
    for sid, (key, name) in MUSEUM.items():
        items = []
        for aid, image, title, artist, date, w, h in museum[key]:
            items.append({'aic': image, 'id': aid, 'w': w, 'h': h, 'title': title, 'artist': artist, 'date': date})
        sets[sid] = {'name': name, 'credit': 'Art Institute of Chicago, public domain (CC0)', 'items': items}

    content = json.load(open(CONTENT, encoding='utf-8'))
    tracks, path = content['tracks'], content['path']
    seen_units, seen_ex = set(), set()
    for tr in tracks:
        for lv, u in enumerate(tr['units'], 1):
            assert u.get('level', lv) == lv, (u['id'], u.get('level'), lv)
            u['level'] = lv
            assert u['id'] not in seen_units, u['id']; seen_units.add(u['id'])
            for e in u['ex']:
                assert e.get('id', '').startswith(u['id']), (u['id'], e.get('id'))
                assert e['id'] not in seen_ex, e['id']; seen_ex.add(e['id'])
                if 'set' in e: assert e['set'] in sets, e['set']
            media = unit_media(u['id'])
            if media: u['media'] = media
            else: u.pop('media', None)
    flat = [x for t in path for x in t]
    assert sorted(flat) == sorted(seen_units), set(seen_units) ^ set(flat)

    out = {'version': 1, 'pace': content['pace'], 'sets': sets, 'tracks': tracks, 'path': path}
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    n_ex = len(seen_ex); n_img = sum(len(s['items']) for s in sets.values())
    if update_page(out): print(f'updated {PAGE}')
    print(f'wrote {OUT}: {len(tracks)} tracks, {len(seen_units)} units, {n_ex} exercises, {len(sets)} sets, {n_img} images, {os.path.getsize(OUT) // 1024} KB')


if __name__ == '__main__':
    main()
