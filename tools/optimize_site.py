"""Publish-time speed optimisation. Run by .github/workflows/pages.yml on every push to main; it only changes the
published copy, never the repo, so index.html stays the single source of truth and the daily tasks keep editing it.

What it does to the published copy of index.html:
1. From the first large inline <script> in <body> onwards, every inline script (the ~1.5 MB of site data and the
   code that uses it) is moved, in the same order, into its own file under assets/js/ (file name = content hash,
   so browsers can cache it). A tiny loader adds them back just after the first paint, with async=false so they
   still run one after another in the original order. The page therefore shows its content straight away
   instead of waiting for all the data.
2. The home "Wine of the Day" card is filled immediately from a few days of picks inlined into the page.
3. Video posters outside the hero load only when their video is near the screen (data-poster).
Small inline scripts before the first large one (and all <head> scripts: consent, analytics, AdSense) stay as
they are.
Usage: python3 tools/optimize_site.py <src_dir> <out_dir>"""
import html, sys, os, re, shutil, hashlib, json, datetime

src, out = sys.argv[1], sys.argv[2]
if os.path.exists(out):
    shutil.rmtree(out)
shutil.copytree(src, out, ignore=shutil.ignore_patterns('.git', '.github', 'node_modules', 'tools'))

p = os.path.join(out, 'index.html')
s = open(p, encoding='utf-8').read()
b = s.find('<body')
head, body = s[:b], s[b:]
os.makedirs(os.path.join(out, 'assets', 'js'), exist_ok=True)

LARGE = 2000
files, moved = [], 0
started = False

# Big data blocks (const WL=[ ... ]; one entry per line) parse about twice as fast as JSON.parse('...') than as
# JavaScript literals. Convert every block of 8 KB or more that is valid JSON (after dropping trailing commas);
# anything else is left exactly as it was.
# The first entry may sit on the same line as the opening bracket (const E={"Weinviertel":[...],), as the daily
# tasks insert new entries at the start; the block may not run past the start of another top-level statement.
DATA_RE = re.compile(r'^(const|let|var) ([A-Za-z_$][\w$]*)=([\[{])\n?((?:(?!\n(?:const|let|var|function|class)\b).)*?)\n([\]}]);', re.S | re.M)
JSON_CONVERTED = []
CHUNK = 150000
def chunks(data):
    items = list(data.items()) if isinstance(data, dict) else list(data)
    sizes = [len(json.dumps(x, ensure_ascii=False, separators=(',', ':')).encode()) for x in items]
    n = sum(sizes) // CHUNK + (1 if sum(sizes) % CHUNK else 0)
    if n < 2:
        return [data]
    target, parts, cur, acc = sum(sizes) / n, [], [], 0
    for x, sz in zip(items, sizes):
        cur.append(x); acc += sz
        if acc >= target * (len(parts) + 1) and len(parts) < n - 1:
            parts.append(cur); cur = []
    parts.append(cur)
    return [dict(c) for c in parts] if isinstance(data, dict) else parts
def jsonify(code):
    def one(m):
        kw, name, op, inner, cl = m.groups()
        if len(inner) < 8000 or (op == '[') != (cl == ']'):
            return m.group(0)
        txt = op + re.sub(r',\s*$', '', inner.strip()) + cl
        try:
            data = json.loads(txt)
        except Exception:
            return m.group(0)
        JSON_CONVERTED.append((name, len(inner)))
        J = lambda d: "JSON.parse(" + json.dumps(json.dumps(d, ensure_ascii=False, separators=(',', ':')), ensure_ascii=False) + ")"
        # A very big block (the Wine Library is 750 KB) is split into parts of about CHUNK bytes, each in its own
        # file: the first part declares it, the rest append to it in order, so the browser parses it in several short
        # tasks instead of one long one (less blocking on phones). Parts are balanced, so each stays well over the
        # 30 KB "own file" limit below and none is left behind in the app script.
        parts = chunks(data)
        if len(parts) < 2:
            return f"{kw} {name}={J(data)};"
        out = [f"{kw} {name}={J(parts[0])};"]
        for c in parts[1:]:
            out.append(f"{name}.push.apply({name},{J(c)});" if isinstance(data, list) else f"Object.assign({name},{J(c)});")
        return '\n'.join(out)
    return DATA_RE.sub(one, code)

