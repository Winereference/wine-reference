#!/usr/bin/env python3
"""Thin-page report for the generated pages.
'Own text' = words in sentences of 4+ words that appear on no other page of the same folder
(text inside <main>, without nav, script, style or svg).
Usage: python3 tools/thin_report.py            -> counts per folder
       python3 tools/thin_report.py --list wine-library [N]  -> thinnest pages: own_words slug title
Run after node tools/build_pages.js."""
import re, glob, sys, collections, html
F = ['wine-library','food-pairing','regions','grapes','cocktails','spirits','stories','careers']
def main_text(h):
    m = re.search(r'<main.*?</main>', h, re.S); h = m.group(0) if m else h
    h = re.sub(r'<(script|style|svg|nav)[^>]*>.*?</\1>', ' ', h, flags=re.S)
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', h)))
def folder(f):
    texts, titles = {}, {}
    for p in glob.glob(f + '/*/index.html'):
        h = open(p, encoding='utf8').read()
        t = re.search(r'<h1[^>]*>(.*?)</h1>', h, re.S)
        titles[p] = html.unescape(re.sub(r'<[^>]+>', '', t.group(1))).strip() if t else ''
        texts[p] = [s.strip() for s in re.split(r'(?<=[.!?])\s+', main_text(h)) if len(s.split()) >= 4]
    cnt = collections.Counter(s for v in texts.values() for s in set(v))
    return {p: sum(len(s.split()) for s in v if cnt[s] == 1) for p, v in texts.items()}, titles
if len(sys.argv) > 2 and sys.argv[1] == '--list':
    own, titles = folder(sys.argv[2]); n = int(sys.argv[3]) if len(sys.argv) > 3 else 50
    for p, o in sorted(own.items(), key=lambda x: x[1])[:n]:
        print(o, p.split('/')[1], titles[p], sep='\t')
else:
    print('folder\tpages\town<100\town<250')
    for f in F:
        own, _ = folder(f)
        if own: print(f, len(own), sum(o < 100 for o in own.values()), sum(o < 250 for o in own.values()), sep='\t')
