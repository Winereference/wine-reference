# Region/grape +200% project (Diego, 23 Dec 2026). Usage: python3 tools/rg_measure.py [names...]
# Prints base words (before the project, from tools/rg-queue.json) -> current main-content words.
# With --next N: lists the next N queue pages that have no entry yet in data/grape-xs.json or data/region-xs.json.
import json,re,html,sys
import os
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sel=json.load(open(os.path.join(ROOT,'tools','rg-queue.json')))
if len(sys.argv)>2 and sys.argv[1]=='--next':
    done=set()
    for fn in ('grape-xs.json','region-xs.json'):
        try: done|=set(json.load(open(os.path.join(ROOT,'data',fn))))
        except Exception: pass
    todo=[x for x in sel if x[3] not in done]
    print(len(todo),'pages left')
    for x in todo[:int(sys.argv[2])]: print(x)
    sys.exit()
names=set(sys.argv[1:])
for n,d,s,nm in sel:
    if names and nm not in names: continue
    h=open(os.path.join(ROOT,d,s,'index.html')).read()
    m=re.search(r'<main[\s\S]*?</main>',h).group(0); m=re.sub(r'<(script|svg|nav)[\s\S]*?</\1>','',m)
    now=len(html.unescape(re.sub('<[^>]+>',' ',m)).split())
    print(f'{nm}: {n} -> {now} (+{(now-n)/n:.0%})')