def rep(m):
    global started, moved
    attrs, code = m.group(1), m.group(2)
    if 'src=' in attrs or 'ld+json' in attrs or 'application/json' in attrs or not code.strip():
        return m.group(0)
    if not started and len(code) < LARGE:
        return m.group(0)          # small script before the data: keep inline, it runs during parsing as before
    started = True
    code = jsonify(code)
    # Give each converted data block its own file (loaded just before the rest of the script, in order), so the
    # browser works through the data in short tasks instead of one long one. Only whole top-level
    # "const X=JSON.parse(...);" lines are moved; JSON.parse has no side effects, so running it earlier is safe.
    keep = []
    for line in code.split('\n'):
        if re.match(r'^(?:(?:const|let|var) [A-Za-z_$][\w$]*=JSON\.parse\(".*"\)|([A-Za-z_$][\w$]*)\.push\.apply\(\1,JSON\.parse\(".*"\)\)|Object\.assign\([A-Za-z_$][\w$]*,JSON\.parse\(".*"\)\));$', line) and len(line) > 30000:
            hh = hashlib.sha1(line.encode()).hexdigest()[:10]
            nm = f'assets/js/data-{len(files)+1:02d}-{hh}.js'
            open(os.path.join(out, nm), 'w', encoding='utf-8').write(line + '\n')
            files.append(nm)
        else:
            keep.append(line)
    code = '\n'.join(keep)
    h = hashlib.sha1(code.encode()).hexdigest()[:10]
    name = f'assets/js/app-{len(files)+1:02d}-{h}.js'
    open(os.path.join(out, name), 'w', encoding='utf-8').write(code)
    files.append(name)
    moved += len(code.encode())
    return ''

body = re.sub(r'<script([^>]*)>(.*?)</script>', rep, body, flags=re.S)

# Start with every guide section hidden (the router shows the right one once the scripts run), so the browser does
# not lay out the whole 100,000-pixel guide on first paint. A tiny script after the last section shows the section
# a deep link points to straight away (same aliases as the router).
def _off(m):
    tag = m.group(0)
    return tag.replace('<section ', '<section class="off" ', 1) if 'class=' not in tag else re.sub(r'class="', 'class="off ', tag, count=1)
body = re.sub(r'<section id="[a-z-]+"[^>]*>', _off, body)
_last = body.rfind('</section>')
if _last > 0:
    _last += len('</section>')
    body = body[:_last] + ('<script>(function(){var h=decodeURIComponent(location.hash.slice(1)).split("/")[0],a={winemap:"regions",serving:"pairing",trips:"about",cocktails:"spirits"};'
        'h=a[h]||h;var e=h&&document.getElementById(h);if(!e||e.tagName!="SECTION")return;e.classList.remove("off");'
        '["home","back"].forEach(function(i){var x=document.getElementById(i);if(x)x.classList.toggle("off",i=="home")});'
        'var hd=document.querySelector("header.hero");if(hd)hd.classList.add("off")})()</script>') + body[_last:]

# Video posters (the trip clips in the About/Trips view, 40–240 KB each) are fetched by the browser as soon as the
# page loads, even while their section is hidden, and compete with the hero photo on phones. In the published copy
# they become data-poster and a tiny script sets each poster when its video comes within ~1.5 screens. Videos in
# the header hero keep their poster. The repo keeps poster= (the About page generator and the daily tasks use it).
_hero = re.search(r'<header class="hero".*?</header>', body, re.S)
_hs, _he = (_hero.start(), _hero.end()) if _hero else (-1, -1)
POSTERS = 0
def _poster(m):
    global POSTERS
    if _hs <= m.start() < _he or 'class="clip' not in m.group(0):
        return m.group(0)
    POSTERS += 1
    return m.group(0).replace(' poster="', ' data-poster="', 1)
body = re.sub(r'<video\b[^>]*\sposter="[^"]*"[^>]*>', _poster, body)
if POSTERS:
    k = body.rfind('</body>')
    body = body[:k] + ('<script>(function(){var v=[].slice.call(document.querySelectorAll("video[data-poster]"));'
        'function p(x){if(x.dataset.poster){x.poster=x.dataset.poster;x.removeAttribute("data-poster")}}'
        'if(!("IntersectionObserver" in window)){v.forEach(p);return}'
        'var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){p(e.target);io.unobserve(e.target)}})},{rootMargin:"1200px 0px"});'
        'v.forEach(function(x){io.observe(x)})})()</script>') + body[k:]

