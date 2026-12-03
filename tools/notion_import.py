"""Turn the Notion curriculum pages into tools/curriculum-content.json, keeping existing unit and exercise IDs.

The curriculum is written in Notion ("Sketch Hour — Learn Curriculum"): one page with the suggested path table
and one page per track. Save each page's Notion-flavoured Markdown (as returned by the Notion API or MCP fetch)
into a folder as main.txt and track1.txt … track8.txt, then run:

    python3 tools/notion_import.py <folder>            # writes tools/curriculum-content.json and prints a report
    python3 tools/build_curriculum.py                   # writes app/assets/curriculum.json

Progress is saved by exercise ID, so an exercise keeps its ID when its title stays the same, or when it stays in the
same position with the same type. Removed exercises are listed in the report because their progress is dropped.
"""
import json, re, sys, html, os

HERE = os.path.dirname(os.path.abspath(__file__))
CONTENT = os.path.join(HERE, 'curriculum-content.json')
NOTION_DIR = sys.argv[1]
cur = json.load(open(CONTENT, encoding='utf-8'))
cur.setdefault('sets', None)
SETS = json.load(open(os.path.join(HERE, '..', 'app', 'assets', 'curriculum.json'), encoding='utf-8'))['sets']

TRACK_IDS = {1: 'figure', 2: 'heads', 3: 'perspective', 4: 'value', 5: 'color', 6: 'composition', 7: 'animals', 8: 'environments'}
TRACK_NAMES = {1: 'Figure', 2: 'Heads', 3: 'Perspective', 4: 'Light & value', 5: 'Color & light', 6: 'Composition', 7: 'Animals', 8: 'Environments'}
report = []

def clean(s):
    s = re.sub(r'</?(b|i|code|p|span)[^>]*>', '', s)
    s = html.unescape(s)
    s = s.replace('—', '-').strip() if False else s.strip()
    return re.sub(r'\s+', ' ', s)

def dur(tok):
    tok = tok.strip()
    m = re.fullmatch(r'(\d+)\s*s', tok)
    if m: return int(m.group(1))
    m = re.fullmatch(r'(\d+)\s*min', tok)
    if m: return int(m.group(1)) * 60
    raise ValueError(tok)

def parse_meta(meta):
    """'(Timed session · fig-gesture · 20 × 30s)' -> exercise fields"""
    parts = [clean(p) for p in meta.split('·')]
    kind = parts[0]
    e = {}
    rest = parts[1:]
    m = re.match(r'User board \((\w+)\)', kind)
    if m:
        e['t'] = 'board'; e['board'] = m.group(1)
    elif kind.startswith('Timed session'): e['t'] = 'session'
    elif kind.startswith('Single study'): e['t'] = 'study'
    elif kind.startswith('Studio'): e['t'] = 'studio'
    elif kind.startswith('Free'): e['t'] = 'free'
    else: raise ValueError('kind ' + kind)
    for p in rest:
        if p == 'grayscale': e['gray'] = True
        elif re.fullmatch(r'[a-z][a-z0-9-]+', p): e['set'] = p
        elif '×' in p:
            n, d = p.split('×'); e['plan'] = [[int(n), dur(d)]]
        elif re.fullmatch(r'\d+ min', p): e['min'] = int(p.split()[0])
        elif p == 'grayscale': e['gray'] = True
        elif re.fullmatch(r'\d values', p): e['values'] = int(p[0])
        elif p == 'color wheel': e['colors'] = True
        elif p == 'no reference': pass
        else: raise ValueError('meta part ' + p)
    return e

def section(body, label, nxt):
    """text after <b>label</b> up to the next bold section label"""
    m = re.search(r'<b>' + re.escape(label) + r'</b>\s*\n(.*?)(?=\n<b>(' + '|'.join(map(re.escape, nxt)) + r')</b>|\n<callout|\Z)', body, re.S)
    return m.group(1) if m else ''

