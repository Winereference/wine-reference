#!/usr/bin/env python3
# +200% project for wine, dish, cocktail, spirit and story pages (Diego, 27 Dec 2026: "Write 200% on each page").
# Measured in OWN TEXT (sentences of 4+ words found on no other page of the same folder; see tools/thin_report.py),
# because text repeated across pages adds nothing for readers or for AdSense.
# tools/xp-queue.json = [base_own_words, folder, slug, title, is_diegos_selection], base taken on 27 Dec 2026.
# Target: own words at least 3x base (+200%); a page counts as done at +190%.
# Usage (after node tools/build_pages.js):
#   python3 tools/xp_measure.py --next N   -> pages still under +190%, working order (Diego's Selection wines first, then the rest, thinnest first)
#   python3 tools/xp_measure.py --status   -> done / left per folder
#   python3 tools/xp_measure.py slug1 ...  -> base -> now (+%) for those slugs
import json,sys,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import importlib.util
spec=importlib.util.spec_from_file_location('tr','tools/thin_report.py')
Q=json.load(open('tools/xp-queue.json',encoding='utf8'))
def own_all(folders):
    import re,glob,collections,html
    src=open('tools/thin_report.py',encoding='utf8').read().split("if len(sys.argv)")[0]
    ns={}; exec(src,ns)
    out={}
    for f in folders:
        own,_=ns['folder'](f)
        for p,o in own.items(): out[(f,p.split('/')[1])]=o
    return out
a=sys.argv[1:]
O=own_all(sorted({x[1] for x in Q}))
g=lambda b,n:(n-b)/max(b,1)
if a and a[0]=='--next':
    todo=sorted([(0 if o else 1,b,f,s,t,O.get((f,s),0)) for b,f,s,t,o in Q if (f,s) in O and g(b,O[(f,s)])<1.9])
    print(len(todo),'pages left')
    for o,b,f,s,t,n in todo[:int(a[1])]: print(f'{f}/{s}\t{t}\town base {b}\tnow {n} (+{g(b,n):.0%})\ttarget {b*3}+')
elif a and a[0]=='--status':
    from collections import Counter
    d,l=Counter(),Counter()
    for b,f,s,t,o in Q:
        if (f,s) in O: (d if g(b,O[(f,s)])>=1.9 else l)[f]+=1
    for f in sorted(set(d)|set(l)): print(f,'done',d[f],'left',l[f])
else:
    S=set(a)
    for b,f,s,t,o in Q:
        if s in S: n=O.get((f,s),0); print(f'{f}/{s}: own {b} -> {n} (+{g(b,n):.0%})')
