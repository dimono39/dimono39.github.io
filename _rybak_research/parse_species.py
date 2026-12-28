# -*- coding: utf-8 -*-
import re, json, io, os

base = os.path.dirname(os.path.abspath(__file__))
src = os.path.join(base, 'species.md')
text = io.open(src, encoding='utf-8').read()

def clean(s):
    s = re.sub(r'\[(?:Ф|Р|К|!|Ф\]\[!|!\]\[Ф)\]', '', s)
    s = re.sub(r'\[(?:Ф|Р|К|!)\]', '', s)
    s = s.replace('**', '')
    s = re.sub(r'\[[^\]]+\]', '', s)
    s = re.sub(r'\s+', ' ', s).strip()
    s = s.strip(' ;')
    return s

parts = re.split(r'\n### (\d+)\. ', text)
# parts[0] preamble, then num, body, num, body...
profiles = []
for i in range(1, len(parts), 2):
    num = int(parts[i])
    body = parts[i+1]
    body = body.split('\n## ')[0]
    lines = body.splitlines()
    heading = lines[0].strip()
    m = re.match(r'(.+?) — \*(.+?)\*', heading)
    if m:
        name, latin = m.group(1), m.group(2)
    else:
        name, latin = heading, ''
    latin = latin.split(' (')[0]
    meta = {}
    bullets = {}
    for ln in lines[1:]:
        ln = ln.strip()
        if not ln or ln == '---':
            continue
        bm = re.match(r'^- \*\*(.+?)\*\*\s*(.*)$', ln)
        if bm:
            label = bm.group(1).strip().rstrip('.').strip()
            bullets[label] = clean(bm.group(2))
            continue
        pm = re.search(r'\*\*Семейство:\*\*\s*(.*?)\s*\*\*Статус:\*\*\s*(.*)$', ln)
        if pm:
            meta['family'] = clean(pm.group(1))
            meta['status'] = clean(pm.group(2))
    months = []
    for label, val in bullets.items():
        if 'Активность' in label:
            mm = re.findall(r'[ЯФМАИСОНД]\s*([0-3])', val)
            if len(mm) == 12:
                months = [int(x) for x in mm]
            break
    profiles.append({'num': num, 'name': name, 'latin': latin, 'meta': meta, 'bullets': bullets, 'months': months})

out = os.path.join(base, 'species_parsed.json')
io.open(out, 'w', encoding='utf-8').write(json.dumps(profiles, ensure_ascii=False, indent=2))
print('profiles', len(profiles))
for p in profiles:
    print('\n==', p['num'], p['name'], '|', p['latin'], '|', p['meta'].get('family'), '|', p['months'])
    print('  labels:', '; '.join(p['bullets'].keys()))
    for k in ['Распространение в регионе', 'Где искать летом', 'Где искать зимой', 'Наживки и приманки', 'Снасти и монтажи']:
        v = p['bullets'].get(k, '')
        if v:
            print('  ', k, '=>', v[:150])