LABELS = ['How to do it', 'Look for', 'Common mistakes', 'Exercises', 'Before you move on', 'Further reading', 'Method credit (Drawabox)']

def items(block, numbered=False):
    pat = r'^\s*\d+\.\s+(.*)$' if numbered else r'^- (?!\[)(.*)$'
    return [clean(x) for x in re.findall(pat, block, re.M)]

def parse_unit(body):
    u = {}
    head = body.split('\n', 1)[0]
    m = re.match(r'(.+?): (.+?)(?: · NEW)?$', clean(head))
    u['_head'] = m.group(1); u['title'] = m.group(2)
    u['id'] = re.search(r'<b>Unit ID:</b> <code>([\w-]+)</code>', body).group(1)
    u['_term'] = int(re.search(r'<b>Term:</b> (\d+) of', body).group(1))
    u['goal'] = clean(re.search(r'<b>Goal:</b>(.*)', body).group(1))
    u['why'] = clean(re.search(r'<b>Why this unit:</b>(.*)', body).group(1))
    dm = re.search(r'<b>Visual diagram:</b> <i>(.*?)</i> — (.*?)\n</callout>', body, re.S)
    if dm: u['diagram'] = {'title': clean(dm.group(1)), 'caption': clean(dm.group(2))}
    u['steps'] = items(section(body, 'How to do it', LABELS), numbered=True)
    u['look'] = items(section(body, 'Look for', LABELS))
    u['mistakes'] = items(section(body, 'Common mistakes', LABELS))
    ex = []
    exblock = section(body, 'Exercises', LABELS)
    lines = exblock.split('\n')
    for i, ln in enumerate(lines):
        mm = re.match(r'^- \[ \] <b>(.*?)</b> — (.*) <i>\((.*)\)</i>\s*$', ln)
        if not mm: continue
        e = {'title': clean(mm.group(1)), 'how': clean(mm.group(2))}
        meta = re.sub(r'</?i>|</?code>', '', mm.group(3))
        e.update(parse_meta(meta))
        sub = []
        for ln2 in lines[i + 1:]:
            s2 = re.match(r'^\s{2,}- (.*)$', ln2)
            if s2: sub.append(clean(s2.group(1)))
            else: break
        if sub: e['steps'] = sub
        ex.append(e)
    u['ex'] = ex
    u['checks'] = [clean(x) for x in re.findall(r'^- \[ \] (?!<b>)(.*)$', section(body, 'Before you move on', LABELS), re.M)]
    em = re.search(r'<b>Struggling is normal:</b>(.*?)\n</callout>', body, re.S)
    if em: u['expect'] = clean(em.group(1))
    cr = re.findall(r'- \[([^\]]+)\]\((https?://[^)]+)\)', section(body, 'Method credit (Drawabox)', LABELS))
    if cr: u['credit'] = [{'label': a, 'url': b} for a, b in cr]
    if '<b>Further reading</b>' in body: report.append(f"{u['id']}: 'Further reading' (book list) left out on purpose")
    return u

