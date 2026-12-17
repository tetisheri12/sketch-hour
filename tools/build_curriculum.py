#!/usr/bin/env python3
"""Builds app/assets/curriculum.json from the curriculum text below, the rendered images in
app/refs/ and the museum picks in tools/museum.json. It also writes the public lesson pages: one page per
unit at /learn/<slug>/, the unit links on /curriculum/ and the lesson entries in sitemap.xml.

Run from the project folder:  python3 tools/build_curriculum.py
"""
import datetime, hashlib, html, json, os, re, shutil, struct, sys, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
REFS = os.path.join(ROOT, 'app', 'refs')
OUT = os.path.join(ROOT, 'app', 'assets', 'curriculum.json')
PAGE = os.path.join(ROOT, 'app', 'curriculum', 'index.html')
LESSONS = os.path.join(ROOT, 'app', 'learn')
SITEMAP = os.path.join(ROOT, 'app', 'sitemap.xml')
# Each unit's address and when its page last changed. Kept in the repo so an address never changes once it
# is out there, even if the unit is renamed in Notion. Edit a slug here only before it has been published.
PAGES = os.path.join(HERE, 'learn-pages.json')
SITE = 'https://sketchhour.com'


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
            f'<li><a href="/learn/{units[uid][1]["slug"]}/"><small>{esc(units[uid][0]["name"])} {units[uid][1]["level"]}</small>{esc(units[uid][1]["title"])}</a></li>' for uid in ids) + '</ul></li>'
        for i, ids in enumerate(cur['path']))
    tracks = ''.join(
        f'<section class="cur-track" id="{t["id"]}"><h3>{esc(t["name"])}</h3><p class="muted">{esc(t["blurb"])}</p><ol>' + ''.join(
            f'<li><a href="/learn/{u["slug"]}/"><b>{esc(u["title"])}</b></a><span>{esc(u["goal"])}</span></li>' for u in t['units']) + '</ol></section>'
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
  <div class="sec-head"><h2>The suggested path</h2><p>Each term takes three units from different tracks. Click a unit to read its lesson; every lesson opens in the app when you want to practice.</p></div>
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


# ------------------------------------------------------------------ lesson pages
TRACK_WORDS = {  # how people search for each track, used in a new unit's address
    'figure': 'figure-drawing', 'heads': 'drawing-heads', 'perspective': 'perspective-drawing',
    'value': 'light-and-value', 'color': 'color-and-light', 'composition': 'composition',
    'animals': 'drawing-animals', 'environments': 'drawing-environments',
}
BOARD_NAMES = {'poses': 'Poses', 'film': 'Film scenes', 'places': 'Places'}


def slugify(text):
    text = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode().lower().replace('&', ' and ')
    return re.sub(r'[^a-z0-9]+', '-', text).strip('-')


def new_slug(track, unit, taken):
    words = TRACK_WORDS.get(track['id'], slugify(track['name']))
    title = slugify(unit['title'])
    stem = words.split('-')[-1].rstrip('s')            # "drawing-animals" + "Animal gesture" -> "...-gesture"
    if title.split('-')[0].rstrip('s') == stem:
        title = '-'.join(title.split('-')[1:]) or title
    slug = f'{words}-{title}'
    if slug in taken:
        slug = f'{slug}-{unit["level"]}'
    return slug


def dlabel(s):
    s = round(s)
    if s < 60: return f'{s}s'
    if s % 60 == 0: return f'{s // 60}m'
    return f'{s // 60}m {s % 60}s'


def mins(sec):
    m = sec / 60
    return str(round(m * 10) / 10).rstrip('0').rstrip('.') if m < 10 else str(round(m))


def ex_meta(e, sets):
    """The same line the app shows under each exercise."""
    plan = ' + '.join(f'{n} × {dlabel(d)}' for n, d in e.get('plan', []))
    total = sum(n * d for n, d in e.get('plan', []))
    t = e['t']
    if t == 'session': return f"{sets[e['set']]['name']} · {plan} · {mins(total)} min" + (' · grayscale' if e.get('gray') else '')
    if t == 'board': return f"Your {BOARD_NAMES.get(e['board'], e['board'])} board · {plan} · {mins(total)} min"
    if t == 'study': return f"{sets[e['set']]['name']} · one reference · {e['min']} min study timer"
    if t == 'studio':
        return f"Studio · {sets[e['set']]['name']} · {e['min']} min" + (f" · {e['values']} values" if e.get('values') else '') + (' · color wheel' if e.get('colors') else '')
    return f"Timer · {e['min']} min · no reference"


def chrome():
    """The site's header and footer, taken from the curriculum page so every page shares them."""
    page = open(PAGE, encoding='utf-8').read()
    top = re.search(r'<body class="site">\s*(<header class="top">.*?</header>)', page, re.S).group(1)
    foot = re.search(r'(<footer class="site-foot">.*?</footer>)', page, re.S).group(1)
    return top, foot


def lesson_page(t, u, ctx):
    """One unit as a page anyone can find and read, with a way into the app to practice it."""
    esc = html.escape
    sets, top, foot = ctx['sets'], ctx['top'], ctx['foot']
    m = u.get('media') or {}
    url = f"{SITE}/learn/{u['slug']}/"
    title = f"{u['title']} · {t['name']} drawing lesson"
    desc = u['goal'] if len(u['goal']) <= 160 else u['goal'][:157].rsplit(' ', 1)[0] + '…'
    term = ctx['term'][u['id']]
    image = f"{SITE}/{m['guide']['src']}" if m.get('guide') else f'{SITE}/assets/og.png'
    img_alt = f"{u['diagram']['title']}: {u['diagram']['caption']}" if u.get('diagram') else f"Hand-drawn guide: {u['title']}"
    app = f"/practice/#learn/{u['id']}"

    def lst(tag, cls, items):
        return f'<{tag} class="{cls}">' + ''.join(f'<li>{esc(x)}</li>' for x in items) + f'</{tag}>'

    band = ''
    if m.get('guide') or m.get('clip'):
        g, c = m.get('guide'), m.get('clip')
        band = f'<section class="ln-band{" two" if g and c else ""}">'
        if g:
            band += (f'<figure class="ln-sheet"><img src="/{g["src"]}" width="{g["w"]}" height="{g["h"]}" alt="{esc(img_alt)}">'
                     + (f'<figcaption>{esc(u["diagram"]["caption"])}</figcaption>' if u.get('diagram') else '') + '</figure>')
        if c:
            poster = f' poster="/{c["poster"]}"' if c.get('poster') else ''
            band += f'<figure class="ln-clipbox"><video class="ln-clip" src="/{c["src"]}"{poster} muted playsinline controls preload="none" aria-label="Demo: {esc(u["title"])}"></video><figcaption>Watch it drawn</figcaption></figure>'
        band += '</section>'
    elif u.get('diagram'):
        band = f'<aside class="ln-idea"><b>{esc(u["diagram"]["title"])}</b><p>{esc(u["diagram"]["caption"])}</p></aside>'

    steps = u.get('steps') or []
    if m.get('steps'):
        how = '<ol class="ln-stepcards">' + ''.join(
            f'<li>' + (f'<img src="/{m["steps"][k]}" alt="Step {k + 1}: {esc(st)}" loading="lazy">' if k < len(m['steps']) else f'<span class="ln-stepnum">{k + 1}</span>')
            + f'<span>{esc(st)}</span></li>' for k, st in enumerate(steps)) + '</ol>'
    else:
        how = lst('ol', 'ln-steps', steps)

    exs = ''.join(
        f'<li class="ln-ex"><span class="ln-stepnum">{k + 1}</span><div><h3>{esc(e["title"])}</h3><span class="how">{esc(e["how"])}</span>'
        + (lst('ol', 'ln-ex-steps', e['steps']) if e.get('steps') else '')
        + f'<span class="meta">{esc(ex_meta(e, sets))}</span></div></li>'
        for k, e in enumerate(u['ex']))
    used = []
    for e in u['ex']:
        if e.get('set') and e['set'] not in used: used.append(e['set'])
    refs = ''.join(f'<li><b>{esc(sets[sid]["name"])}</b> <span class="ln-credit">{len(sets[sid]["items"])} images · {esc(sets[sid]["credit"])}</span></li>' for sid in used)

    more = ''
    if u.get('why'): more += f'<div><h2 class="lbl">Why this unit</h2><p>{esc(u["why"])}</p></div>'
    if u.get('look'): more += f'<div><h2 class="lbl">Look for</h2>{lst("ul", "ln-look", u["look"])}</div>'
    if u.get('mistakes'): more += f'<div><h2 class="lbl">Common mistakes</h2>{lst("ul", "ln-mistakes", u["mistakes"])}</div>'
    if t.get('rules'): more += f'<div><h2 class="lbl">Rules of {esc(t["name"].lower())}</h2>{lst("ol", "ln-rules", t["rules"])}</div>'
    if u.get('credit'):
        more += ('<p class="ln-method">Method from <a href="https://drawabox.com/" rel="noopener">Drawabox</a>: '
                 + ' · '.join(f'<a href="{esc(c["url"])}" rel="noopener">{esc(c["label"])}</a>' for c in u['credit']) + '</p>')

    prev, nxt = ctx['prev'].get(u['id']), ctx['next'].get(u['id'])
    nav = '<nav class="ln-nav" aria-label="Lessons">' + (
        f'<a class="btn" href="/learn/{prev[1]["slug"]}/" rel="prev">← {esc(prev[0]["name"])} {prev[1]["level"]} · {esc(prev[1]["title"])}</a>' if prev else '<span></span>') + (
        f'<a class="btn" href="/learn/{nxt[1]["slug"]}/" rel="next">{esc(nxt[0]["name"])} {nxt[1]["level"]} · {esc(nxt[1]["title"])} →</a>' if nxt else '<span></span>') + '</nav>'

    ld = [{
        '@context': 'https://schema.org', '@type': 'LearningResource', 'name': u['title'], 'headline': title,
        'description': u['goal'], 'url': url, 'image': image, 'inLanguage': 'en', 'isAccessibleForFree': True,
        'learningResourceType': 'Lesson', 'educationalLevel': f"{t['name']} level {u['level']} of {len(t['units'])}",
        'teaches': u['diagram']['title'] if u.get('diagram') else u['title'],
        'timeRequired': f"PT{sum(sum(n * d for n, d in e.get('plan', [])) // 60 or e.get('min', 0) for e in u['ex'])}M",
        'isPartOf': {'@type': 'Course', 'name': 'Sketch Hour drawing curriculum', 'url': f'{SITE}/curriculum/',
                     'description': 'A free drawing curriculum practiced with timed references.',
                     'provider': {'@type': 'Organization', 'name': 'Sketch Hour', 'url': f'{SITE}/'}},
        'provider': {'@type': 'Organization', 'name': 'Sketch Hour', 'url': f'{SITE}/'},
    }, {
        '@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': 'Curriculum', 'item': f'{SITE}/curriculum/'},
            {'@type': 'ListItem', 'position': 2, 'name': t['name'], 'item': f'{SITE}/curriculum/#{t["id"]}'},
            {'@type': 'ListItem', 'position': 3, 'name': u['title'], 'item': url}]
    }]
    ld_json = json.dumps(ld, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="referrer" content="no-referrer">
<!-- generated:lesson (tools/build_curriculum.py) - edit the unit in Notion, then rebuild -->
<title>{esc(title)} · Sketch Hour</title>
<link rel="canonical" href="{url}">
<meta name="description" content="{esc(desc)}">
<meta property="og:title" content="{esc(title)} · Sketch Hour">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:type" content="article">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{image}">
<meta property="og:image:alt" content="{esc(img_alt if m.get('guide') else 'Sketch Hour: your references, a timer, and an hour to draw')}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<script src="/assets/theme.js"></script>
<link rel="stylesheet" href="/assets/styles.css">
<link rel="stylesheet" href="/assets/site.css">
<link rel="stylesheet" href="/assets/learn.css">
<script type="application/ld+json">{ld_json}</script>
</head>
<body class="site">
{top}
<main>
<article class="wrap ln-unit lesson">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/curriculum/">Curriculum</a> <span aria-hidden="true">›</span> <a href="/curriculum/#{t['id']}">{esc(t['name'])}</a> <span aria-hidden="true">›</span> <span aria-current="page">{esc(u['title'])}</span></nav>
  <header class="ln-unit-head">
    <span class="lbl">{esc(t['name'])} · Level {u['level']} of {len(t['units'])} · Term {term}</span>
    <h1>{esc(u['title'])}</h1>
    <p>{esc(u['goal'])}</p>
    <div class="cta-row"><a class="btn primary big" href="{app}">Practice this unit in Sketch Hour</a></div>
  </header>
  {band}
  {f'<section class="ln-how"><h2 class="lbl">How to do it</h2>{how}</section>' if steps else ''}
  <section class="ln-ex-sec">
    <h2 class="lbl">Exercises</h2>
    {f'<aside class="ln-expect"><b>Struggling is normal</b><p>{esc(u["expect"])}</p></aside>' if u.get('expect') else ''}
    <ol class="ln-exs">{exs}</ol>
    <p><a class="btn primary" href="{app}">Start the exercises</a> <span class="muted">Free, in your browser. Each exercise runs with a timer and its references, and ticks itself off when you finish.</span></p>
  </section>
  {f'<section class="ln-checks"><h2 class="lbl">Before you move on</h2>{lst("ul", "ln-qs", u["checks"])}</section>' if u.get('checks') else ''}
  {f'<section class="ln-more-in">{more}</section>' if more else ''}
  {f'<section class="ln-refs"><h2 class="lbl">References in this unit</h2><ul class="ln-reflist">{refs}</ul></section>' if refs else ''}
  {nav}
</article>
</main>
{foot}
</body>
</html>
"""


def build_lessons(out):
    """Writes /learn/<slug>/ for every unit, keeps their addresses stable and lists them in the sitemap."""
    pages = json.load(open(PAGES, encoding='utf-8')) if os.path.exists(PAGES) else {}
    taken = {p['slug'] for p in pages.values()}
    for t in out['tracks']:
        for u in t['units']:
            if u['id'] not in pages:
                slug = new_slug(t, u, taken); taken.add(slug)
                pages[u['id']] = {'slug': slug}
            u['slug'] = pages[u['id']]['slug']
    term = {uid: i + 1 for i, ids in enumerate(out['path']) for uid in ids}
    by_id = {u['id']: (t, u) for t in out['tracks'] for u in t['units']}
    order = [uid for ids in out['path'] for uid in ids]
    top, foot = chrome()
    top = top.replace(' aria-current="page"', '')
    ctx = {'sets': out['sets'], 'top': top, 'foot': foot, 'term': term,
           'prev': {uid: by_id[order[i - 1]] for i, uid in enumerate(order) if i},
           'next': {uid: by_id[order[i + 1]] for i, uid in enumerate(order) if i + 1 < len(order)}}
    today = datetime.date.today().isoformat()
    live = set()
    for uid in order:
        t, u = by_id[uid]
        body = lesson_page(t, u, ctx)
        digest = hashlib.sha256(body.encode('utf-8')).hexdigest()[:16]
        p = pages[uid]
        if p.get('hash') != digest:
            p['hash'], p['lastmod'] = digest, today
        d = os.path.join(LESSONS, u['slug']); os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, 'index.html'), 'w', encoding='utf-8') as f:
            f.write(body)
        live.add(u['slug'])
    # a unit removed from the curriculum takes its page with it (only folders this script made)
    for name in (os.listdir(LESSONS) if os.path.isdir(LESSONS) else []):
        f = os.path.join(LESSONS, name, 'index.html')
        if name not in live and os.path.exists(f) and '<!-- generated:lesson' in open(f, encoding='utf-8').read():
            shutil.rmtree(os.path.join(LESSONS, name))
    with open(PAGES, 'w', encoding='utf-8') as f:
        json.dump(pages, f, ensure_ascii=False, indent=1, sort_keys=True); f.write('\n')
    update_sitemap([(f"{SITE}/learn/{by_id[uid][1]['slug']}/", pages[uid]['lastmod']) for uid in order])
    return len(live)


def update_sitemap(entries):
    """Replaces the lesson entries in sitemap.xml and keeps every other page as it is."""
    if not os.path.exists(SITEMAP):
        return
    xml = open(SITEMAP, encoding='utf-8').read()
    xml = re.sub(r'\s*<url><loc>' + re.escape(SITE) + r'/learn/[^<]*</loc>.*?</url>', '', xml)
    add = ''.join(f'\n  <url><loc>{loc}</loc><lastmod>{mod}</lastmod></url>' for loc, mod in entries)
    xml = xml.replace('\n</urlset>', add + '\n</urlset>')
    with open(SITEMAP, 'w', encoding='utf-8') as f:
        f.write(xml)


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
    n_pages = build_lessons(out)   # also gives every unit its slug, used by the app and the curriculum page
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    n_ex = len(seen_ex); n_img = sum(len(s['items']) for s in sets.values())
    if update_page(out): print(f'updated {PAGE}')
    print(f'wrote {n_pages} lesson pages in {LESSONS} and their sitemap entries')
    print(f'wrote {OUT}: {len(tracks)} tracks, {len(seen_units)} units, {n_ex} exercises, {len(sets)} sets, {n_img} images, {os.path.getsize(OUT) // 1024} KB')


if __name__ == '__main__':
    main()