# Fill the home "This week" story card in the HTML, so it shows before the data scripts load.
mst = re.search(r'const ST=\[\n(.*?)\n\];', s, re.S)
if mst and 'id="storyh"' in body:
    today = datetime.date.today().isoformat(); best = None
    for line in mst.group(1).split('\n'):
        line = line.strip().rstrip(',')
        if not line.startswith('{'): continue
        try: o = json.loads(line)
        except Exception: continue
        if o.get('d', '') <= today and (best is None or o.get('d', '') > best.get('d', '')): best = o
    if best:
        E = lambda x: html.escape(str(x), quote=True)
        im = best.get('img') or []
        card = (f'<a class="hc wk sty" id="storyh" href="#stories/{E(best["id"])}">' +
                (f'<img class="hi" src="img/s/{E(im[0])}" alt="{E(im[3] if len(im) > 3 else "")}" loading="lazy" decoding="async" width="600" height="400">' if im else '') +
                f'<small>Wine story · {E(best.get("c", ""))}</small><b>{E(best["t"])}</b><span>{E(best.get("s", ""))}</span></a>')
        body = re.sub(r'<a class="hc wk sty" id="storyh" href="#stories">.*?</a>', lambda m: card, body, count=1, flags=re.S)

# Fill the home "Wine of the Day" card straight away (largest element on phones).
m = re.search(r'const WD=\{(.*?)\n\};', s, re.S)
if m and 'id="wotdh"' in body:
    t = datetime.date.today()
    keep = {(t + datetime.timedelta(days=d)).isoformat() for d in range(-1, 6)}
    D = {}
    for line in m.group(1).split('\n'):
        mm = re.match(r'\s*"(\d{4}-\d{2}-\d{2})":(\[.*\]),?\s*$', line)
        if mm and mm.group(1) in keep:
            try:
                D[mm.group(1)] = json.loads(mm.group(2))
            except Exception:
                pass
    if D:
        mini = ('<script>(function(){var D=' + json.dumps(D, ensure_ascii=False).replace('</', '<\\/') +
                ';var t=new Date(),k=t.getFullYear()+"-"+String(t.getMonth()+1).padStart(2,"0")+"-"+String(t.getDate()).padStart(2,"0"),'
                'w=D[k],h=document.getElementById("wotdh");if(!w||!h)return;'
                'var e=function(x){return String(x).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",\'"\':"&quot;"}[c]})};'
                'h.innerHTML="<small>Wine of the Day</small><b>"+e(w[8])+"</b><span>"+e(w[0])+" · "+e(w[2])+"</span>"})()</script>')
        i = body.find('id="wotdh"')
        j = body.find('</a>', i) + 4
        body = body[:j] + mini + body[j:]

if files:
    loader = ('<script>(function(){var f=' + json.dumps(files) + ';function go(){f.forEach(function(u){'
              'var s=document.createElement("script");s.src=u;s.async=false;if(u==f[f.length-1])s.onload=function(){if(window.__wrReady)__wrReady()};document.body.appendChild(s)})}'
              'function start(){if(window.requestAnimationFrame)requestAnimationFrame(function(){setTimeout(go,0)});else setTimeout(go,0)}'
              # On the home page, let the hero photo (the largest paint) appear before the big data scripts run.
              # Home page: the first screen is plain HTML, so load the guide's data on the first tap, key, scroll or
              # hash change, or when the browser is idle a moment after load. Deep links (#grapes...) load at once.
              'if(location.hash.replace("#","")){start();return}'
              # A tap on a button before the scripts have loaded has no handler yet: remember it and replay it once.
              'var pend=null,ready=0;function cap(e){if(!ready&&e.target&&e.target.closest){var t=e.target.closest("button,[role=button]");if(t)pend=t}}'
              'addEventListener("click",cap,true);window.__wrReady=function(){ready=1;removeEventListener("click",cap,true);if(pend&&pend.isConnected){var t=pend;pend=null;setTimeout(function(){t.click()},30)}};'
              'var on=0,E=["pointerdown","keydown","touchstart","wheel","scroll"];'
              'function fire(){if(on)return;on=1;'
              'E.forEach(function(n){removeEventListener(n,fire,{passive:true})});removeEventListener("hashchange",fire);start()}'
              'E.forEach(function(n){addEventListener(n,fire,{passive:true})});addEventListener("hashchange",fire);'
              'var idle=function(){setTimeout(function(){(window.requestIdleCallback||function(f){setTimeout(f,1)})(function(){fire()},{timeout:2500})},1200)};'
              'if(document.readyState=="complete")idle();else addEventListener("load",idle)})()</script>')
    k = body.rfind('</body>')
    body = body[:k] + loader + body[k:]

s = head + body
open(p, 'w', encoding='utf-8').write(s)
print(f'index.html: {len(s.encode())//1024} KB; {len(files)} scripts moved to assets/js ({moved//1024} KB)')
print('JSON.parse blocks:', ', '.join(f'{n} {k//1024}KB' for n,k in JSON_CONVERTED))
print('Data files:', sum(1 for f in files if '/data-' in f))
print('Video posters deferred:', POSTERS)