old_units = {u['id']: (t, u) for t in cur['tracks'] for u in t['units']}
new_tracks = []
for n in range(1, 9):
    txt = open(f'{NOTION_DIR}/track{n}.txt', encoding='utf-8').read()
    content = txt.split('<content>', 1)[1]
    blurb = clean(re.search(r'^\s*<i>(.*?)</i>', content.strip(), re.S).group(1))
    rules = re.search(r'<callout icon="🧭"[^>]*>\s*<b>Rules of Perspective\s*</b>(.*?)</callout>', content, re.S)
    bodies = re.findall(r'<toggle heading="h3">\n(.*?)\n</toggle>', content, re.S)
    tid = TRACK_IDS[n]
    old_t = next((t for t in cur['tracks'] if t['id'] == tid), None)
    track = {'id': tid, 'name': TRACK_NAMES[n], 'blurb': blurb}
    if rules: track['rules'] = items(rules.group(1), numbered=True)
    units = []
    for lvl, b in enumerate(bodies, 1):
        u = parse_unit(b)
        u['level'] = lvl
        old = old_units.get(u['id'], (None, None))[1]
        if old is None: report.append(f"{u['id']}: NEW unit ({u['title']})")
        elif old.get('title') != u['title']: report.append(f"{u['id']}: title '{old.get('title')}' -> '{u['title']}'")
        # keep exercise ids: same title, else same position with the same type, else a new letter
        old_ex = old['ex'] if old else []
        used = set()
        for i, e in enumerate(u['ex']):
            pick = next((o['id'] for o in old_ex if o['title'] == e['title'] and o['id'] not in used), None)
            if not pick and i < len(old_ex) and old_ex[i]['t'] == e['t'] and old_ex[i]['id'] not in used:
                pick = old_ex[i]['id']
                if old_ex[i]['title'] != e['title']: report.append(f"{pick}: kept id, '{old_ex[i]['title']}' -> '{e['title']}' (progress carries over)")
            if not pick:
                k = 0
                while True:
                    cand = u['id'] + 'abcdefghijklmnop'[k]
                    if cand not in used and cand not in {o['id'] for o in old_ex}: break
                    k += 1
                pick = cand; report.append(f"{pick}: NEW exercise '{e['title']}'")
            used.add(pick); e['id'] = pick
            if e.get('set') and e['set'] not in SETS: report.append(f"{pick}: reference set '{e['set']}' does not exist")
        for o in old_ex:
            if o['id'] not in used: report.append(f"{o['id']}: REMOVED exercise '{o['title']}' (its progress is dropped)")
        u.pop('_head'); term = u.pop('_term')
        u['_term'] = term
        units.append(u)
    track['units'] = units
    new_tracks.append(track)

# path: terms from the units' term numbers, in track order of the Notion path table
order = ['figure', 'heads', 'perspective', 'value', 'color', 'composition', 'animals', 'environments']
terms = {}
for t in new_tracks:
    for u in t['units']:
        terms.setdefault(u['_term'], []).append(u['id'])
main = open(f'{NOTION_DIR}/main.txt', encoding='utf-8').read()
names = {f"{t['name']} {u['level']}": u['id'] for t in new_tracks for u in t['units']}
path = []
for row in re.findall(r'^\| Term (\d+) \|(.*)\|\s*$', main, re.M):
    cells = [c for c in row[1].split('|')]
    ids = []
    for c in cells:
        mm = re.search(r'<b>(.+?):</b>', c)
        key = html.unescape(mm.group(1)).replace('&amp;', '&')
        if key not in names: raise SystemExit('path name not found: ' + key)
        ids.append(names[key])
    path.append(ids)
for t in new_tracks:
    for u in t['units']:
        if not any(u['id'] in r for r in path): report.append(f"{u['id']}: not in the suggested path")
        if path[u['_term'] - 1].count(u['id']) == 0: report.append(f"{u['id']}: term in its page ({u['_term']}) differs from the path table")
for t in new_tracks:
    for u in t['units']: u.pop('_term')

# unit key order like the existing file
KEYS = ['id', 'title', 'level', 'goal', 'why', 'diagram', 'steps', 'look', 'mistakes', 'ex', 'checks', 'expect', 'credit']
for t in new_tracks:
    t['units'] = [{k: u[k] for k in KEYS if k in u} for u in t['units']]
out = {'pace': cur['pace'], 'tracks': new_tracks, 'path': path}
json.dump(out, open(CONTENT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(f"wrote {CONTENT}: {len(new_tracks)} tracks, {sum(len(t['units']) for t in new_tracks)} units, "
      f"{sum(len(u['ex']) for t in new_tracks for u in t['units'])} exercises, {len(path)} terms")
print('\n'.join(report) if report else 'no changes to report')
