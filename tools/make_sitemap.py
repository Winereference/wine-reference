"""Regenerate sitemap.xml: the home page (with image entries for every region/grape photo in PH)
plus every generated page folder (grapes/, regions/, spirits/, stories/, wine-library/, food-pairing/, glossary/ ...)
that contains an index.html, with that page's main image.
Run from the repo root after adding photos or rebuilding pages: python3 tools/make_sitemap.py
(node tools/build_pages.js runs it automatically.)"""
import re,os,datetime,hashlib,json,posixpath
from xml.sax.saxutils import escape
U='https://thewinereference.co.uk/'
today=datetime.date.today().isoformat()
s=open('index.html',encoding='utf-8').read()
ph=re.search(r'const PH=\{(.*?)\n\};',s,re.S).group(1)
ent=re.findall(r'^"([^"]+)":\["([^"]+)", "[^"]*", "[^"]*", "([^"]*)"\]',ph,re.M)
imgs=''.join(f'\n    <image:image><image:loc>{U}img/p/{escape(f)}</image:loc><image:title>{escape(k)}</image:title><image:caption>{escape(a)}</image:caption></image:image>' for k,f,a in ent)
urls=[f'''  <url>
    <loc>{U}</loc>
    <lastmod>{today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
    <image:image><image:loc>{U}img/og-wine-reference-douro-vineyards.jpg</image:loc><image:title>The Wine Reference</image:title></image:image>{imgs}
  </url>''']
pages=[]
# Real last-modified dates: tools/page-dates.json keeps {page: [content hash, last-change date, first-seen date]};
# the date only moves when the page changes; the first-seen date (JSON-LD datePublished) never moves.
DF='tools/page-dates.json'
try: PD=json.load(open(DF,encoding='utf-8'))
except Exception: PD={}
def lastmod(rel):
    h=hashlib.sha1(open(os.path.join(rel,'index.html'),'rb').read()).hexdigest()[:16]
    old=PD.get(rel)
    if not old: PD[rel]=[h,today,today]
    elif old[0]!=h: PD[rel]=[h,today,old[2] if len(old)>2 else old[1]]
    elif len(old)<3: PD[rel]=old+[old[1]]
    return PD[rel][1]
for root,dirs,files in os.walk('.'):
    dirs[:]=[d for d in dirs if not d.startswith('.') and d not in ('node_modules','img','tools','assets')]
    if root!='.' and 'index.html' in files:
        pages.append(root[2:].replace(os.sep,'/')+'/')
for rel in sorted(pages,key=lambda r:(r.count('/'),r)):
    h=open(os.path.join(rel,'index.html'),encoding='utf-8').read()
    lm=lastmod(rel)  # recorded for noindex pages too, so their JSON-LD dates stay stable
    if 'content="noindex' in h: continue  # thin pages hidden from Google until they grow
    # Image entries (SEO b, 30 Nov 2026): every content photo on the page (hero first; the About page lists all its photos),
    # falling back to a page-specific og:image. The logo/badge icon and the site-wide default og image are left out.
    il=[]
    for t in re.findall(r'<img\b[^>]*>',h):
        m=re.search(r'\bsrc="([^"]+)"',t)
        if not m or 'icon.svg' in m.group(1): continue
        u=m.group(1) if m.group(1).startswith('http') else U+posixpath.normpath(posixpath.join(rel,m.group(1)))
        if u not in il: il.append(u)
    m=re.search(r'<meta property="og:image" content="([^"]+)"',h)
    if not il and m and 'og-wine-reference' not in m.group(1): il.append(m.group(1))
    im=''.join(f'\n    <image:image><image:loc>{escape(u)}</image:loc></image:image>' for u in il)
    hub=rel.count('/')==1
    urls.append(f'''  <url>
    <loc>{U}{escape(rel)}</loc>
    <lastmod>{lm}</lastmod>
    <changefreq>{'daily' if hub else 'weekly'}</changefreq>
    <priority>{'0.8' if hub else '0.6'}</priority>{im}
  </url>''')
x='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n'+'\n'.join(urls)+'\n</urlset>\n'
open('sitemap.xml','w',encoding='utf-8').write(x)
PD={k:v for k,v in PD.items() if k in set(pages)}
json.dump(PD,open(DF,'w',encoding='utf-8'),indent=0,sort_keys=True)
print('sitemap: home +',len(pages),'pages,',len(ent)+1,'home images')
