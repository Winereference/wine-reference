// Builds the static, search-engine-friendly pages from the data in index.html:
//   grapes/<slug>/, regions/<slug>/, spirits/<slug>/, stories/<slug>/  (one page per item)
//   grapes/, regions/, spirits/, stories/, wine-library/, food-pairing/, glossary/  (hub pages)
// then refreshes sitemap.xml (tools/make_sitemap.py).
// Run from the repo root after content changes:  node tools/build_pages.js
// Needs Playwright (preinstalled in the Claude cloud workspace). Never edit the generated folders by hand:
// they are deleted and rebuilt on every run. index.html stays the single source of truth, except for the wine trips and
// tastings: each one is a file in tools/trips/ (order.json = the order shown, newest first), which becomes trips/<slug>/ plus
// a picture-and-title pane in index.html between <!--TRIPS--> and <!--/TRIPS--> (written by this script, don't edit there).
const {chromium}=require('playwright');
const fs=require('fs'),path=require('path'),{execSync}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const SITE='https://thewinereference.co.uk/';
const OUT=['new-years-eve-wine','dry-january','burns-night-wine-whisky','valentines-day-wine','about','trips','contact','privacy','terms','grapes','regions','spirits','cocktails','stories','wine-library','food-pairing','glossary','careers','newsletter'];

const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const slug=t=>String(t).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[·']/g,'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const cut=(s,n)=>{s=String(s).replace(/\s+/g,' ').trim();return s.length<=n?s:s.slice(0,s.lastIndexOf(' ',n-1)).replace(/[,;:.]$/,'')+'…'};
const uniq=a=>[...new Set(a.filter(Boolean))];
// Titles: TT(candidate, shorter candidate, ...) keeps the main keyword first and returns the first candidate
// that fits in 60 characters (also trying '&' for 'and'), adding the brand only when the whole title still fits.
const SEOX=(()=>{try{return JSON.parse(require('fs').readFileSync(__dirname+'/seo_overrides.json','utf8'))}catch(e){return {}}})();
const BRAND=' | The Wine Reference',TMAX=60;
const amp=m=>m.replace(/ and /g,' & ');
const TT=(...c)=>{c=c.filter(Boolean).map(m=>String(m).replace(/\s+/g,' ').trim());for(const m0 of c)for(const m of uniq([m0,amp(m0)]))if(m.length<=TMAX)return m.length+BRAND.length<=TMAX?m+BRAND:m;return cut(amp(c[c.length-1]),TMAX)};
// Free-text titles (stories, guides, newsletters): the full title, else the part before the colon or dash.
// When neither fits, the title stops before a connecting word (", in, and, under…) instead of ending with "…".
const tstop=m=>{m=amp(String(m).replace(/\s*\([^)]*\)$/,''));if(m.length<=TMAX)return m;let b='';for(const x of m.matchAll(/, | – |: | (?=(?:&|in|under|for|from|with|at|on|that|which|who|became|becomes) )/gi)){if(x.index<=TMAX&&x.index>=25&&!/ & (?:\S+ )?\S+$/.test(m.slice(0,x.index)))b=m.slice(0,x.index)}return b||null};
const T=m=>{const h=String(m).split(/: | – | — /)[0];return TT(m,h.length>=20?h:null,tstop(m),m)};
// "a, b and c"
const AND=a=>a.length>1?a.slice(0,-1).join(', ')+' and '+a[a.length-1]:String(a[0]||'');
// Descriptions: DS(part, part, ...) joins whole sentences while they fit in 158 characters, skipping the ones that
// don't; a part can be a list of alternatives (longest first). A part is only cut short (with …) when the
// description would otherwise stay under 100 characters, and then preferably at the end of a clause (clause()),
// so that it still reads as a whole sentence.
const DMAX=158;
const sen=x=>{x=String(x||'').replace(/\s+/g,' ').trim();return !x||/[.!?…]$/.test(x)?x:x+'.'};
const splitS=x=>String(x||'').replace(/\s+/g,' ').trim().split(/(?<=[.!?])\s+(?=[A-Z"“‘(])/).filter(Boolean);
const CLB=/; |: | [–—] |, (?=(?:and(?! an? )|while|which|whose|where|who|so|but|with|from|known|home|famous|best known|set|settled|including|plus) )| (?=(?:whose|which|where|with|while|known for|famous for|such as) )|, (?=(?:[a-z]+ed|split|set|built|grown|made|run|spread|cut|led) (?:in|into|by|from|on|at|across|between|over|under|along|around|with|to|as) )/g;
const clause=(s,n,min=45)=>{s=String(s).replace(/\s+/g,' ').trim();let b='';
  for(const x of s.matchAll(CLB)){const a=s.slice(0,x.index).replace(/[,;:]$/,'');if(a.length>n-1)break;if(a.length<min)continue;
    const q=a.replace(/\([^()]*\)|“[^”]*”|"[^"]*"/g,'');if(/[()“”"]/.test(q))continue; // inside a bracket or quotation
    if(/ (?:and|or|but|than|that|as|is|are|was|were|not|even|only|best|drunk)$/i.test(a)||/\b(?:how|why|what|when|whether|not only|between|both) [^,;:]{0,30}$/i.test(a))continue; // unfinished thought
    if(/^ with/.test(s.slice(x.index))&&/(?:ed|ing|en|along|begins?|starts?|goes?|well|works?|pairs?|match(?:es)?|suits?|chimes?|partners?|sits?|copes?|stands? up)$/i.test(a))continue; // "paired with", "goes with"
    b=a}
  return b?b+'.':null};
const DS=(...parts)=>{let out='';for(const p of parts){const alts=(Array.isArray(p)?p:[p]).map(sen).filter(Boolean);if(!alts.length)continue;
  let done=false;for(const a of alts){const n=out?out+' '+a:a;if(n.length<=DMAX){out=n;done=true;break}}
  if(done)continue;
  // A part that doesn't fit ends at a clause if one fits; once the description is long enough (70+) it is
  // otherwise left out, so it never stops mid-phrase. Only a still-short description is cut with "…".
  const c=clause(alts[out?0:alts.length-1],DMAX-(out?out.length+1:0),out?25:45);if(c){out=out?out+' '+c:c;continue}
  if(out.length>=70)continue;
  out=out?out+' '+cut(alts[0],DMAX-out.length-1):cut(alts[alts.length-1],DMAX);break}
  return out};
const an=w=>/^[AEIOU]/i.test(w)?'an':'a';

async function loadData(){
  const b=await chromium.launch();const p=await b.newPage();
  await p.route('**/*',r=>r.request().url().startsWith('file:')?r.continue():r.abort());
  await p.goto('file://'+path.join(ROOT,'index.html'));await p.waitForTimeout(500);
  const d=await p.evaluate(()=>{const g=n=>{try{return eval(n)}catch(e){return null}};
    const gl=[...document.querySelectorAll('#az dt')].map(dt=>{const dd=dt.nextElementSibling;return [dt.textContent.trim(),dd&&dd.tagName=='DD'?dd.textContent.trim():'']});
    return {CPH:g('CPH')||{},DPH:g('DPH')||{},LL:g('LL')||{},E:g('E')||{},R:g('R'),G:g('G'),G0:g('G0').map(x=>x[0]),GD:g('GD'),K:g('K'),SUB:g('SUB'),CI:g('CI'),AP:g('AP'),PH:g('PH'),WL:g('WL'),DP:g('DP'),PC:g('PC'),
      SPR:g('SPR'),SPB:g('SPB'),SPD:g('SPD')||{},SPH:g('SPH')||{},SPC:g('SPC'),CK:g('CK')||[],ST:g('ST'),CG:g('CG')||[],NL:(window.MONEY||{}).newsletter||{},AS:(window.MONEY||{}).adsense||'',CF:(window.MONEY||{}).contactForm||'',GW:(typeof wsGrapeBlock=='function'?Object.fromEntries(G.map(x=>[x[0],wsGrapeBlock(x)])):{}),gl}});
  await b.close();return d}

let NL={},ASID='',CF='',HUB={},LLX={};
// Structured data (SEO d, 29 Nov 2026): every Article/Recipe gets publisher, image (falls back to the page's og:image) and
// dateModified from tools/page-dates.json (the sitemap's real last-change date); region Places get geo coordinates.
// SEO d (2 Dec 2026): datePublished comes from the third field of page-dates.json (the date the page first appeared,
// back-filled from git history); a brand-new page uses today for both dates. Diego's author entry links to the About page.
const TODAY=new Date().toISOString().slice(0,10);
let PDATES={};try{PDATES=JSON.parse(fs.readFileSync(path.join(ROOT,'tools/page-dates.json'),'utf8'))}catch(e){}
const PUB={"@type":"Organization","name":"The Wine Reference","url":"https://thewinereference.co.uk/","logo":{"@type":"ImageObject","url":"https://thewinereference.co.uk/assets/icon-192.png","width":192,"height":192}};
// Extra sections written by the daily tasks to make short pages fuller: "xs":[[heading, paragraph], ...] on WL, DP and CK items.
// SEO a (29 Nov 2026): the paragraphs get the same automatic links as stories (grapes, regions, glossary terms;
// first mention of each, at most LINKX.max per page) once linkStory exists. self = href of the page itself, never linked.
const LINKX={fn:null};
// First-hand notes (20 Dec 2026): "th":{"h":heading,"dt":"YYYY-MM-DD","p":[paragraphs],"im":[[file in img/h/ without .webp, alt],...],"to":[rel path, link text]}
// on WL and DP items. Diego's own photos and words, shown near the top of the page.
const TH=(o,up)=>{const t=o&&o.th;if(!t||!t.h||!Array.isArray(t.p))return '';const ims=Array.isArray(t.im)?t.im:[];
  const dt=t.dt?new Date(t.dt+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}):'';
  return `<section class="th"><h2>${esc(t.h)}</h2><p class="muted">By Diego Muntoni${dt?` · ${esc(dt)}`:''}</p>${ims.length?`<div class="thg">${ims.map(a=>`<img src="${up}img/h/${esc(a[0])}.webp" srcset="${up}img/h/${esc(a[0])}-sm.webp 450w, ${up}img/h/${esc(a[0])}.webp 900w" sizes="(max-width:760px) 50vw, 360px" alt="${esc(a[1])}" width="900" height="1200" loading="lazy" decoding="async">`).join('')}</div><p class="credit">Photos: Diego Muntoni, The Wine Reference</p>`:''}${t.p.map(p=>`<p>${esc(p)}</p>`).join('')}${Array.isArray(t.to)?`<p><a href="${up}${esc(t.to[0])}">${esc(t.to[1])} →</a></p>`:''}</section>`};
// Deeper region and grape sections (23 Dec 2026): data/region-xs.json and data/grape-xs.json map a region or grape
// name to [[heading, paragraph], ...]. Kept out of index.html so the home page stays light.
const RXS=(()=>{try{return JSON.parse(fs.readFileSync(path.join(ROOT,'data','region-xs.json'),'utf8'))}catch(e){return {}}})();
const GXS=(()=>{try{return JSON.parse(fs.readFileSync(path.join(ROOT,'data','grape-xs.json'),'utf8'))}catch(e){return {}}})();
const SXS=(()=>{try{return JSON.parse(fs.readFileSync(path.join(ROOT,'data','spirit-xs.json'),'utf8'))}catch(e){return {}}})();
const TXS=(()=>{try{return JSON.parse(fs.readFileSync(path.join(ROOT,'data','story-xs.json'),'utf8'))}catch(e){return {}}})();
const XSD=(m,k,up,self,linkStory)=>{const xs=((m||{})[k]||[]).filter(a=>Array.isArray(a)&&a[0]&&a[1]);if(!xs.length)return '';const lh=linkStory(xs.map(a=>a[1]),up,self,{gmax:5}).html;return '\n'+xs.map((a,i)=>`<h2>${esc(a[0])}</h2><p>${lh[i]}</p>`).join('\n')};
const XS=(o,up,self)=>{if(!(o&&Array.isArray(o.xs)))return '';const xs=o.xs.filter(a=>Array.isArray(a)&&a[0]&&a[1]);if(!xs.length)return '';
  const ps=LINKX.fn&&up?LINKX.fn(xs.map(a=>a[1]),up,self):xs.map(a=>esc(a[1]));return xs.map((a,i)=>`<h2>${esc(a[0])}</h2><p>${ps[i]}</p>`).join('\n')};
// AdSense / quality (28 Nov 2026): item pages with under 250 words of their own text are kept out of Google
// (noindex, still linked and visible) until the daily tasks make them longer. Hubs are always indexed.
const THIN_DIRS=/^(wine-library|food-pairing|grapes|regions|cocktails|spirits|glossary)\/[^/]+\/$/;
const thinPage=(rel,body)=>THIN_DIRS.test(rel)&&String(body).replace(/<svg[\s\S]*?<\/svg>|<script[\s\S]*?<\/script>/g,'').replace(/<[^>]+>/g,' ').split(/\s+/).filter(Boolean).length<(/^grapes\//.test(rel)?175:/^wine-library\//.test(rel)?200:/^cocktails\//.test(rel)?120:250); // grape pages with a full ten-section profile are complete at ~175+ words
const MENU=up=>[['grapes/','Grapes'],['regions/','Regions'],['wine-library/','Wine Library'],['food-pairing/','Food pairing'],['stories/','Stories'],['spirits/','Spirits'],['glossary/','Glossary']].map(([h,t])=>`<a href="${up}${h}">${t}</a>`).join('');
function page({rel,title,desc,keywords,h1,crumbs,body,img,imgAlt,jsonld}){
  {const ov=SEOX[rel];if(ov){if(ov.t)title=TT(ov.t);if(ov.d)desc=ov.d;if(jsonld&&jsonld.headline&&ov.t)jsonld.headline=ov.t}}
  if(title.length>TMAX||desc.length>DMAX)console.warn('too long for search results: '+rel+' title '+title.length+', description '+desc.length);
  const depth=rel.split('/').filter(Boolean).length, up='../'.repeat(depth), url=SITE+rel;
  const og=img?SITE+img:SITE+'img/og-wine-reference-douro-vineyards.jpg';
  const bc={"@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"The Wine Reference","item":SITE}].concat(crumbs.map((c,i)=>({"@type":"ListItem","position":i+2,"name":c[0],"item":SITE+c[1]})))};
  const il=HUB[rel]?(()=>{const seen=new Set(),it=[];const re=new RegExp('href="(?:\\.\\./)?('+rel.replace(/[-/]/g,m=>'\\'+m)+'[^"/#]+/)"','g');let m;while((m=re.exec(body))&&it.length<50){if(!seen.has(m[1])){seen.add(m[1]);it.push({"@type":"ListItem","position":it.length+1,"url":SITE+m[1]})}}return it.length?{"@type":"ItemList","name":h1,"numberOfItems":it.length,"itemListElement":it}:null})():null;
  if(jsonld&&/^(Article|Recipe)$/.test(jsonld['@type'])){jsonld={...jsonld};if(!jsonld.image)jsonld.image=og;if(jsonld['@type']=='Article'&&!jsonld.publisher)jsonld.publisher=PUB;const pd=PDATES[rel]||[],dm=pd[1]||TODAY;if(!jsonld.dateModified)jsonld.dateModified=dm;if(!jsonld.datePublished)jsonld.datePublished=pd[2]||dm;
    if(jsonld.author&&jsonld.author.name=='Diego Muntoni'&&!jsonld.author.url)jsonld.author={...jsonld.author,"url":SITE+'about/'};}
  if(jsonld&&jsonld['@type']=='Place'){const nm=String(jsonld.name||'').replace(/ wine region$/,'');const ll=LLX[nm];if(ll&&!jsonld.geo){jsonld={...jsonld,geo:{"@type":"GeoCoordinates","latitude":ll[0],"longitude":ll[1]}}}if(!jsonld.image)jsonld={...jsonld,image:og};}
  const ld={"@context":"https://schema.org","@graph":[bc].concat(jsonld?[jsonld]:[]).concat(il?[il]:[])};
  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="${up}assets/favicon-96.png" sizes="96x96" type="image/png">
<link rel="icon" href="${up}assets/favicon-48.png" sizes="48x48" type="image/png">
<link rel="icon" href="${up}assets/icon-192.png" sizes="192x192" type="image/png">
<link rel="icon" href="${up}assets/icon.svg" type="image/svg+xml"><link rel="icon" href="${up}assets/favicon-32.png" sizes="32x32" type="image/png"><link rel="apple-touch-icon" href="${up}assets/apple-touch-icon.png"><meta name="theme-color" content="#7a1f3d">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="keywords" content="${esc(keywords.join(', '))}">
<meta name="robots" content="${thinPage(rel,body)?'noindex, follow':'index, follow, max-image-preview:large'}">
<meta name="author" content="Diego Muntoni">
<link rel="canonical" href="${url}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="The Wine Reference">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${og}">
<meta property="og:locale" content="en_GB">
<meta name="twitter:card" content="summary_large_image">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600&family=Inter:wght@400;500;600&display=swap" rel="stylesheet" media="print" onload="this.media='all'"><noscript><link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600&family=Inter:wght@400;500;600&display=swap" rel="stylesheet"></noscript>
<link rel="stylesheet" href="${up}assets/pages.css">
${/^ca-pub-\d+$/.test(ASID)?`<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ASID}" crossorigin="anonymous"></script>\n`:''}<script type="application/ld+json">${JSON.stringify(ld).replace(/</g,'\\u003c')}</script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('consent','default',{ad_storage:'granted',ad_user_data:'granted',ad_personalization:'granted',analytics_storage:'granted'});gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied',wait_for_update:500,region:['AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IE','IT','LV','LT','LU','MT','NL','PL','PT','RO','SK','SI','ES','SE','IS','LI','NO','GB','CH']});gtag('js',new Date());gtag('config','G-7LNSJRE6G4');(function(){var t=document.createElement('script');t.async=1;t.src='https://www.googletagmanager.com/gtag/js?id=G-7LNSJRE6G4';document.head.appendChild(t)})();window.wrLoadGA=function(){};window.wrPrivacy=function(){window.googlefc=window.googlefc||{};googlefc.callbackQueue=googlefc.callbackQueue||[];googlefc.callbackQueue.push(function(){googlefc.showRevocationMessage()})};</script>
</head>
<body>
<header class="top"><a class="logo" href="${up}"><img src="${up}assets/icon.svg" alt="" width="26" height="26" style="vertical-align:-6px;margin-right:8px">The Wine Reference</a><nav class="mnav" aria-label="Main">${MENU(up)}</nav><a class="tip" href="https://ko-fi.com/winereference" target="_blank" rel="noopener">🍷 Support</a></header>
<nav class="mbar" aria-label="Sections">${MENU(up)}</nav>
<main class="wrap">
<p class="crumbs"><a href="${up}">Home</a>${crumbs.map((c,i)=>i<crumbs.length-1?` › <a href="${up}${c[1]}">${esc(c[0])}</a>`:` › ${esc(c[0])}`).join('')}</p>
<h1>${esc(h1)}</h1>
${HUB[rel]||''}${body}
${/^https:\/\//.test(NL.action||'')?`<div class="support nl"><h2>The Wine Reference newsletter</h2><p>New wines, stories and career guides, one email a week at most.</p><form method="post" target="_blank" action="${esc(NL.action)}" style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center"><label for="nle" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Email address</label><input type="email" id="nle" name="${esc(NL.field||'email')}" required autocomplete="email" placeholder="Your email address" style="flex:1 1 200px;min-width:0;padding:11px 14px;border-radius:999px;border:1px solid var(--line);background:var(--bg);color:var(--text);font:inherit"><button class="btn" type="submit" style="border:0;margin:0;cursor:pointer;font:600 15px Inter,sans-serif">Subscribe</button></form><p class="muted" style="font-size:12px;margin:8px 0 0">Over 18s only. Unsubscribe any time with one click. Your email is stored securely by ${esc(NL.provider||'our newsletter provider')} and never shared.</p></div>`:''}
<div class="shr"><b>Share this page</b><a href="https://wa.me/?text=${encodeURIComponent(h1+" · The Wine Reference "+url)}" target="_blank" rel="noopener" aria-label="Share on WhatsApp (opens in a new tab)">WhatsApp</a><a href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}" target="_blank" rel="noopener" aria-label="Share on Facebook (opens in a new tab)">Facebook</a><a href="https://x.com/intent/tweet?text=${encodeURIComponent(h1+" · The Wine Reference")}&amp;url=${encodeURIComponent(url)}" target="_blank" rel="noopener" aria-label="Share on X (opens in a new tab)">X</a><a href="https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}" target="_blank" rel="noopener" aria-label="Share on LinkedIn (opens in a new tab)">LinkedIn</a><a href="https://pinterest.com/pin/create/button/?url=${encodeURIComponent(url)}&amp;media=${encodeURIComponent(og)}&amp;description=${encodeURIComponent(h1)}" target="_blank" rel="noopener" aria-label="Share on Pinterest (opens in a new tab)">Pinterest</a><a href="mailto:?subject=${encodeURIComponent(h1+" · The Wine Reference")}&amp;body=${encodeURIComponent(url)}" aria-label="Share by email">Email</a></div>
<div class="support"><h2>Support The Wine Reference</h2><p>This guide is free, with no paywall. If it helped you choose a bottle, you can buy me a glass and keep it growing.</p><a class="btn" href="https://ko-fi.com/winereference" target="_blank" rel="noopener">🍷 Buy me a glass</a></div>
</main>
<footer><div class="in"><div class="cols"><div><b>The Wine Reference</b><p>A free wine guide by Diego Muntoni, head of bars and beverage, WSET Diploma, Graham's Port Ambassador.</p><p><a href="${up}">Open the interactive guide →</a></p></div>
<nav aria-label="Learn"><h2>Learn</h2><a href="${up}grapes/">Grape varieties</a><a href="${up}regions/">Wine regions</a><a href="${up}english-wine/">English and Welsh wine</a><a href="${up}english-christmas-food/">English Christmas food and wine</a><a href="${up}dry-january/">Dry January</a><a href="${up}burns-night-wine-whisky/">Burns Night</a><a href="${up}valentines-day-wine/">Valentine's Day wine</a><a href="${up}glossary/">Wine glossary</a><a href="${up}careers/">Sommelier careers</a></nav>
<nav aria-label="Explore"><h2>Explore</h2><a href="${up}wine-library/">Wine Library</a><a href="${up}food-pairing/">Food and wine pairing</a><a href="${up}spirits/">Spirits</a><a href="${up}cocktails/">Cocktails</a><a href="${up}stories/">Wine stories</a></nav>
<nav aria-label="About"><h2>About</h2><a href="${up}about/">About Diego</a><a href="${up}contact/">Contact</a><a href="${up}newsletter/">Newsletter</a><a href="${up}privacy/">Privacy policy</a><a href="${up}terms/">Terms of use</a></nav></div>
<p>For reference only. Please enjoy responsibly. Over 18s only (21 in the USA).</p></div></footer>
<div id="age" role="dialog" aria-modal="true" aria-labelledby="ageh"><div class="box"><div style="font-size:42px">🍷</div><h2 id="ageh" style="margin:6px 0 8px">Are you of legal drinking age?</h2><p class="muted" style="margin:0 0 12px">This guide is about alcohol and is for adults only: 18 or over in the UK, EU and most countries, 21 in the USA.</p><button id="agy" type="button">Yes, I am of legal drinking age</button><button id="agn" class="no" type="button">No</button><p id="agm" style="min-height:1.4em;color:var(--accent);font-size:14px;margin:8px 0 0"></p></div></div>
<script>(function(){var a=document.getElementById('age'),ok=false;try{ok=localStorage.getItem('ageOK')=='1'}catch(e){}if(ok||/bot|crawl|spider|slurp|mediapartners|adsbot|google-inspectiontool|bingpreview/i.test(navigator.userAgent))return;a.style.display='flex';document.body.style.overflow='hidden';
document.getElementById('agy').onclick=function(){try{localStorage.setItem('ageOK','1')}catch(e){}a.style.display='none';document.body.style.overflow=''};
document.getElementById('agn').onclick=function(){document.getElementById('agm').textContent='Sorry, you must be of legal drinking age to view this site.'}})();</script>
${/class="clip"/.test(body)?`<script>(function(){var vs=document.querySelectorAll('video.clip');if(!vs.length||matchMedia('(prefers-reduced-motion: reduce)').matches||(navigator.connection&&navigator.connection.saveData)||!('IntersectionObserver' in window))return;var go=function(v){if(!v.src)v.src=(innerWidth<760&&v.dataset.srcMobile)||v.dataset.src;var p=v.play();if(p)p.catch(function(){})};var io=new IntersectionObserver(function(es){es.forEach(function(e){e.isIntersecting?go(e.target):e.target.pause()})},{threshold:.2});vs.forEach(function(v){io.observe(v)})})();</script>`:''}
</body>
</html>
`}

function write(rel,html){const f=path.join(ROOT,rel,'index.html');fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,html)}

// ---------- WINE TRIPS AND TASTINGS (tools/trips/<slug>.html: a JSON comment with the details, then the page text) ----------
const TRIPS=JSON.parse(fs.readFileSync(path.join(__dirname,'trips','order.json'),'utf8')).map(k=>{const f=fs.readFileSync(path.join(__dirname,'trips',k+'.html'),'utf8'),e=f.indexOf('-->');
  return {...JSON.parse(f.slice(4,e)),slug:k,html:f.slice(e+3).trim()}});
const tripFig=t=>{const m=t.html.match(new RegExp('<figure[^>]*><a href="img/t/'+t.cover+'\\.webp"[\\s\\S]*?</figure>\\s*'));if(!m)throw new Error('trips/'+t.slug+': the cover photo must be one of the gallery photos');
  return {all:m[0],alt:m[0].match(/alt="([^"]*)"/)[1],cap:m[0].match(/<figcaption>([\s\S]*?)<\/figcaption>/)[1]}};
const tripPanes=(ts,up)=>`<div class="tpg">${ts.map(t=>`<a class="tp" href="${up}trips/${t.slug}/"><img src="${up}img/t/cover-${t.slug}.webp" alt="${tripFig(t).alt}" width="1050" height="700" loading="lazy" decoding="async"><b>${esc(t.title)}</b></a>`).join('\n')}</div>`;

(async()=>{
  {const f=path.join(ROOT,'index.html'),s=fs.readFileSync(f,'utf8'),n=s.replace(/<!--TRIPS-->[\s\S]*?<!--\/TRIPS-->/,()=>'<!--TRIPS-->'+tripPanes(TRIPS,'')+'<!--/TRIPS-->');if(!s.includes('<!--TRIPS-->'))throw new Error('index.html: the TRIPS markers are missing');if(n!==s)fs.writeFileSync(f,n)}
  const D=await loadData();LLX=D.LL||{};NL=D.NL||{};ASID=D.AS||"";CF=D.CF||"";
  for(const o of OUT)fs.rmSync(path.join(ROOT,o),{recursive:true,force:true});
  const {R,G,GD,K,SUB,CI,AP,PH,WL,DP,SPR,SPB,ST}=D;const GW=D.GW||{};HUB=require('./hub_intros.js')({G:G.length,R:R.length,C:new Set(R.map(r=>r[1])).size,WL:WL.length,DP:(DP||[]).length,CK:(D.CK||[]).length,SPB:(SPB||[]).length});
  // the app gives each bottle SVG a random id suffix; make it stable so unchanged grape pages stay byte-identical (real sitemap dates)
  // the app adds Math.random()*1e6 to the bottle ids (any number of digits); strip exactly that suffix so pages stay stable
  for(const k in GW){const b=GW[k]&&GW[k].bottle;const pre=k.replace(/[^a-z0-9]/gi,'').slice(0,16);const m=b&&b.match(/id="wsg([A-Za-z0-9]*)"/);if(m&&m[1].startsWith(pre)&&m[1].length>pre.length)GW[k].bottle=b.replace(new RegExp('(ws[gk])'+m[1]+'(?=[")])','g'),'$1'+pre)}const CK=D.CK||[];const SPD=D.SPD||{},SPH=D.SPH||{};
  const PHf=n=>PH&&PH[n];
  // grape name lookup incl. aliases ("Syrah / Shiraz" -> Syrah, Shiraz; "Prosecco (Glera)" -> Glera)
  const GS={},GA={};G.forEach(g=>{const s=slug(g[0]);GS[g[0]]=s;GA[g[0].toLowerCase()]=g[0];g[0].split(/\s*\/\s*|\s*\(\s*|\s*\)\s*|,\s*/).filter(x=>x.length>2).forEach(a=>{const k=a.toLowerCase();if(!GA[k])GA[k]=g[0]})});
  // SEO Tue (15 Dec 2026): local and foreign names of grapes that have their own page ("Listán Blanco" -> Palomino), so region,
  // appellation, wine and dish pages link to the grape and show its section. Only true synonyms (or members of the Muscat and
  // Malvasia families); left out on purpose: Argentine Bonarda, Picapoll, Traminer, Malvasia Nera, Leányka, Negramoll (different or disputed).
  const SYN={'Pinot Grigio':'pinot gris|grauburgunder|sivi pinot','Pinot Blanc':'weissburgunder|pinot bianco','Pinot Noir':'spätburgunder','Pinot Noir Précoce':'frühburgunder','Pinot Meunier':'meunier|schwarzriesling',
    'Chardonnay':'morillon','Tempranillo':'tinta roriz|aragonez|tinta de toro|tinta de toro / tempranillo','Palomino':'listán blanco','Viura':'macabeo','Carignan':'cariñena|mazuelo|carignano','Xarel·lo':'pansa blanca',
    'Muscat':'moscatel|moscato|moscato bianco|muscat of alexandria|zibibbo|moscatel de setúbal|muscat blanc à petits grains|muscat à petits grains|muscat de frontignan|gelber muskateller','Malvasia':'malvasía|malvazija',
    'Albariño':'alvarinho','Treixadura':'trajadura','Loureiro':'loureira','Mencía':'jaen','Fernão Pires':'maria gomes','Trincadeira':'tinta amarela','Alicante Bouschet':'garnacha tintorera','Garnacha Blanca':'grenache blanc',
    'Blaufränkisch':'kékfrankos|lemberger','Welschriesling':'olaszrizling','Blauer Portugieser':'portugieser','Schiava':'trollinger','Silvaner':'sylvaner','Chasselas':'gutedel','Savagnin':'heida','Roussanne':'bergeron',
    'Sangiovese':'nielluccio','Vermentino':'vermentinu|rolle','Inzolia':'ansonica|insolia','Verdicchio':'turbiana','Garganega':'grecanico','Trebbiano':'trebbiano toscano','Aglianico':'aglianico del vulture','Graciano':'cagnulari',
    'Cinsault':'ottavianello','Ribolla Gialla':'rebula','Mourvèdre':'mataro','Petite Sirah':'durif','Sémillon':'semillon','Carménère':'carmenère','Torrontés':'torrontés riojano','Vidal Blanc':'vidal'};
  const SYK={};for(const n in SYN)if(GS[n])SYN[n].split('|').forEach(a=>{SYK[a]=n;GA[a]=n});
  const gkey=t=>String(t).trim().toLowerCase().replace(/\(.*?\)/g,'').trim();
  const gfind=t=>GA[gkey(t)]||null;
  // the local names a list uses for grape n, e.g. " here as Listán Blanco" (spelling variants such as Semillon are not repeated)
  const gplain=t=>gkey(t).normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const here=(n,list)=>{const a=[...new Set((list||[]).filter(x=>SYK[gkey(x)]==n&&gplain(x)!=gplain(n)).map(x=>String(x).replace(/\(.*?\)/g,'').split('/')[0].trim()))];return a.length?`; here as ${a.join(', ')}`:''};
  // grapes to take dish ideas from: not Listán Blanco or the Muscat synonyms, because those dishes are matched to sherry and to sweet Muscat
  const gfood=list=>[...new Set(list.filter(x=>!['Palomino','Muscat'].includes(SYK[gkey(x)])).map(x=>gfind(x)).filter(Boolean))];
  const RS={};R.forEach(r=>RS[r[0]]=slug(r[0]));
  // SEO Sat (19 Dec 2026): a grape and a region can share a name (Cariñena, Cava), so those links get an accessible name that says which one it is
  // (applied to every finished page just before it is written, see AMBL below)
  const glink=(t,up)=>{const n=gfind(t);return n?`<a href="${up}grapes/${GS[n]}/">${esc(t.trim())}</a>`:esc(t.trim())};
  const rlink=(t,up)=>RS[t]?`<a href="${up}regions/${RS[t]}/">${esc(t)}</a>`:esc(t);
  const WSL=new Map();{const used=new Set();for(const w of WL){let s=slug(w.p+' '+w.w)||'wine',k=s,i=2;while(used.has(k))k=s+'-'+(i++);used.add(k);WSL.set(w,k)}}
  const wlink=(w,up)=>`<a href="${up}wine-library/${WSL.get(w)}/">${esc(w.p)} ${esc(w.w)}</a>`;
  const wineList=(ws,up)=>`<div class="grid">${ws.map(w=>`<div class="card"><div class="meta">${esc(w.s)} · ${esc(w.c)}${w.src=='oxo'?' · <span class="ds">Diego\'s Selection</span>':''}</div><h3>${wlink(w,up)}</h3><p class="muted">${rlink(w.r,up)}${w.a&&w.a!=w.r?' · '+esc(w.a):''} · ${w.g.map(x=>glink(x,up)).join(', ')}</p><p>${esc(w.n)}</p>${w.f?`<p><b>Food:</b> ${esc(w.f)}</p>`:''}</div>`).join('')}</div>`;
  const photo=(n,up,cls)=>{const p=PHf(n);return p?`<img class="hero${cls?' '+cls:''}" src="${up}img/p/${esc(p[0])}" alt="${esc(p[3]||n)}" width="600" height="400" fetchpriority="high" decoding="async"><p class="credit">Photo: <a href="https://unsplash.com/@${esc(p[2])}?utm_source=wine_reference&amp;utm_medium=referral" target="_blank" rel="noopener noreferrer">${esc(p[1])}</a> on Unsplash</p>`:''};
  const pages=[];
  // ---------- ABOUT and CONTACT (static copies for readers, search engines and AdSense reviewers) ----------
  {const src=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');const i=src.indexOf('<section id="about"'),j=src.indexOf('</section>',i);
   if(i>0&&j>i){let h=src.slice(src.indexOf('>',i)+1,j);
     h=h.replace(/<h2[^>]*>\s*About me\s*<\/h2>/i,'').replace(/\s(src|href|poster|data-src|data-src-mobile)="(?!https?:|mailto:|#|\/|data:)([^"]+)"/g,' $1="../$2"').replace(/href="#([^"]*)"/g,'href="../#$1"').replace(/<script[\s\S]*?<\/script>/g,'').replace(/\sid="/g,' data-id="');
     const rel='about/';
     const body=`<p class="lead">The Wine Reference is a free, independent guide to wine, spirits and cocktails, written and maintained by Diego Muntoni, head of bars and beverage in London, WSET Diploma holder and Graham's Port Ambassador.</p>
<h2>What the guide covers</h2><p>${G.length} grape varieties, ${R.length} wine regions with a map, ${WL.length} wines in The Wine Library, ${(DP||[]).length} food and wine pairings, ${CK.length} classic cocktails, ${(SPR||[]).length} spirit regions, a daily wine story, a wine history timeline, an A–Z glossary and guides for anyone building a career as a sommelier.</p>
<h2>How it is written</h2><p>Every grape, region and wine is checked against official appellation bodies, producers' own websites and respected wine publications, and written in our own words. Wines are real bottles from established producers; recipes are links to their original authors. Corrections are always welcome through the <a href="../contact/">contact page</a>.</p>
<div class="aboutcopy">${h}</div>`;
     pages.push([rel,page({rel,title:TT('About The Wine Reference and Diego Muntoni','About The Wine Reference'),desc:DS(`About The Wine Reference, a free wine guide by Diego Muntoni, head of bars and beverage in London.`,`WSET Diploma, Court of Master Sommeliers Certified and Graham's Port Ambassador.`),
       keywords:['Diego Muntoni','about The Wine Reference','sommelier London','head of bars and beverage','WSET Diploma','Graham\'s Port Ambassador'],h1:'About The Wine Reference',crumbs:[['About',rel]],body,
       jsonld:{"@type":"AboutPage","name":"About The Wine Reference","url":SITE+rel,"mainEntity":{"@type":"Person","name":"Diego Muntoni","jobTitle":"Head of Bars and Beverage","url":SITE+rel}}})]);}}
  // ---------- WINE TRIPS AND TASTINGS: hub + one page each ----------
  {const hub='trips/',lead='Visits to vineyards, cellars and tasting rooms, with photos and videos from each one.';
   pages.push([hub,page({rel:hub,title:TT('Wine Trips and Tastings'),desc:DS('Wine trips and tastings by Diego Muntoni: visits to vineyards, cellars and tasting rooms.','Photos and videos from each one.'),
     keywords:['wine trips','wine tastings','vineyard visits','Diego Muntoni'],h1:'Wine trips and tastings',crumbs:[['Trips and tastings',hub]],body:`<p class="lead">${lead}</p>\n${tripPanes(TRIPS,'../')}`,
     jsonld:{"@type":"CollectionPage","name":"Wine trips and tastings","url":SITE+hub,"hasPart":TRIPS.map(t=>({"@type":"Article","headline":t.title,"url":SITE+hub+t.slug+'/'}))}})]);
   for(const t of TRIPS){const rel=hub+t.slug+'/',up='../../',fig=tripFig(t),img=`img/t/cover-${t.slug}.webp`;
     const h=t.html.replace(fig.all,'').replace(/\s(src|href|poster|data-src|data-src-mobile)="(?!https?:|mailto:|#|\/|data:)([^"]+)"/g,' $1="'+up+'$2"');
     const body=`<div class="meta">${esc(t.meta)}</div>
<figure class="tph"><a href="${up}img/t/${t.cover}.webp" target="_blank" rel="noopener"><img class="hero" src="${up}${img}" alt="${fig.alt}" width="1050" height="700" fetchpriority="high" decoding="async"></a><figcaption>${fig.cap}</figcaption></figure>
<div class="trip">${h}</div>
<h2>More trips and tastings</h2>
${tripPanes(TRIPS.filter(x=>x!==t),up)}
<p><a class="btn" href="${up}trips/">All trips and tastings</a></p>`;
     pages.push([rel,page({rel,title:TT(t.seo,t.title),desc:t.desc,keywords:t.keywords,h1:t.title,crumbs:[['Trips and tastings',hub],[t.title,rel]],body,img,imgAlt:fig.alt,
       jsonld:{"@type":"Article","headline":t.title,"description":t.desc,"author":{"@type":"Person","name":"Diego Muntoni"},"mainEntityOfPage":SITE+rel}})]);}}
  {const rel='contact/';
   const body=`<p class="lead">Questions, corrections, wine or producer suggestions, trade enquiries or press: send a message and Diego will reply as soon as he can.</p>
${/^https:\/\/formspree\.io\/f\/[A-Za-z0-9]+$/.test(CF)?`<form id="cform" class="cform" method="POST" action="${esc(CF)}">
<label>Your name<input name="name" required autocomplete="name"></label>
<label>Your email<input name="email" type="email" required autocomplete="email"></label>
<label>Subject<select name="subject"><option>General question</option><option>Correction</option><option>Wine or producer suggestion</option><option>Trade or consultancy enquiry</option><option>Press</option></select></label>
<label>Message<textarea name="message" rows="7" required></textarea></label>
<input type="text" name="_gotcha" style="display:none" tabindex="-1" autocomplete="off">
<button class="btn" type="submit" style="border:0;cursor:pointer;font:600 15px Inter,sans-serif">Send message</button>
<p class="muted" id="cmsg" style="font-size:14px" aria-live="polite"></p>
</form>`:`<p><b>The contact form is being set up and will be here very soon.</b> In the meantime you can follow new wines and stories through the newsletter below.</p>`}
<p class="muted">You can also follow new wines and stories through the <a href="../newsletter/">newsletter</a>. See the <a href="../privacy/">privacy policy</a> for how messages are handled.</p>
<style>.cform{display:grid;gap:12px;max-width:560px}.cform label{display:grid;gap:4px;font-weight:600;font-size:14px}.cform input,.cform select,.cform textarea{font:inherit;font-weight:400;padding:10px 12px;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--text)}</style>
<script>(function(){var f=document.getElementById('cform');if(!f)return;var m=document.getElementById('cmsg');
f.addEventListener('submit',function(ev){ev.preventDefault();m.textContent='Sending…';
fetch(f.action,{method:'POST',body:new FormData(f),headers:{Accept:'application/json'}}).then(function(r){if(r.ok){f.reset();m.textContent='Thank you, your message has been sent. Diego will reply by email.'}else{m.textContent='Sorry, the message could not be sent. Please try again in a moment.'}}).catch(function(){m.textContent='Sorry, the message could not be sent. Please check your connection and try again.'})})})();</script>`;
   pages.push([rel,page({rel,title:TT('Contact The Wine Reference','Contact'),desc:'Contact The Wine Reference and Diego Muntoni: questions, corrections, wine suggestions, trade and press enquiries.',
     keywords:['contact The Wine Reference','contact Diego Muntoni','wine guide contact'],h1:'Contact',crumbs:[['Contact',rel]],body,jsonld:{"@type":"ContactPage","name":"Contact The Wine Reference","url":SITE+rel}})]);}
  // ---- shared helpers for richer pages ----
  const Ed=(D.E||{});
  const GR={};G.forEach(g=>GR[g[0]]=g);
  const STv=(ST||[]).filter(x=>x.d<=new Date().toISOString().slice(0,10));
  let storiesAbout=t=>{const re=new RegExp('\\b'+t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b','i');return STv.filter(x=>re.test(x.t+' '+x.s+' '+(x.b||[]).join(' '))).slice(0,4)};
  const storyChips=(xs,up)=>`<div class="chips">${xs.map(x=>`<a class="chip" href="${up}stories/${x.id}/">${esc(x.t)}</a>`).join('')}</div>`;
  // ---- automatic links inside story text (grapes, regions, appellations, glossary terms) ----
  // First mention of each target only, at most LMAX links per story; names (grapes, regions, appellations) are
  // matched case-sensitively and take priority over glossary terms. Story text is plain text, so no link can nest.
  const LMAX=8;
  const AUTO=(()=>{const T=new Map(),add=(term,o)=>{term=String(term).trim();if(term.length<3)return;const k=term.toLowerCase();const a=T.get(k)||[];a.push({term,...o});T.set(k,a)};
    const VSKIP=new Set(['Hunter','Eden','Clare','Edna','Casablanca']);// 'X Valley' is also matched as 'X' unless X is a common word or name
    // priority: 1 region, 2 grape, 3 appellation, 4 glossary
    const RSKIP=new Set(['Orange','Robertson']);// region names that are also common words (orange bitters, Orange curaçao; Alistair Robertson of Taylor's): never auto-linked
    R.forEach(r=>{if(RSKIP.has(r[0]))return;add(r[0],{p:1,cs:1,kind:'r',name:r[0],href:`regions/${RS[r[0]]}/`});const h=r[0].replace(/\s*\(.*?\)\s*/g,'').trim();if(h!=r[0])add(h,{p:1.5,cs:1,kind:'r',name:r[0],href:`regions/${RS[r[0]]}/`});
      const v=h.replace(/ Valley$/,'');if(v!=h&&v.length>=4&&!VSKIP.has(v))add(v,{p:1.6,cs:1,kind:'r',name:r[0],href:`regions/${RS[r[0]]}/`})});
    G.forEach(g=>{const n=g[0],o={cs:1,kind:'g',name:n,href:`grapes/${GS[n]}/`};add(n,{p:2,...o});
      const base=n.replace(/\s*\(.*?\)/g,'').trim();base.split(/\s*\/\s*/).forEach(a=>{if(a!=n)add(a,{p:2.5,...o})});
      const par=(n.match(/\((.*?)\)/)||[])[1];if(par&&!/,/.test(par))add(par,{p:2.5,...o})});
    const APSKIP=new Set(['Melissa','Amelia','Marino','Reno','Nus','Fara','Cori','Boca','Todi','Roma','Faro','Noto','Pergola','Vittoria','Colonia','Matino','Atina','Esino','Venezia','Modena','Vicenza','Assisi','Capri','Elba','Alba','Garda','Trento']);
    (AP||[]).forEach(a=>{if(!a.n||!RS[a.r]||APSKIP.has(a.n)||/[()]/.test(a.n))return;add(a.n,{p:3,cs:1,kind:'a',name:a.r,href:`regions/${RS[a.r]}/`})});
    const GSKIP=new Set(('Aroma Aspect Balance Bitter Blend Body Bung Buttery Cap Capsule Carafe Cellar Chalky Château Clone Clos Cloying Complex Cooked Cooperative Cordon Cork Côte Creamy Crisp Crust Dense Domaine Dry Dumb Earthy '+
      'Elegant Extract Fat Finish Firm Flabby Flat Fleshy Flight Floral Flowering Flute Green Hard Harvest Heady Hollow Hot Imperial Inky Integrated Juicy Lean Legs Length Lifted Lively Lush Mineral Must Nose Nutty Opulent '+
      'Palate Pipe Plush Polished Pressing Punt Quinta Racy Rainwater Rich Robust Round Ruby Rustic Silky Smoky Soft Spicy Stems Structure Supple Tart Texture Thin Tight Toast Trellis Vat Velvety Vineyard Weight Winemaker '+
      'Winery Woody Yeast Bodega Cantina Tenuta Weingut Cooperage Coupe Fiasco Governo Hang time Weight Toast').split(' '));
    (D.gl||[]).forEach(([t])=>{if(GSKIP.has(t))return;const href=`glossary/#${slug(t)}`;
      const forms=uniq([t.replace(/\s*\(.*?\)\s*/g,' ').trim(),...t.split(/\s*\/\s*/)]).filter(x=>x&&!/[()]/.test(x));
      forms.forEach(f=>add(f,{p:4,cs:/[A-Z]/.test(f.slice(1))||f.length<4?1:0,kind:'t',name:t,href}))});
    const terms=[...T.values()].flat().map(x=>x.term).sort((a,b)=>b.length-a.length);
    const re=new RegExp(`(?<![\\p{L}\\p{N}\\-’'])(?:${uniq(terms).map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')})(?:e?s)?(?![\\p{L}\\p{N}]|-\\p{L})`,'giu');
    const look=m=>{for(const k of [m,m.replace(/s$/i,''),m.replace(/es$/i,'')]){const c=(T.get(k.toLowerCase())||[]).filter(x=>!x.cs||x.term==k).sort((a,b)=>a.p-b.p);if(c.length)return c[0]}return null};
    return {re,look}})();
  // linkStory(paragraphs, up) -> {html:[...], related:[{kind,name,href}]}
  // opt.gmax (SEO a, 29 Nov 2026): at most this many glossary-term links per page (grape, region and wine pages use 5).
  const linkStory=(paras,up,self,opt={})=>{const found=[],seen=new Set(self?[self]:[]),rel=[],relSeen=new Set();
    paras.forEach((p,i)=>{for(const m of String(p).matchAll(AUTO.re)){const c=AUTO.look(m[0]);if(!c)continue;
      if((c.kind=='g'||c.kind=='r'||c.kind=='a')&&!relSeen.has(c.href)){relSeen.add(c.href);rel.push(c)}
      if(seen.has(c.href))continue;seen.add(c.href);found.push({i,at:m.index,len:m[0].length,c})}});
    const pick=new Set();{let gn=0;for(const f of found.slice().sort((a,b)=>(a.c.p>=4)-(b.c.p>=4)||a.i-b.i||a.at-b.at)){if(pick.size>=LMAX)break;
      if(f.c.kind=='t'){if(opt.gmax!=null&&gn>=opt.gmax)continue;gn++}pick.add(f)}}
    const html=paras.map((p,i)=>{p=String(p);const ms=found.filter(f=>f.i==i&&pick.has(f)).sort((a,b)=>a.at-b.at);let out='',pos=0;
      for(const f of ms){out+=esc(p.slice(pos,f.at))+`<a href="${up}${f.c.href}"${f.c.kind=='t'?' class="gl"':''}>${esc(p.substr(f.at,f.len))}</a>`;pos=f.at+f.len}
      return out+esc(p.slice(pos))});
    return {html,related:rel}};
  LINKX.fn=(paras,up,self)=>linkStory(paras,up,self).html;
  // ---- reverse links (SEO Mon, 7 Dec 2026): new grapes and stories get links from the related grape, region and dish pages ----
  // STREL: the pages each published story links to. storiesAbout(name, href) = stories that name the item or link to its page, newest first.
  const STREL=new Map(STv.map(x=>[x,new Set(linkStory([x.s,...(x.b||[])],'').related.map(c=>c.href))]));
  storiesAbout=(t,href)=>{const re=new RegExp('\\b'+t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b','i');
    return STv.filter(x=>re.test(x.t+' '+x.s+' '+(x.b||[]).join(' '))||(href&&STREL.get(x).has(href))).sort((a,b)=>b.d.localeCompare(a.d)).slice(0,4)};
  // GREL[grape] = {regs: regions named in its best-known regions or its "Where it grows" text, kin: grapes named in its "Origin and history"}
  const GREL={};for(const g of G){const n=g[0],d=(GD||{})[n]||{},regs=new Set();
    String(g[5]||'').split(',').map(x=>x.replace(/\(.*?\)/g,'').trim()).forEach(x=>{const y=RS[x]?x:x.replace(/^(East|West|North|South)\s+/,'');if(RS[y])regs.add(y)});
    if(d.w)linkStory([d.w],'').related.forEach(c=>{if((c.kind=='r'||c.kind=='a')&&RS[c.name])regs.add(c.name)});
    const kin=new Set(d.o?linkStory([d.o],'').related.filter(c=>c.kind=='g'&&c.name!=n).map(c=>c.name):[]);
    GREL[n]={regs,kin}}
  const dishesFor=names=>{const set=new Set(names);return (DP||[]).filter(x=>(x.g||[]).some(y=>set.has(gfind(y))))};
  const DSL=new Map();{const used=new Set();for(const x of (DP||[])){let b=slug(x.d)||'dish',k=b,i=2;while(used.has(k))k=b+'-'+(i++);used.add(k);DSL.set(x,k)}}
  const dishList=(xs,up)=>`<ul class="list">${xs.map(x=>`<li><a href="${up}food-pairing/${DSL.get(x)}/"><b>${esc(x.d)}</b></a>${x.n?`: ${esc(x.n)}`:''}</li>`).join('')}</ul>`;
  // SEO Tue (8 Dec 2026): on dish pages (st=true) each of the first four grapes also shows its structure line from the grape
  // profile (GD.st: body, tannin, acidity), which is what explains a food match; nothing is shown when a grape has no profile.
  const grapeLine=(n,up,st,names)=>{const g=GR[n];if(!g)return '';const t=st&&((GD||{})[n]||{}).st;return `<li><a href="${up}grapes/${GS[n]}/"><b>${esc(n)}</b></a> (${esc(String(g[1]).toLowerCase())}${esc(here(n,names))}): ${esc(String(g[4]||'').toLowerCase())}${g[5]?`. Best known in ${esc(g[5])}`:''}.${t?` <span class="muted">${esc(String(t).trim().replace(/([^.!?])$/,'$1.'))}</span>`:''}</li>`};
  // ---- Made in England and Wales page (29 Nov 2026): english-wine/ ----
  {const rel='english-wine/',up='../';
    const regs=R.filter(r=>r[1]=='England'||r[1]=='Wales');
    const UKG=['Chardonnay','Pinot Noir','Pinot Meunier','Bacchus','Seyval Blanc','Solaris','Pinot Noir Précoce','Reichensteiner','Rondo','Regent','Ortega','Madeleine Angevine','Phoenix'].filter(n=>GR[n]);
    const ws=WL.filter(w=>w.c=='England'||w.c=='Wales');
    const dp=(DP||[]).filter(x=>(x.b||[]).some(b=>/(England|Wales)\s*$/.test(String(b[2]||''))));
    const P=t=>`<p>${linkStory([t],up,rel).html[0]}</p>`;
    const SS='img/p/seven-sisters-chalk-cliffs-sunset-sussex-england-';
    const body=`<img class="hero wide" src="${up}${SS}1600.webp" srcset="${up}${SS}800.webp 800w, ${up}${SS}1600.webp 1600w" sizes="(max-width:760px) 100vw, 760px" alt="Seven Sisters chalk cliffs glowing at sunset on the Sussex coast, England" width="1600" height="1067" fetchpriority="high" decoding="async"><p class="credit">Photo: <a href="https://unsplash.com/@nervum?utm_source=wine_reference&amp;utm_medium=referral" target="_blank" rel="noopener noreferrer">Jack B</a> on Unsplash</p><p class="lead">England and Wales have become one of the most exciting new wine countries in Europe. A warming climate, chalk soils like those of Champagne and a new generation of growers have turned a hobby into a serious industry, led by traditional-method sparkling wine.</p>
<h2>A young wine country</h2>${P('Vines were grown in England in Roman and medieval times, but the modern industry only took off from the 1990s, when growers in Sussex, Kent and Hampshire planted Chardonnay, Pinot Noir and Pinot Meunier on chalk and greensand. England now has more than 1,000 vineyards and Wales over 50, together covering more than 4,800 hectares (WineGB, 2025). Most vines grow in the south-east, the warmest and driest part of the country.')}
<h2>Why the sparkling wine works</h2>${P('A cool, long growing season keeps acidity high in the grapes, which is exactly what traditional-method sparkling wine needs. The wines are made like Champagne, with a second fermentation in bottle and long ageing on the lees, which gives fine bubbles and toasty, brioche notes. The chalk of the South Downs and the North Downs is part of the same geological seam that runs under Champagne.')}
<h2>Still wines and new grapes</h2>${P('Still wines are a growing part of the story. Bacchus gives crisp, aromatic whites with elderflower and citrus, often compared with Sauvignon Blanc. Chardonnay and Pinot Noir make elegant still wines in warm years, and Pinot Noir Précoce ripens early enough for light, fruity reds. Disease-resistant grapes such as Solaris, Seyval Blanc, Rondo and Regent suit damp, cool sites, especially in the West Country and Wales.')}
<h2>Labels to know</h2>${P('English Quality Sparkling Wine and Welsh Quality Sparkling Wine are made by the traditional method. English Wine and Welsh Wine are protected designations of origin (PDO) that require local grapes; Sussex has its own PDO. Wines labelled English Regional Wine or Welsh Regional Wine (PGI) have slightly looser rules. Note that British wine is not the same thing: it is made from imported grape concentrate.')}
<h2>Where it grows</h2><ul class="list">${regs.map(r=>`<li><a href="${up}regions/${RS[r[0]]}/"><b>${esc(r[0])}</b></a>: ${esc(r[4])}</li>`).join('')}</ul>
<h2>The grapes of England and Wales</h2><ul class="list">${UKG.map(n=>grapeLine(n,up)).join('')}</ul>
${ws.length?`<h2>English and Welsh wines to try (${ws.length})</h2>${wineList(ws,up)}`:''}
${dp.length?`<h2>British food with English and Welsh wine</h2>${dishList(dp,up)}`:''}
<h2>Good to know</h2>${P('Serve English sparkling wine well chilled, at 6–8°C, in a white wine glass rather than a narrow flute so the aromas can open. Its high acidity makes it a natural partner for fish and chips, smoked salmon, oysters and the Christmas table. Look out for English Wine Week in June and Welsh Wine Week, when many vineyards open their doors.')}`;
    pages.push([rel,page({rel,title:TT('English and Welsh Wine: Regions, Grapes & Wines to Try','English and Welsh Wine Guide','English Wine Guide'),
      desc:'English and Welsh wine: sparkling wine from Sussex, Kent and Hampshire, still Bacchus and Pinot Noir, Welsh vineyards, grapes, labels and wines to try.',
      keywords:['English wine','Welsh wine','English sparkling wine','English wine regions','Bacchus','Sussex wine','Kent wine','Welsh vineyards','wine made in England'],
      h1:'Made in England and Wales',crumbs:[['English and Welsh wine',rel]],body,img:'img/p/seven-sisters-chalk-cliffs-sunset-sussex-england-1600.webp',imgAlt:'Seven Sisters chalk cliffs glowing at sunset on the Sussex coast, England',
      jsonld:{"@type":"Article","headline":"Made in England and Wales: a guide to English and Welsh wine","description":"English and Welsh wine regions, grapes, labels and wines to try.","author":{"@type":"Person","name":"Diego Muntoni","jobTitle":"Head of Bars and Beverage"},"mainEntityOfPage":SITE+rel}})]);}
  // ---- A Traditional English Christmas: 20 festive dishes and their wines (5 Dec 2026): english-christmas-food/ ----
  {const XM=require('./xmas_menu.js'),rel='english-christmas-food/',up='../',DPHX=D.DPH||{};
    const byD=new Map(DP.map(x=>[x.d,x])),wByPW=new Map(WL.map(w=>[w.p+'|'+w.w,w]));
    const items=XM.items.filter(it=>byD.has(it[1])&&DPHX[it[1]]);
    if(items.length!=XM.items.length)console.error('xmas menu: missing dish or photo for',XM.items.filter(it=>!items.includes(it)).map(it=>it[1]).join(', '));
    let n=0;const card=it=>{const [course,d,t,desc,pair,pick,why]=it,x=byD.get(d),ph=DPHX[d];n++;
      const w=pick&&wByPW.get(pick[0]+'|'+pick[1]);
      const pk=pick?`<p><b>From England or Wales:</b> ${w?`<a href="${up}wine-library/${WSL.get(w)}/">${esc(pick[0])} ${esc(pick[1])}</a>`:`${esc(pick[0])} ${esc(pick[1])}`} (${esc(pick[2])})</p>`:'';
      return `<section class="xm" id="${slug(t)}"><h3>${n}. ${esc(t)}</h3><img src="${up}img/d/${esc(ph[0])}" alt="${esc(ph[3]||t)}" width="800" height="533" loading="lazy" decoding="async"><p class="credit">Photo: <a href="https://unsplash.com/@${esc(ph[2])}?utm_source=wine_reference&amp;utm_medium=referral" target="_blank" rel="noopener noreferrer">${esc(ph[1])}</a> on Unsplash</p>
<p>${esc(desc)}</p><p><b>Perfect pairing:</b> ${esc(pair)}</p>${pk}<p>${linkStory([why],up,rel).html[0]}</p><p><a href="${up}food-pairing/${DSL.get(x)}/">More on ${esc(t.toLowerCase())} and wine →</a></p></section>`};
    const hero=DPHX['Roast turkey'];
    const body=`${hero?`<img class="hero" src="${up}img/d/${esc(hero[0])}" alt="${esc(hero[3])}" width="800" height="533" fetchpriority="high" decoding="async"><p class="credit">Photo: <a href="https://unsplash.com/@${esc(hero[2])}?utm_source=wine_reference&amp;utm_medium=referral" target="_blank" rel="noopener noreferrer">${esc(hero[1])}</a> on Unsplash</p>`:''}
<p class="lead">${esc(XM.intro[0])}</p><p>${esc(XM.intro[1])}</p>
<nav class="toc" aria-label="Dishes"><ol>${items.map(it=>`<li><a href="#${slug(it[2])}">${esc(it[2])}</a></li>`).join('')}</ol></nav>
${XM.courses.map(c=>{const xs=items.filter(it=>it[0]==c);return xs.length?`<h2>${esc(c)}</h2>${xs.map(card).join('\n')}`:''}).join('\n')}
<h2>Planning the wines for Christmas Day</h2><p>If you want to keep it simple, three bottles cover the whole meal: an English traditional-method sparkling wine for the canapés and starters, an English Pinot Noir for the turkey, goose or ham, and a bottle of Port or Madeira for the Stilton and the puddings. Chill the sparkling wine for a few hours, serve the Pinot Noir slightly cool, and open the Port an hour before the cheese.</p>
<h2>Christmas wine cheat sheet</h2><p>All ten classic pairings on one card, ready to save on your phone, print for the kitchen or share.</p><p><a href="${up}img/christmas-wine-cheat-sheet.png"><img src="${up}img/christmas-wine-cheat-sheet.png" alt="Christmas wine cheat sheet: 10 festive dishes and their perfect wines" width="1080" height="1350" loading="lazy" decoding="async" style="max-width:420px;width:100%;height:auto;border-radius:12px"></a></p><p><a class="btn" href="${up}img/christmas-wine-cheat-sheet.png" download>Download the cheat sheet</a></p>
<p><a class="btn" href="${up}english-wine/">Explore English and Welsh wine</a> <a class="btn" href="${up}food-pairing/">All food and wine pairings</a></p>`;
    pages.push([rel,page({rel,title:TT('Traditional English Christmas Food: 20 Dishes and Their Perfect Wines','English Christmas Food and Wine: 20 Pairings','English Christmas Food and Wine'),
      desc:'20 traditional English Christmas dishes, from roast turkey to Stilton and Christmas pudding, with the perfect wine and an English or Welsh bottle for each.',
      keywords:['English Christmas food','Christmas dinner wine pairing','what wine with Christmas dinner','traditional British Christmas food','English wine Christmas','wine with turkey','Port and Stilton','wine with Christmas pudding'],
      h1:'A Traditional English Christmas: 20 Festive Dishes and Their Perfect Wines',crumbs:[['Food pairing','food-pairing/'],['English Christmas food',rel]],body,
      ...(hero?{img:'img/d/'+hero[0],imgAlt:hero[3]}:{}),
      jsonld:{"@type":"Article","headline":XM.title,"description":"20 traditional English Christmas dishes with the perfect wine for each.","author":{"@type":"Person","name":"Diego Muntoni"},"mainEntityOfPage":SITE+rel}})]);}

  // ---------- GRAPES ----------
  const typeWord=t=>({Red:'red grape',White:'white grape',Sparkling:'sparkling wine style',Rosé:'rosé style'}[t]||'wine style');
  for(const g of G){
    const [n,t,body,,fl,rg,pair]=g,s=GS[n],d=(GD||{})[n]||{},up='../../',rel=`grapes/${s}/`;
    const isGrape=t=='Red'||t=='White';
    const ws=WL.filter(w=>w.g.some(x=>gfind(x)==n));
    const regs=R.filter(r=>r[3].split(',').some(x=>gfind(x)==n)||GREL[n].regs.has(r[0]));
    const same=G.filter(x=>x[1]==t&&x[0]!=n).slice(0,200);const rel6=same.sort((a,b)=>Math.abs(a[2]-body)-Math.abs(b[2]-body)).slice(0,8);
    const kin=G.filter(x=>x[0]!=n&&GREL[x[0]].kin.has(n)&&!rel6.includes(x)).reverse().slice(0,12);
    const syn=d.k?d.k.split(/[,;]/).map(x=>x.replace(/\(.*?\)/g,'').trim()).filter(x=>x&&x.length<30):[];
    const kw=uniq([n,isGrape?`${n} grape`:`${n} wine`,`${n} wine`,`${n} tasting notes`,`${n} food pairing`,`what does ${n} taste like`,...syn.slice(0,4),...String(rg||'').split(',').map(x=>x.trim()).slice(0,3),`${t.toLowerCase()} wine`,'wine grape guide','sommelier']);
    const title=isGrape?TT(`${n}: Grape Guide, Taste & Food Pairing`,`${n} Grape: Taste & Food Pairing`,`${n} Grape Guide`,n):TT(`${n}: Wine Guide, Taste & Food Pairing`,`${n} Wine: Taste & Food Pairing`,`${n} Wine Guide`,n);
    const rgl=String(rg||'').split(',').map(x=>x.trim()).filter(Boolean);
    const desc=DS(`${n} is a ${typeWord(t)} with flavours of ${/ and /.test(fl)?String(fl).toLowerCase():AND(String(fl).toLowerCase().split(/,\s*/).filter(Boolean))}`,rgl.length?[`Best-known regions: ${AND(rgl)}`,`Best-known regions: ${AND(rgl.slice(0,3))}`,`Grown in ${rgl[0]}`]:'',['How it tastes, how it ages and what to eat with it, from a wine professional','Taste, ageing and food pairing, from a sommelier','A sommelier\'s guide']);
    const sec=[['Origin and history',d.o],['Where it grows',d.w],['Structure',d.st],['Aromas, young and aged',d.y],['Ageing',d.a],['Also known as',d.k],['Good to know',d.x],['Food pairing in detail',d.fp],['Serving',d.sv],['Blind tasting tips',d.bt]].filter(x=>x[1]);
    const bodyH=`${photo(n,up)}<p class="meta">${esc(t)}${isGrape?' grape':''}</p>
<p class="lead">${esc(n)} is a ${typeWord(t)} known for ${esc(String(fl).toLowerCase())}.${rg?` Its best-known homes are ${esc(rg)}.`:''}</p>
${GW[n]?`<div class="wsc gsc in" style="--sc:${GW[n].sc}"><div class="gtop">${GW[n].bottle}<div class="wsi">${GW[n].body}</div></div></div>`:''}
<div class="facts">${GW[n]?'':`<div><b>Style</b>${esc(t)}</div><div><b>Body</b>${'●'.repeat(body)}${'○'.repeat(5-body)} (${body}/5)</div><div><b>Flavours</b>${esc(fl)}</div>`}<div><b>Key regions</b>${esc(rg)}</div>${pair?`<div><b>Food pairing</b>${esc(pair)}</div>`:''}</div>
${(()=>{const lh=linkStory(sec.map(x=>x[1]),up,rel,{gmax:5}).html;return sec.map((x,i)=>`<h2>${esc(x[0])}</h2><p>${lh[i]}</p>`).join('\n')})()}
${(()=>{const xs=(GXS[n]||[]).filter(a=>Array.isArray(a)&&a[0]&&a[1]);if(!xs.length)return '';const lh=linkStory(xs.map(a=>a[1]),up,rel,{gmax:5}).html;return xs.map((a,i)=>`<h2>${esc(a[0])}</h2><p>${lh[i]}</p>`).join('\n')})()}
${regs.length?`<h2>Wine regions for ${esc(n)}</h2><div class="chips">${regs.map(r=>`<a class="chip" href="${up}regions/${RS[r[0]]}/">${esc(r[0])}</a>`).join('')}</div>`:''}
${ws.length?`<h2>${esc(n)} wines to try</h2><p class="muted">Real bottles from The Wine Library.</p>${wineList(ws,up)}`:''}
${(()=>{const dp=dishesFor([n]).slice(0,8);return dp.length?`<h2>Food to pair with ${esc(n)}</h2>${dishList(dp,up)}`:''})()}
${(()=>{const ap=(AP||[]).filter(a=>(a.g||[]).some(x=>gfind(x)==n)).slice(0,14);return ap.length?`<h2>Appellations that use ${esc(n)}</h2><ul class="list">${ap.map(a=>`<li><b>${esc(a.n)}</b> ${esc(a.t||'')} · ${rlink(a.r,up)}${a.s?` · ${esc(a.s)}`:''}</li>`).join('')}</ul>`:''})()}
${(()=>{const st=storiesAbout(n,rel);
  // SEO Mon 14 Dec 2026: stories about the grape's home regions (the first of its best-known regions, or a region where it is a key grape AND that its profile names), newest first
  const rg0=String(rg||'').split(',')[0].replace(/\(.*?\)/g,'').trim();
  const home=R.filter(r=>r[0]==rg0||(r[3].split(',').some(x=>gfind(x)==n)&&GREL[n].regs.has(r[0]))),hh=new Map(home.map(r=>[`regions/${RS[r[0]]}/`,r[0]]));
  const hs=hh.size?STv.filter(x=>!st.includes(x)&&[...STREL.get(x)].some(h=>hh.has(h))).sort((a,b)=>b.d.localeCompare(a.d)).slice(0,4):[];
  const hn=uniq(hs.flatMap(x=>[...STREL.get(x)].filter(h=>hh.has(h)).map(h=>hh.get(h)))),lst=a=>a.length>1?a.slice(0,-1).join(', ')+' and '+a[a.length-1]:a[0];
  return (st.length?`<h2>Wine stories about ${esc(n)}</h2>${storyChips(st,up)}`:'')+(hs.length?`<h2>Stories from ${esc(lst(hn))}</h2><p class="muted">${esc(lst(hn))} ${hn.length>1?'are':'is'} among the best-known homes of ${esc(n)}.</p>${storyChips(hs,up)}`:'')})()}
${kin.length?`<h2>Linked to ${esc(n)} by origin</h2><p class="muted">Grapes and wine styles whose history involves ${esc(n)}, such as crossings bred from it.</p><div class="chips">${kin.map(x=>`<a class="chip" href="${up}grapes/${GS[x[0]]}/">${esc(x[0])}</a>`).join('')}</div>`:''}
<h2>Similar ${t=='Red'||t=='White'?t.toLowerCase()+' grapes':'styles'}</h2><div class="chips">${rel6.map(x=>`<a class="chip" href="${up}grapes/${GS[x[0]]}/">${esc(x[0])}</a>`).join('')}</div>
<p><a class="btn" href="${up}#grapes">Explore all grapes in the interactive guide</a></p>`;
    pages.push([rel,page({rel,title,desc,keywords:kw,h1:isGrape?`${n} grape`:n,crumbs:[['Grapes','grapes/'],[n,rel]],body:bodyH,img:PHf(n)?'img/p/'+PHf(n)[0]:null,
      jsonld:{"@type":"Article","headline":`${n}: grape guide, taste and food pairing`,"description":desc,"author":{"@type":"Person","name":"Diego Muntoni"},"about":{"@type":"Thing","name":n},"mainEntityOfPage":SITE+rel,...(PHf(n)?{"image":SITE+'img/p/'+PHf(n)[0]}:{})}})]);
  }
  // grapes hub
  {const rel='grapes/',up='../';const by=t=>G.filter(g=>g[1]==t).sort((a,b)=>a[0].localeCompare(b[0],'en',{sensitivity:'base'}));
   const types=[...new Set(G.map(g=>g[1]))];
   const body=`<p class="lead">${G.length} grape varieties and wine styles, each with its flavours, key regions, structure, ageing and food pairing.</p>
${types.map(t=>`<h2>${esc(t)} ${t=='Red'||t=='White'?'grapes':'styles'} (${by(t).length})</h2><div class="chips">${by(t).map(g=>`<a class="chip" href="${up}grapes/${GS[g[0]]}/">${esc(g[0])}</a>`).join('')}</div>`).join('\n')}
<p><a class="btn" href="${up}#grapes">Open the interactive grape finder</a></p>`;
   pages.push([rel,page({rel,title:TT('Wine Grape Varieties A–Z: Flavours, Regions & Pairing','Wine Grape Varieties A–Z'),desc:DS(`A sommelier's guide to ${G.length} wine grape varieties, from Cabernet Sauvignon and Pinot Noir to Nebbiolo, Riesling and Assyrtiko.`,['Flavours, regions, ageing and food pairing.','Flavours and food pairing.']),
     keywords:['wine grape varieties','grape varieties list','red wine grapes','white wine grapes','wine grapes A-Z','grape guide','sommelier'],h1:'Wine grape varieties',crumbs:[['Grapes',rel]],body,
     jsonld:{"@type":"CollectionPage","name":"Wine grape varieties","url":SITE+rel}})]);}

  // ---------- REGIONS ----------
  for(const r of R){
    const [n,c,cont,gr,ds]=r,s=RS[n],up='../../',rel=`regions/${s}/`;
    const prod=K&&K[n]?K[n].split('|'):[], sub=SUB&&SUB[n]?SUB[n].split(',').map(x=>x.trim()):[];
    const ap=(AP||[]).filter(a=>a.r==n), ws=WL.filter(w=>w.r==n), same=R.filter(x=>x[1]==c&&x[0]!=n);
    const sp=(SPR||[]).filter(x=>x.wr==n);
    const kw=uniq([`${n} wine`,`${n} wine region`,`${n} ${c}`,`${n} grapes`,`best ${n} wines`,`${n} producers`,...gr.split(',').map(x=>x.trim()).slice(0,3).map(x=>`${n} ${x}`),...sub.slice(0,4),`${c} wine`,'wine regions']);
    const nc=n.toLowerCase().includes(c.toLowerCase())?n:`${n}, ${c}`;
    const title=TT(`${n} Wine Region${nc===n?'':', '+c}: Grapes, Producers & Wines`,`${n} Wine Region${nc===n?'':', '+c}: Grapes & Producers`,`${n} Wine Region: Grapes, Producers & Wines`,`${nc}: Wine Region Guide`,`${n} Wine Region Guide`,`${n} Wine Region`,n);
    const grl=String(gr||'').split(',').map(x=>x.trim()).filter(Boolean);
    const desc=DS(`${nc}: ${String(ds).replace(/\.$/,'').replace(/^(?:A|An|The) /,m=>m.toLowerCase())}`,grl.length?[grl.length>1?`Key grapes: ${AND(grl)}`:'',grl.length>1?`Key grapes: ${AND(grl.slice(0,3))}`:'',`Key grape: ${grl[0]}`]:'',prod.length?[`Top producers include ${prod.slice(0,3).join(', ')}`,`Producers include ${prod[0]}`]:'',['A sommelier\'s guide to the region','Wines to try']);
    const EDL=Ed[n]?linkStory([0,1,2].map(i=>Ed[n][i]||''),up,rel,{gmax:5}).html:[];
    const body=`${photo(n,up)}<p class="meta">${esc(c)} · ${esc(cont)}</p><p class="lead">${esc(ds)}.</p>
${CI&&CI[c]?`<p class="muted">${esc(CI[c])}</p>`:''}
<div class="facts"><div><b>Country</b>${esc(c)}</div><div><b>Key grapes</b>${gr.split(',').map(x=>glink(x,up)).join(', ')}</div>${sub.length?`<div><b>Subregions</b>${esc(sub.join(', '))}</div>`:''}</div>
${Ed[n]&&Ed[n][0]?`<h2>Climate and soil</h2><p>${EDL[0]}</p>`:''}
${Ed[n]&&Ed[n][1]?`<h2>Key areas and appellations</h2><p>${EDL[1]}</p>`:''}
${Ed[n]&&Ed[n][2]?`<h2>Good to know</h2><p>${EDL[2]}</p>`:''}
${(()=>{const xs=(RXS[n]||[]).filter(a=>Array.isArray(a)&&a[0]&&a[1]);if(!xs.length)return '';const lh=linkStory(xs.map(a=>a[1]),up,rel,{gmax:5}).html;return xs.map((a,i)=>`<h2>${esc(a[0])}</h2><p>${lh[i]}</p>`).join('\n')})()}
${(()=>{const gs=uniq(gr.split(',').map(x=>gfind(x)).filter(Boolean));return gs.length?`<h2>The grapes of ${esc(n)}</h2><ul class="list">${gs.map(x=>grapeLine(x,up,0,gr.split(','))).join('')}</ul>`:''})()}
${(()=>{const gs=new Set(gr.split(',').map(x=>gfind(x)).filter(Boolean));const mg=G.filter(g=>!gs.has(g[0])&&GREL[g[0]].regs.has(n));return mg.length?`<h2>More grapes grown in ${esc(n)}</h2><div class="chips">${mg.map(g=>`<a class="chip" href="${up}grapes/${GS[g[0]]}/">${esc(g[0])}</a>`).join('')}</div>`:''})()}
${prod.length?`<h2>Notable producers in ${esc(n)}</h2><ul class="list">${prod.map(p=>`<li>${esc(p)}</li>`).join('')}</ul>`:''}
${ap.length?`<h2>Official appellations</h2><div class="tbl"><table><tr><th>Appellation</th><th>Status</th><th>Style</th><th>Grapes</th></tr>${ap.map(a=>`<tr><td><b>${esc(a.n)}</b>${a.y?` <span class="muted">(${esc(a.y)})</span>`:''}${a.d?`<br><span class="muted" style="font-size:14px">${esc(a.d)}</span>`:''}</td><td>${esc(a.t)}</td><td>${esc(a.s)}</td><td>${(a.g||[]).map(x=>glink(x,up)).join(', ')}</td></tr>`).join('')}</table></div>`:''}
${ws.length?`<h2>${esc(n)} wines to try</h2>${wineList(ws,up)}`:''}
${(()=>{const gs=gfood(gr.split(','));const dp=dishesFor(gs).slice(0,6);if(dp.length)return `<h2>Food to try with ${esc(n)} wines</h2>${dishList(dp,up)}`;
  // no dish page names these grapes: show the food notes from the grape profiles instead (same 15 Dec 2026 change)
  const fl=gs.map(x=>[x,String(((GD||{})[x]||{}).fp||(GR[x]||[])[6]||'').trim().replace(/([^.!?])$/,'$1.')]).filter(a=>a[1]).slice(0,4);
  return fl.length?`<h2>Food to try with ${esc(n)} wines</h2><ul class="list">${fl.map(([x,t])=>`<li><a href="${up}grapes/${GS[x]}/"><b>${esc(x)}</b></a>: ${esc(t)}</li>`).join('')}</ul>`:''})()}
${(()=>{const st=storiesAbout(n,rel);return st.length?`<h2>Wine stories about ${esc(n)}</h2>${storyChips(st,up)}`:''})()}
${sp.length?`<h2>Spirits from ${esc(n)}</h2><div class="chips">${sp.map(x=>`<a class="chip" href="${up}spirits/${slug(x.n)}/">${esc(x.s)}</a>`).join('')}</div>`:''}
${same.length?`<h2>More wine regions in ${esc(c)}</h2><div class="chips">${same.map(x=>`<a class="chip" href="${up}regions/${RS[x[0]]}/">${esc(x[0])}</a>`).join('')}</div>`:''}
<p><a class="btn" href="${up}#regions">See ${esc(n)} on the wine map</a></p>`;
    pages.push([rel,page({rel,title,desc,keywords:kw,h1:`${n} wine region`,crumbs:[['Wine regions','regions/'],[n,rel]],body,img:PHf(n)?'img/p/'+PHf(n)[0]:null,
      jsonld:{"@type":"Place","name":`${n} wine region`,"description":desc,"containedInPlace":{"@type":"Country","name":c},"url":SITE+rel,...(PHf(n)?{"image":SITE+'img/p/'+PHf(n)[0]}:{})}})]);
  }
  {const rel='regions/',up='../';const conts=uniq(R.map(r=>r[2]));
   const body=`<p class="lead">${R.length} wine regions in ${uniq(R.map(r=>r[1])).length} countries, each with its key grapes, producers, appellations and wines to try.</p>
${conts.map(ct=>`<h2>${esc(ct)}</h2>${uniq(R.filter(r=>r[2]==ct).map(r=>r[1])).map(c=>`<h3 style="margin-top:14px">${esc(c)}</h3><div class="chips">${R.filter(r=>r[1]==c).map(r=>`<a class="chip" href="${up}regions/${RS[r[0]]}/">${esc(r[0])}</a>`).join('')}</div>`).join('')}`).join('\n')}
<p><a class="btn" href="${up}#winemap">Open the interactive wine map</a></p>`;
   pages.push([rel,page({rel,title:TT('Wine Regions of the World: Guide & Map'),desc:DS(`Explore ${R.length} wine regions in Europe, the Americas, Africa, Asia and Oceania: grapes, producers, appellations and wines to try.`,['Written by a wine professional.','By a sommelier.']),
     keywords:['wine regions','wine regions of the world','French wine regions','Italian wine regions','Spanish wine regions','wine map','wine appellations'],h1:'Wine regions of the world',crumbs:[['Wine regions',rel]],body,jsonld:{"@type":"CollectionPage","name":"Wine regions of the world","url":SITE+rel}})]);}

  // ---------- SPIRITS ----------
  for(const x of SPR||[]){
    const s=slug(x.n),up='../../',rel=`spirits/${s}/`,bs=(SPB||[]).filter(b=>b.r==x.n),same=(SPR||[]).filter(y=>y.t==x.t&&y.n!=x.n);
    const kw=uniq([`${x.n} ${x.s}`,x.s,`${x.s} guide`,`how ${x.s} is made`,`best ${x.s}`,`${x.n} distilleries`,...x.p.slice(0,4),x.c,x.t.toLowerCase(),'spirits guide']);
    const S0=String(x.s).replace(/\s*\(.*?\)/g,'').trim(),S1=S0.charAt(0).toUpperCase()+S0.slice(1);
    const xn=x.n.replace(/\s*\(.*?\)/g,'').trim(),w1=xn.split(' ')[0].toLowerCase(),sl=S0.toLowerCase();
    const lab=sl.includes(xn.toLowerCase())||(w1.length>=4&&sl.includes(w1))||(!xn.includes(' ')&&sl.slice(0,3)==w1.slice(0,3))?S1:`${xn} ${S0}`;
    const title=TT(`${lab}: How It's Made, Taste & Bottles`,`${lab}: How It's Made & Bottles`,`${lab}: Guide & Bottles to Try`,`${lab} Guide`,`${x.n}: ${S1}`,lab);
    const desc=DS(`${x.c==x.n?x.n:`${x.n} (${x.c})`} and its ${x.s}`,...splitS(x.d),['How it is made, how it tastes and the bottles to try','Bottles to try']);
    const ph=SPH[x.n],dd=SPD[x.n]||{};
    const body=`${ph?`<img class="hero" src="${up}img/p/${esc(ph[0])}" alt="${esc(ph[3]||x.n)}" width="600" height="400" fetchpriority="high" decoding="async"><p class="credit">Photo: <a href="https://unsplash.com/@${esc(ph[2])}?utm_source=wine_reference&amp;utm_medium=referral" target="_blank" rel="noopener noreferrer">${esc(ph[1])}</a> on Unsplash</p>`:''}<p class="meta">${esc(x.t)} · ${esc(x.c)}</p><p class="lead">${esc(x.d)}</p>
<div class="facts"><div><b>Spirit</b>${esc(x.s)}</div><div><b>Made from</b>${esc(x.k)}</div><div><b>Taste</b>${esc(x.tl)}</div><div><b>How to drink</b>${esc(x.dr)}</div></div>
<h2>How it's made</h2><p>${esc(x.m)}</p>${dd.pr?`<p>${esc(dd.pr)}</p>`:''}
${[['History',dd.h],['Ageing and label terms',dd.ag],['Styles',dd.sy],['Rules and protected names',dd.ru],['How to serve and classic cocktails',dd.cx],['With food',dd.fx],['Good to know',dd.x]].filter(r=>r[1]).map(r=>`<h2>${r[0]}</h2><p>${esc(r[1])}</p>`).join('\n')}
<h2>Producers</h2><ul class="list">${x.p.map(p=>`<li>${esc(p)}</li>`).join('')}</ul>
${bs.length?`<h2>Bottles to try</h2><div class="grid">${bs.map(b=>`<div class="card"><div class="meta">${esc(b.t)} · ${esc(b.c)}</div><h3>${esc(b.p)} ${esc(b.w)}</h3><p>${esc(b.n)}</p>${b.a||b.ag?`<p>${b.a?`<b>Strength:</b> ${esc(b.a)}`:''}${b.a&&b.ag?' · ':''}${b.ag?`<b>Age and cask:</b> ${esc(b.ag)}`:''}</p>`:''}${b.x?`<p>${esc(b.x)}</p>`:''}${b.dr?`<p><b>Serve:</b> ${esc(b.dr)}</p>`:''}</div>`).join('')}</div>`:''}
${CK.filter(c=>c.r==x.n).length?`<h2>Cocktails to make</h2><div class="chips">${CK.filter(c=>c.r==x.n).map(c=>`<a class="chip" href="${up}cocktails/${slug(c.n)}/">${esc(c.n)}</a>`).join('')}</div>`:''}
${(()=>{// SEO Mon 21 Dec 2026: stories that name this spirit region (singular or plural form, e.g. Highland/Highlands), newest first
  const nm=xn.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/s$/,'s?'),re=new RegExp('(?<![\\p{L}])'+nm+'(?![\\p{L}])','u');
  const st=STv.filter(y=>re.test(y.t+' '+y.s+' '+(y.b||[]).join(' '))).sort((a,b)=>b.d.localeCompare(a.d)).slice(0,4);
  return st.length?`<h2>Stories that mention ${esc(xn)}</h2>${storyChips(st,up)}\n`:''})()}${x.wr&&RS[x.wr]?`<p>Also a wine region: <a href="${up}regions/${RS[x.wr]}/">${esc(x.wr)} wine guide</a>.</p>`:''}
${same.length?`<h2>More ${esc(x.t.toLowerCase())} regions</h2><div class="chips">${same.map(y=>`<a class="chip" href="${up}spirits/${slug(y.n)}/">${esc(y.n)}</a>`).join('')}</div>`:''}
<p><a class="btn" href="${up}#spirits">Explore all spirits in the interactive guide</a></p>`;
    pages.push([rel,page({rel,title,desc,keywords:kw,h1:`${x.n}: ${x.s}`,crumbs:[['Spirits','spirits/'],[x.n,rel]],body:body+XSD(SXS,x.n,up,rel,linkStory),img:ph?'img/p/'+ph[0]:null,imgAlt:ph?(ph[3]||x.n):null,jsonld:{"@type":"Article","headline":`${x.s} from ${x.n}`,"description":desc,"author":{"@type":"Person","name":"Diego Muntoni"},"mainEntityOfPage":SITE+rel}})]);
  }
  {const rel='spirits/',up='../';const cats=uniq((SPR||[]).map(x=>x.t));
   const body=`<p class="lead">The great spirit regions of the world: ${(SPR||[]).length} places, what they make, how it's made and ${(SPB||[]).length} bottles to try.</p>
${cats.map(t=>`<h2>${esc(t)}</h2><div class="grid">${SPR.filter(x=>x.t==t).map(x=>`<a class="card" href="${up}spirits/${slug(x.n)}/"><div class="meta">${esc(x.c)}</div><h3>${esc(x.n)}</h3><p>${esc(x.s)}</p></a>`).join('')}</div>`).join('\n')}
<p>Want to mix something? See <a href="${up}cocktails/">${CK.length} classic cocktail recipes</a>.</p>
<p><a class="btn" href="${up}#spirits">Open the interactive spirits guide</a></p>`;
   pages.push([rel,page({rel,title:TT('Spirits Guide: Whisky, Cognac, Rum, Tequila & Gin Regions','Spirits Guide: Whisky, Cognac, Rum & Gin'),desc:DS('A sommelier\'s guide to the world\'s spirit regions: Scotch whisky from Speyside and Islay, bourbon, Cognac, rum, tequila, mezcal, gin and more.','Bottles to try for each.'),
     keywords:['spirits guide','whisky regions','Scotch whisky regions','cognac','rum','tequila','mezcal','gin','bourbon','brandy'],h1:'Spirits guide',crumbs:[['Spirits',rel]],body,jsonld:{"@type":"CollectionPage","name":"Spirits guide","url":SITE+rel}})]);}

  // ---------- PRIVACY POLICY ----------
  // ---- Terms of use and responsible drinking (6 Dec 2026, AdSense readiness) ----
  {const rel='terms/',up='../';
   const body=`<p class="lead">These terms explain how you may use The Wine Reference and what you can expect from it. Last updated: 6 December 2026.</p>
<h2>About this site</h2><p>The Wine Reference (thewinereference.co.uk) is a free, independent guide to wine, spirits and cocktails, written and maintained by Diego Muntoni in London, United Kingdom. By using the site you agree to these terms. If you do not agree, please do not use it.</p>
<h2>Over 18s only</h2><p>This site is about alcoholic drinks and is intended only for adults of legal drinking age, which is 18 in the United Kingdom. If you are under the legal drinking age where you live, please leave the site.</p>
<h2>Please drink responsibly</h2><p>Enjoying wine is about quality, not quantity. The UK Chief Medical Officers advise that, to keep health risks low, adults should not regularly drink more than 14 units a week, spread over three or more days, with several drink-free days each week. Never drink and drive, and avoid alcohol if you are pregnant or trying to become pregnant. For free, confidential advice, visit <a href="https://www.drinkaware.co.uk/" target="_blank" rel="noopener">Drinkaware</a> or the <a href="https://www.nhs.uk/live-well/alcohol-advice/" target="_blank" rel="noopener">NHS alcohol advice pages</a>.</p>
<h2>Information, not professional advice</h2><p>Everything on the site is general information for wine lovers, students and hospitality professionals. We check facts carefully against official appellation bodies, producers' own websites and respected wine publications, but wine laws, vintages, producers and prices change, and mistakes can happen. Nothing here is medical, legal or financial advice. If you spot an error, please tell us through the <a href="../contact/">contact page</a> and we will correct it.</p>
<h2>Independence and advertising</h2><p>The guide is independent. Producers, importers and shops do not pay to be included, and wines are chosen on merit. The site is kept free by advertising from Google AdSense; ads are clearly separate from the editorial content, and an ad does not mean that we recommend the product. How advertising cookies are used, and how to change your choices, is explained in the <a href="../privacy/">privacy policy</a>.</p>
<h2>Copyright and photos</h2><p>The text, tasting tools and design of the site are © The Wine Reference. You are welcome to link to any page and to quote short extracts with a link back, but please do not copy whole pages or republish the content without permission. Photos are used under the Unsplash licence and credited to their photographers, or are our own. Recipe links go to their original authors.</p>
<h2>Links to other websites</h2><p>We link to producers, importers, official bodies and other useful sites. We are not responsible for their content or their privacy practices, and a link is not an endorsement.</p>
<h2>Changes and contact</h2><p>We may update these terms from time to time; the date at the top shows the latest version. These terms are governed by the laws of England and Wales. For any question, please use the <a href="../contact/">contact page</a>.</p>`;
   pages.push([rel,page({rel,title:TT('Terms of Use and Responsible Drinking','Terms of Use'),desc:'Terms of use for The Wine Reference: over 18s only, responsible drinking, editorial independence, advertising, copyright and links.',
     keywords:['terms of use','responsible drinking','The Wine Reference'],h1:'Terms of use',crumbs:[['Terms of use',rel]],body})]);}
  {const rel='privacy/',up='../';
   const body=`<p class="lead">This page explains what information The Wine Reference collects, why, and the choices you have. Last updated: 16 November 2026.</p>
<h2>Who runs this site</h2><p>The Wine Reference (thewinereference.co.uk) is run by Diego Muntoni in London, United Kingdom, who is responsible for your data under UK data protection law. To get in touch, use the <a href="../contact/">contact page</a>.</p>
<h2>Your choices</h2><p>Visitors in the UK, EU and Switzerland are asked for consent through Google's consent message before cookies are used for analytics or advertising. You can change or withdraw your choice at any time with the button below, or with 'Privacy and cookie settings' at the bottom of every page.</p><p><button type="button" class="btn" id="pvreset">Privacy and cookie settings</button></p>
<h2>Analytics (Google Analytics)</h2><p>We use Google Analytics to see how visitors use the site: pages viewed, device and browser type, and approximate location. In the UK, EU and Switzerland it uses cookies (such as _ga) only if you consent; without consent it sends only basic, cookieless measurements. We use it only to improve the guide. Google acts as our processor; see <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Google's Privacy Policy</a>.</p>
<h2>Advertising (Google AdSense)</h2><p>The site shows ads from Google AdSense, which helps keep it free. Google and its partners may use cookies or similar technologies to show ads, limit how often you see them, measure them and, with your consent, personalise them. Visitors in the UK, EU and Switzerland are asked for consent through Google's consent message before personal data is used for ads. Learn more in <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener">How Google uses information from sites that use its services</a>, and manage personalised ads at <a href="https://adssettings.google.com" target="_blank" rel="noopener">Google Ad Settings</a>.</p>
<h2>Newsletter (Kit)</h2><p>If you sign up for the newsletter, your email address is held by our email provider, Kit, to send it to you. You confirm the sign-up by email, and every email has an unsubscribe link. The legal basis is your consent.</p>
<h2>Support payments (Ko-fi)</h2><p>The 'Buy me a glass' buttons go to Ko-fi. Payments are handled by Ko-fi and its payment partners (PayPal or Stripe); we never see your card details. We may see your name and any message you choose to leave.</p>
<h2>Member accounts</h2><p>If member accounts are switched on and you create one, we store your email address and the details you add (such as a business name) so we can give you access to members' areas. Passwords are stored securely by our account provider and are never visible to us. You can ask us to delete your account at any time.</p>
<h2>Stored only on your device</h2><p>Some features remember your choices in your own browser: favourite grapes and regions, flashcard progress, your GP calculator wine list, text size and your cookie choice. This information stays on your device and is never sent to us. You can clear it in your browser settings.</p>
<h2>Hosting and fonts</h2><p>The site is hosted by GitHub Pages, which may log visitors' IP addresses for security; see <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement" target="_blank" rel="noopener">GitHub's Privacy Statement</a>. Fonts are loaded from Google Fonts, so your browser connects to Google's servers when a page loads.</p>
<h2>Your rights</h2><p>You have the right to access, correct or delete your personal data, to object to or restrict how it is used, and to withdraw consent at any time. To use these rights, send us a message through the <a href="../contact/">contact page</a>. Messages sent through the contact form are delivered to us by our form provider, Formspree, and used only to reply to you. If you are unhappy with how we handle your data, you can complain to the <a href="https://ico.org.uk/make-a-complaint/" target="_blank" rel="noopener">Information Commissioner's Office (ICO)</a>.</p>
<h2>Age</h2><p>The Wine Reference is about alcohol and is intended for adults of legal drinking age (18 in the UK).</p>
<h2>Changes</h2><p>If this policy changes, the new version will be posted here with a new date.</p>
<script>document.getElementById('pvreset').addEventListener('click',function(){wrPrivacy()});</script>`;
   pages.push([rel,page({rel,title:TT('Privacy Policy'),desc:'How The Wine Reference uses cookies, Google Analytics, Google AdSense, the newsletter and Ko-fi, and how to change your privacy choices.',keywords:['privacy policy','cookies','The Wine Reference'],h1:'Privacy policy',crumbs:[['Privacy',rel]],body,jsonld:{"@type":"WebPage","name":"Privacy policy","url":SITE+rel}})]);}

  // ---------- COCKTAILS ----------
  {const SN={};(SPR||[]).forEach(r=>SN[r.n]=1);const cats=uniq(CK.map(c=>c.t));
   for(const c of CK){
    const s=slug(c.n),up='../../',rel=`cocktails/${s}/`,same=CK.filter(y=>y.t==c.t&&y.n!=c.n);
    const title=TT(`${c.n} Cocktail Recipe: Ingredients & Method`,`${c.n} Cocktail Recipe & Method`,`${c.n} Recipe`,c.n);
    const cd=splitS(c.d);
    const desc=DS(cd.length?`${c.n} – ${/^(Champagne|Cognac|Scotch|Bourbon|Prosecco|Campari|Cointreau|Aperol|Irish|French|Italian|Mexican|Cuban|English|American|I)\b/.test(cd[0])?cd[0]:cd[0].replace(/^[A-Z](?=[a-z]|(?<=A) )/,m=>m.toLowerCase())}`:`${c.n} cocktail recipe`,...cd.slice(1),[`How to make ${an(c.n)} ${c.n}: ingredients in ml, method, glass and garnish, plus a little history`,`How to make ${an(c.n)} ${c.n}: ingredients in ml, method and garnish`,`How to make ${an(c.n)} ${c.n}`,'Full recipe']);
    const kw=uniq([`${c.n} recipe`,`${c.n} cocktail`,`how to make ${an(c.n)} ${c.n}`,c.n,`${c.s} cocktails`,'classic cocktails','cocktail recipe']);
    const cph=(D.CPH||{})[c.n];
    let body=`${cph?`<img class="hero" src="${up}img/c/${esc(cph[0])}" alt="${esc(cph[3]||c.n)}" width="800" height="1000" fetchpriority="high" decoding="async"><p class="credit">Photo: <a href="https://unsplash.com/@${esc(cph[2])}?utm_source=wine_reference&amp;utm_medium=referral" target="_blank" rel="noopener noreferrer">${esc(cph[1])}</a> on Unsplash</p>`:''}<p class="meta">${esc(c.t)} · ${esc(c.m)}</p><p class="lead">${esc(c.d)}</p>
<div class="facts"><div><b>Base</b>${esc(c.s)}</div><div><b>Method</b>${esc(c.m)}</div><div><b>Glass</b>${esc(c.g)}</div>${c.gn?`<div><b>Garnish</b>${esc(c.gn)}</div>`:''}</div>
<h2>Ingredients</h2><ul class="list">${c.i.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>
<h2 id="method">How to make it</h2><p>${esc(c.st)}</p>
${c.h?`<h2>History</h2><p>${esc(c.h)}</p>`:''}
${c.r&&SN[c.r]?`<p>Learn about the spirit: <a href="${up}spirits/${slug(c.r)}/">${esc(c.r)} guide</a>.</p>`:''}
${same.length?`<h2>More ${esc(c.t.toLowerCase())} cocktails</h2><div class="chips">${same.map(y=>`<a class="chip" href="${up}cocktails/${slug(y.n)}/">${esc(y.n)}</a>`).join('')}</div>`:''}
<p class="muted" style="font-size:14px">Measures in millilitres; sugar syrup means equal parts sugar and water. Please drink responsibly.</p>
<p><a class="btn" href="${up}cocktails/">All cocktails</a></p>`;
    body+=XS(c,up,rel);
    pages.push([rel,page({rel,title,desc,keywords:kw,h1:`${c.n}`,crumbs:[['Cocktails','cocktails/'],[c.n,rel]],body,
      ...(cph?{img:'img/c/'+cph[0],imgAlt:cph[3]}:{}),
      // Google Recipe rich results need a real photo of the drink: until a cocktail has one (CPH), describe the page as an Article.
      jsonld:cph?{"@type":"Recipe","image":SITE+'img/c/'+cph[0],"name":c.n,"description":c.d,"recipeCategory":"Cocktail","recipeCuisine":"Cocktails","keywords":kw.join(', '),"recipeIngredient":c.i,"recipeInstructions":splitS(c.st).map((t,i)=>({"@type":"HowToStep","name":`Step ${i+1}`,"text":t,"url":SITE+rel+'#method'})),"recipeYield":"1 drink","author":{"@type":"Person","name":"Diego Muntoni"},"mainEntityOfPage":SITE+rel}
        :{"@type":"Article","headline":`${c.n} cocktail recipe`,"description":c.d,"keywords":kw.join(', '),"author":{"@type":"Person","name":"Diego Muntoni"},"mainEntityOfPage":SITE+rel}})]);
   }
   const rel='cocktails/',up='../';
   const body=`<p class="lead">${CK.length} classic cocktails, from the Martini and Negroni to the Margarita and Mai Tai: ingredients in ml, method, glass, garnish and a little history for each.</p>
${cats.map(t=>`<h2>${esc(t)}</h2><div class="grid">${CK.filter(c=>c.t==t).map(c=>`<a class="card" href="${up}cocktails/${slug(c.n)}/"><div class="meta">${esc(c.s)}</div><h3>${esc(c.n)}</h3><p>${esc(c.d)}</p></a>`).join('')}</div>`).join('\n')}
<p><a class="btn" href="${up}#cocktails">Open the cocktails in the interactive guide</a></p>`;
   pages.push([rel,page({rel,title:TT('Classic Cocktail Recipes: Martini, Negroni, Margarita & More','Classic Cocktail Recipes'),desc:DS(`${CK.length} classic cocktail recipes with measures in ml: Martini, Negroni, Old Fashioned, Margarita, Daiquiri, Mai Tai, Espresso Martini and more.`,['Method and history for each.','With method.']),
     keywords:['cocktail recipes','classic cocktails','how to make cocktails','gin cocktails','whisky cocktails','rum cocktails','tequila cocktails'],h1:'Classic cocktails',crumbs:[['Cocktails',rel]],body,jsonld:{"@type":"CollectionPage","name":"Classic cocktails","url":SITE+rel}})]);}

  // ---------- STORIES ----------
  for(const x of ST||[]){
    const s=slug(x.id),up='../../',rel=`stories/${s}/`;
    const img=x.img?`img/s/${x.img[0]}`:null;
    const kw=uniq([...x.t.split(/[:,–-]/).map(y=>y.trim()).filter(y=>y.length>3).slice(0,3),x.c+' of wine','wine story','wine history']);
    const lk=linkStory([x.s,...(x.b||[])],up);
    const relG=lk.related.filter(c=>c.kind=='g').slice(0,8),relR=lk.related.filter(c=>c.kind!='g').slice(0,8);
    const body=`<p class="meta">${esc(x.c)} · ${esc(x.d)}</p>${img?`<img class="hero wide" src="${up}${esc(img)}" alt="${esc(x.img[3]||x.t)}" width="1200" height="675" fetchpriority="high" decoding="async"><p class="credit">Photo: <a href="https://unsplash.com/@${esc(x.img[2])}?utm_source=wine_reference&amp;utm_medium=referral" target="_blank" rel="noopener noreferrer">${esc(x.img[1])}</a> on Unsplash</p>`:''}
<p class="lead">${lk.html[0]}</p>${lk.html.slice(1).map(p=>`<p>${p}</p>`).join('\n')}
${relG.length||relR.length?`<h2>Related grapes and regions</h2>${relG.length?`<p class="muted">Grapes</p><div class="chips">${relG.map(c=>`<a class="chip" href="${up}${c.href}">${esc(c.name)}</a>`).join('')}</div>`:''}${relR.length?`<p class="muted">Regions</p><div class="chips">${relR.map(c=>`<a class="chip" href="${up}${c.href}">${esc(c.name)}</a>`).join('')}</div>`:''}`:''}
${x.r&&x.r.length?`<h2>Sources</h2><ul class="list">${x.r.map(r=>`<li><a href="${esc(r[1])}" target="_blank" rel="noopener">${esc(r[0])}</a></li>`).join('')}</ul>`:''}
<p><a class="btn" href="${up}stories/">More wine stories</a></p>`;
    pages.push([rel,page({rel,title:T(x.t),desc:DS(...splitS(x.s),['A wine story with its sources, from The Wine Reference','A wine story with sources']),keywords:kw,h1:x.t,crumbs:[['Wine stories','stories/'],[x.t,rel]],body:body+XSD(TXS,x.t,up,rel,linkStory),img,
      jsonld:{"@type":"Article","headline":x.t,"description":x.s,"datePublished":x.d,"author":{"@type":"Person","name":"Diego Muntoni"},"mainEntityOfPage":SITE+rel,...(img?{"image":SITE+img}:{}),...(lk.related.length?{"mentions":lk.related.slice(0,16).map(c=>({"@type":"Thing","name":c.name,"url":SITE+c.href}))}:{})}})]);
  }
  {const rel='stories/',up='../';const body=`<p class="lead">A new story from the world of wine every day: history, people, places and curious facts, each with its sources.</p><div class="grid">${(ST||[]).map(x=>`<a class="card" href="${up}stories/${slug(x.id)}/"><div class="meta">${esc(x.c)} · ${esc(x.d)}</div><h2 class="ch">${esc(x.t)}</h2><p>${esc(x.s)}</p></a>`).join('')}</div>`;
   pages.push([rel,page({rel,title:TT('Wine Stories: History, People & Places'),desc:'A new wine story every day: history, famous bottles, people, places and curious facts, each with its sources. By Diego Muntoni, head of bars and beverage.',keywords:['wine stories','wine history','wine facts','famous wines','wine blog'],h1:'Wine stories',crumbs:[['Wine stories',rel]],body,jsonld:{"@type":"CollectionPage","name":"Wine stories","url":SITE+rel}})]);}

  // ---------- WINE LIBRARY ----------
  // Bing (5 Dec 2026): compact list keeps the hub small (each wine's notes live on its own page).
  {const rel='wine-library/',up='../';const cs=uniq(WL.map(w=>w.c)).sort();
   const body=`<p class="lead">${WL.length} real bottles from real producers, each linked to its region and grapes. New wines are added every day.</p><div class="chips">${cs.map(c=>`<a class="chip" href="#${slug(c)}">${esc(c)}</a>`).join('')}</div>
${cs.map(c=>{const ws=WL.filter(w=>w.c==c);return `<h2 id="${slug(c)}">${esc(c)} <small>(${ws.length})</small></h2><ul class="wl-compact">${ws.map(w=>`<li><a href="${up}wine-library/${WSL.get(w)}/">${esc(w.p)} ${esc(w.w)}</a> <span class="muted">${esc(w.s)}${w.r?' · '+esc(w.r):''}</span></li>`).join('')}</ul>`}).join('\n')}
<p><a class="btn" href="${up}#library">Search and filter the Wine Library</a></p>`;
   pages.push([rel,page({rel,title:TT('The Wine Library: Real Wines to Try by Region & Grape','The Wine Library: Wines to Try'),desc:DS(`${WL.length} recommended wines from real producers, from classic Bordeaux and Barolo to great-value bottles, with tasting notes and food pairing.`,['Chosen by a wine professional.','By a sommelier.']),
     keywords:['wine recommendations','best wines to try','wine list','red wine recommendations','white wine recommendations','sommelier wine picks'],h1:'The Wine Library',crumbs:[['Wine Library',rel]],body,jsonld:{"@type":"CollectionPage","name":"The Wine Library","url":SITE+rel}})]);}

  // ---------- ONE PAGE PER WINE ----------
  for(const w of WL){
    const s=WSL.get(w),rel=`wine-library/${s}/`,up='../../',nm=`${w.p} ${w.w}`,ds=w.src=='oxo';
    const more=WL.filter(x=>x!==w&&x.r==w.r).slice(0,6), gr=w.g.map(x=>glink(x,up)).join(', ');
    const q=encodeURIComponent(nm);
    const wr=w.r.toLowerCase().includes(w.c.toLowerCase())?w.r:`${w.r}, ${w.c}`;
    const title=TT(`${nm}: Tasting Notes & Food Pairing`,nm.includes(w.r)?`${nm}: Tasting Notes`:null,`${nm}: ${w.s} Wine from ${wr}`,`${nm}: ${w.s} Wine from ${w.r}`,/^(Red|White|Rosé|Sparkling)$/.test(w.s)?`${nm}: ${w.r=='Wales'?'Welsh':w.r} ${w.s}`:null,`${nm}, ${w.r}`,`${nm}: ${w.s} Wine`,nm,nm.replace(/^(Domaine|Château|Weingut|Fattoria|Tenuta|Bodegas?) /,''),nm.replace(/ (Classico Superiore|Metodo Classico|Extra Brut Millesimato|1er Grand Cru Classé)\b/,''),nm);
    const desc=DS([`${nm}: ${w.s.toLowerCase()} wine from ${wr}, made from ${AND(w.g)}`,`${nm}: ${w.s.toLowerCase()} wine from ${wr}`,`${nm}, ${w.r}`],...splitS(w.n),w.f?`Food match: ${w.f}`:'',['Tasting notes and food pairing','Tasting notes']);
    const WXS=Array.isArray(w.xs)?w.xs.filter(a=>Array.isArray(a)&&a[0]&&a[1]):[];
    const WLK=linkStory([w.n,...WXS.map(a=>a[1])],up,rel,{gmax:5}).html;
    // Wine photo (30 Nov 2026): w.im = [file in img/w/, photographer, username, alt] for the wine's own place photo,
    // or "r" to show the region's photo from PH. Unsplash photos, credited like the region pages.
    const wim=Array.isArray(w.im)?['img/w/'+w.im[0],w.im[1],w.im[2],w.im[3],1200,800]:(w.im==='r'&&PHf(w.r))?['img/p/'+PHf(w.r)[0],PHf(w.r)[1],PHf(w.r)[2],PHf(w.r)[3]||w.r,600,400]:null;
    let body=`${wim?`<img class="hero" src="${up}${esc(wim[0])}" alt="${esc(wim[3])}" width="${wim[4]}" height="${wim[5]}" fetchpriority="high" decoding="async"><p class="credit">Photo: <a href="https://unsplash.com/@${esc(wim[2])}?utm_source=wine_reference&amp;utm_medium=referral" target="_blank" rel="noopener noreferrer">${esc(wim[1])}</a> on Unsplash</p>`:''}<p class="meta">${esc(w.s)} · ${esc(w.c)}${ds?` · <span class="ds"><img src="${up}assets/icon.svg" alt="Wine glass logo" width="18" height="18" loading="lazy" decoding="async" style="vertical-align:-4px;margin-right:4px">Diego's Selection</span>`:''}</p>
<p class="lead">${WLK[0]}</p>
<div class="facts"><div><b>Producer</b>${esc(w.p)}</div><div><b>Region</b>${rlink(w.r,up)}</div>${w.a&&w.a!=w.r?`<div><b>Appellation</b>${esc(w.a)}</div>`:''}<div><b>Country</b>${esc(w.c)}</div><div><b>Style</b>${esc(w.s)}</div><div><b>Grapes</b>${gr}</div>${w.f?`<div><b>Food match</b>${esc(w.f)}</div>`:''}</div>
${ds?`<p class="muted">Diego's Selection: a wine Diego Muntoni pours as head of bars and beverage.</p>`:''}${TH(w,up)}
${(()=>{const r=R.find(x=>x[0]==w.r);if(!r)return '';const e=Ed[w.r]||[];return `<h2>About ${esc(w.r)}</h2><p>${esc(r[4])}.${e[0]?' '+esc(e[0]):''}</p><p>${rlink(w.r,up)}: key grapes ${esc(r[3])}.</p>`})()}
${(()=>{const gs=uniq((w.g||[]).map(x=>gfind(x)).filter(Boolean));return gs.length?`<h2>The ${gs.length>1?'grapes':'grape'}</h2><ul class="list">${gs.map(x=>grapeLine(x,up,0,w.g)).join('')}</ul>`:''})()}
${(()=>{const gs=gfood(w.g||[]);const dp=dishesFor(gs).slice(0,5);return dp.length?`<h2>More food ideas</h2>${dishList(dp,up)}`:''})()}
${(()=>{const g0=gfind((w.g||[])[0]||'');if(!g0)return '';const o=WL.filter(x=>x!==w&&x.r!=w.r&&(x.g||[]).some(y=>gfind(y)==g0)).slice(0,4);return o.length?`<h2>Other ${esc(g0)} wines to compare</h2>${wineList(o,up)}`:''})()}
<h2>Where to buy</h2><div class="chips"><a class="chip" href="https://www.wine-searcher.com/find/${slug(nm).replace(/-/g,'+')}/1/uk" target="_blank" rel="noopener">Compare UK prices (Wine-Searcher)</a><a class="chip" href="https://www.google.com/search?tbm=shop&q=${q}" target="_blank" rel="noopener">Google Shopping</a><a class="chip" href="https://www.vivino.com/search/wines?q=${q}" target="_blank" rel="noopener">Vivino</a></div>
${more.length?`<h2>More wines from ${esc(w.r)}</h2>${wineList(more,up)}`:''}
<p><a class="btn" href="${up}#library/w/${q}">Open in the interactive Wine Library</a></p>`;
    body+=WXS.map((a,i)=>`<h2>${esc(a[0])}</h2><p>${WLK[i+1]}</p>`).join('\n');
    pages.push([rel,page({rel,title,desc,keywords:uniq([nm,`${w.p} wine`,`${w.w}`,`${w.r} wine`,`${w.g[0]} wine`,`${w.c} wine`,'wine recommendation']),h1:nm,crumbs:[['Wine Library','wine-library/'],[nm,rel]],body,img:wim?wim[0]:PHf(w.r)?'img/p/'+PHf(w.r)[0]:null,
      jsonld:{"@type":"Article","headline":nm,"description":desc,"author":{"@type":"Person","name":"Diego Muntoni","jobTitle":"Head of Bars and Beverage"},"about":{"@type":"Thing","name":nm,"description":`${w.s} wine by ${w.p}, ${w.r}, ${w.c}`},"mainEntityOfPage":SITE+rel,"url":SITE+rel,...(wim?{"image":SITE+wim[0]}:PHf(w.r)?{"image":SITE+'img/p/'+PHf(w.r)[0]}:{})}})]);
  }

  // ---------- FOOD PAIRING: one page per dish ----------
  for(const x of (DP||[])){
    const up='../../',rel=`food-pairing/${DSL.get(x)}/`;
    const gs=uniq((x.g||[]).map(y=>gfind(y)).filter(Boolean));
    const findW=b=>WL.find(w=>w.p.toLowerCase()==String(b[0]).toLowerCase()&&w.w.toLowerCase()==String(b[1]).toLowerCase());
    const bottles=(x.b||[]).map(b=>{const w=findW(b);return `<li>${w?wlink(w,up):`<b>${esc(b[0])}</b> ${esc(b[1])}`}${b[2]?` <span class="muted">(${esc(b[2])})</span>`:''}</li>`}).join('');
    // SEO Mon 21 Dec 2026: Library wines whose own food notes name this dish come first (newest first, max 4), then wines of the recommended grapes
    const dre=new RegExp('(?<![\\p{L}])'+String(x.d).replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/(\p{L})$/u,'$1(?:e?s)?')+'(?![\\p{L}])','iu');
    const inB=w=>(x.b||[]).some(b=>findW(b)===w),libF=WL.filter(w=>!inB(w)&&dre.test(String(w.f||''))).reverse().slice(0,4);
    const lib=[...libF,...WL.filter(w=>!inB(w)&&!libF.includes(w)&&gfood(w.g||[]).some(y=>gs.includes(y))).slice(0,Math.max(2,4-libF.length))];
    const sameCat=(DP||[]).filter(y=>y!==x&&y.c==x.c).slice(0,12);
    const gnames=(x.g||[]).map(y=>y.trim());
    const tc=String(x.d).replace(/(^|[\s(-])([a-zà-ÿ])/g,(m,a,b)=>a+b.toUpperCase()).replace(/\b(And|With|Of|In|On|The|A|Au|Al|Alla|à|La|Le|De|Di)\b/g,(m,w,o)=>o?w.toLowerCase():w);const title=TT(`What Wine Goes With ${tc}? Best Pairings`,`What Wine Goes With ${tc}?`,`Wine With ${tc}: Best Pairings`,`Wine With ${tc}`,`${tc}: Wine Pairing`,tc);
    // Description: the dish name opens the sentence (so it keeps its own capitals), grape names without their
    // bracketed detail, and the fewest grapes needed for the first sentence of the pairing note to fit whole.
    const gsh=uniq(gnames.map(g=>g.replace(/\s*\(.*?\)/g,'').trim()).filter(Boolean)),lst=a=>a.length>1?a.slice(0,-1).join(', ')+' and '+a[a.length-1]:a[0];
    const dn=splitS(x.n),dpre=gsh.length?[3,2,1].filter(k=>k<=gsh.length||k==1).map(k=>`${x.d} wine pairing: ${lst(gsh.slice(0,k))}`):[`What wine to drink with ${x.d.toLowerCase()}`];
    // When the opening sentence is too long even with one grape, its first clause (up to ; : – or ", while/which/so")
    // stands as a sentence of its own rather than being cut off mid-phrase.
    const dcl=dn.length?(dn[0].match(/^(.{40,}?)(?:; | – |: |, (?:while|which|so|and its|but) )/)||[])[1]:null,fits=(a,b)=>(sen(a)+' '+sen(b)).length<=DMAX;
    const dpick=!dn.length?[dpre,[]]:(()=>{for(const a of dpre)if(fits(a,dn[0]))return [a,dn];if(dcl&&!/[(“"‘]/.test(dcl.replace(/\([^)]*\)/g,'')))for(const a of dpre)if(fits(a,dcl))return [a,[dcl+'.',...dn.slice(1)]];for(const a of dpre){const c=clause(dn[0],DMAX-sen(a).length-1);if(c)return [a,[c,...dn.slice(1)]]}return [dpre,dn]})();
    const desc=DS(dpick[0],...dpick[1],['Bottles to try and a recipe, from a wine professional','Bottles to try and a recipe','Bottles to try']);
    const kw=uniq([`what wine goes with ${x.d.toLowerCase()}`,`wine with ${x.d.toLowerCase()}`,`${x.d.toLowerCase()} wine pairing`,`best wine for ${x.d.toLowerCase()}`,...gnames.map(g=>`${g} food pairing`),'food and wine pairing']);
    const dph=(D.DPH||{})[x.d];
    let body=`${dph?`<img class="hero" src="${up}img/d/${esc(dph[0])}" alt="${esc(dph[3]||x.d)}" width="800" height="533" fetchpriority="high" decoding="async"><p class="credit">Photo: <a href="https://unsplash.com/@${esc(dph[2])}?utm_source=wine_reference&amp;utm_medium=referral" target="_blank" rel="noopener noreferrer">${esc(dph[1])}</a> on Unsplash</p>`:''}<p class="meta">${esc(x.c)}</p>
<p class="lead"><b>Best wines for ${esc(x.d.toLowerCase())}:</b> ${gnames.map(g=>glink(g,up)).join(', ')}.${x.n?` ${esc(x.n)}`:''}</p>${TH(x,up)}
${gs.length?`<h2>Why these grapes work</h2><ul class="list">${gs.map((g,i)=>grapeLine(g,up,i<4,x.g)).join('')}</ul>`:''}
${bottles?`<h2>Bottles to try with ${esc(x.d.toLowerCase())}</h2><ul class="list">${bottles}</ul>`:''}
${x.r?`<h2>Recipe</h2><p><a href="${esc(x.r[1])}" target="_blank" rel="noopener">${esc(x.r[0])}</a>${x.r[2]?` <span class="muted">(${esc(x.r[2])})</span>`:''}</p>`:''}
${lib.length?`<h2>More wines from The Wine Library that suit it</h2>${wineList(lib,up)}`:''}
${(()=>{const st=storiesAbout(x.d);return st.length?`<h2>Wine stories about ${esc(x.d.toLowerCase())}</h2>${storyChips(st,up)}`:''})()}
${(()=>{// SEO Mon 14 Dec 2026: other grapes whose own food-pairing notes name this dish, newest first
  const re=new RegExp('(?<![\\p{L}])'+String(x.d).replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/(\p{L})$/u,'$1(?:e?s)?')+'(?![\\p{L}])','iu');
  const og=G.filter(g=>!gs.includes(g[0])&&re.test(((GD||{})[g[0]]||{}).fp||'')).reverse().slice(0,8);
  return og.length?`<h2>Other grapes to try with ${esc(x.d.toLowerCase())}</h2><p class="muted">Their own profiles suggest this dish.</p><div class="chips">${og.map(g=>`<a class="chip" href="${up}grapes/${GS[g[0]]}/">${esc(g[0])}</a>`).join('')}</div>`:''})()}
${sameCat.length?`<h2>More ${esc(x.c.toLowerCase())} pairings</h2><div class="chips">${sameCat.map(y=>`<a class="chip" href="${up}food-pairing/${DSL.get(y)}/">${esc(y.d)}</a>`).join('')}</div>`:''}
<p><a class="btn" href="${up}#pairing">Use the interactive food and wine matcher</a></p>`;
    body+=XS(x,up,rel);
    pages.push([rel,page({rel,title,desc,keywords:kw,h1:`What wine goes with ${x.d.toLowerCase()}?`,crumbs:[['Food pairing','food-pairing/'],[x.d,rel]],body,...(dph?{img:'img/d/'+dph[0],imgAlt:dph[3]}:{}),
      jsonld:{"@type":"Article","headline":`What wine goes with ${x.d}?`,"description":desc,"author":{"@type":"Person","name":"Diego Muntoni","jobTitle":"Head of Bars and Beverage"},"about":{"@type":"Thing","name":x.d},"mainEntityOfPage":SITE+rel}})]);
  }
  // ---------- FOOD PAIRING ----------
  {const rel='food-pairing/',up='../';const cats=(D.PC||uniq(DP.map(x=>x.c)));
   const body=`<p class="lead">${DP.length} dishes with the grapes that suit them, real bottles to try and a recipe.</p><p><b>Seasonal guides:</b> <a href="${up}english-christmas-food/">English Christmas food and wine</a> · <a href="${up}new-years-eve-wine/">New Year's Eve</a> · <a href="${up}dry-january/">Dry January</a> · <a href="${up}burns-night-wine-whisky/">Burns Night</a> · <a href="${up}valentines-day-wine/">Valentine's Day</a></p><div class="chips">${cats.map(c=>`<a class="chip" href="#${slug(c)}">${esc(c)}</a>`).join('')}</div>
${cats.map(c=>{const xs=DP.filter(x=>x.c==c);return xs.length?`<h2 id="${slug(c)}">${esc(c)}</h2><div class="grid">${xs.map(x=>`<div class="card"><h3><a href="${up}food-pairing/${DSL.get(x)}/">${esc(x.d)}</a></h3><p><b>Wine:</b> ${x.g.map(y=>glink(y,up)).join(', ')}</p>${x.n?`<p>${esc(x.n)}</p>`:''}</div>`).join('')}</div>`:''}).join('\n')}
<p><a class="btn" href="${up}#pairing">Use the interactive food and wine matcher</a></p>`;
   pages.push([rel,page({rel,title:TT('Food and Wine Pairing Guide: What Wine With Dinner?','Food and Wine Pairing Guide'),desc:DS('What wine goes with steak, salmon, curry or pizza?',`${DP.length} dishes matched with grapes, real bottles and recipes by a wine professional.`),
     keywords:['food and wine pairing','wine pairing','what wine with steak','what wine with salmon','wine with curry','wine with pizza','wine pairing guide'],h1:'Food and wine pairing',crumbs:[['Food pairing',rel]],body,jsonld:{"@type":"CollectionPage","name":"Food and wine pairing","url":SITE+rel}})]);}

  // ---------- GLOSSARY ----------
  {const rel='glossary/',up='../';const L=uniq(D.gl.map(t=>t[0].normalize('NFD')[0].toUpperCase()).filter(x=>/[A-Z]/.test(x)));
   const body=`<p class="lead">${D.gl.length} wine words explained in plain English: tasting, winemaking, labels and service.</p><div class="az">${L.map(l=>`<a class="chip" href="#${l}">${l}</a>`).join('')}</div>
${L.map(l=>`<h2 id="${l}">${l}</h2><dl>${D.gl.filter(t=>t[0].normalize('NFD')[0].toUpperCase()==l).map(t=>`<dt id="${slug(t[0])}">${esc(t[0])}</dt><dd>${esc(t[1])}</dd>`).join('')}</dl>`).join('\n')}`;
   pages.push([rel,page({rel,title:TT('Wine Glossary A–Z: Wine Terms Explained','Wine Glossary A–Z'),desc:DS(`${D.gl.length} wine terms explained in plain English, from acidity and appellation to tannin, terroir and vintage.`,'A sommelier\'s A–Z glossary.'),
     keywords:['wine glossary','wine terms','wine terminology','wine vocabulary','tasting terms','what does tannin mean','wine words A-Z'],h1:'Wine glossary A–Z',crumbs:[['Glossary',rel]],body,
     jsonld:{"@type":"DefinedTermSet","name":"Wine glossary","url":SITE+rel,"hasDefinedTerm":D.gl.slice(0,400).map(t=>({"@type":"DefinedTerm","name":t[0],"description":t[1]}))}})]);}

  // ---------- CAREERS ----------
  const today=new Date().toISOString().slice(0,10);const CGv=(D.CG||[]).filter(x=>x.d<=today);
  for(const x of CGv){
    const up='../../',rel=`careers/${x.id}/`;
    const kw=uniq([...x.t.split(/[:,–-]/).map(y=>y.trim()).filter(y=>y.length>3).slice(0,3),'sommelier career','how to become a sommelier','sommelier jobs',x.c.toLowerCase()+' for sommeliers','wine career']);
    const body=`<p class="meta">${esc(x.c)} · ${esc(x.d)}</p><p class="lead">${esc(x.s)}</p>${x.b.map(p=>`<p>${esc(p)}</p>`).join('\n')}
${x.k&&x.k.length?`<h2>Key points</h2><ul class="list">${x.k.map(k=>`<li>${esc(k)}</li>`).join('')}</ul>`:''}
${x.r&&x.r.length?`<h2>Sources</h2><ul class="list">${x.r.map(r=>`<li><a href="${esc(r[1])}" target="_blank" rel="noopener">${esc(r[0])}</a></li>`).join('')}</ul>`:''}
<p><a class="btn" href="${up}careers/">More sommelier career guides</a></p>`;
    pages.push([rel,page({rel,title:T(x.t),desc:DS(...splitS(x.s),['A sommelier career guide from The Wine Reference','A sommelier career guide']),keywords:kw,h1:x.t,crumbs:[['Sommelier careers','careers/'],[x.t,rel]],body,
      jsonld:{"@type":"Article","headline":x.t,"description":x.s,"datePublished":x.d,"author":{"@type":"Person","name":"Diego Muntoni","jobTitle":"Head of Bars and Beverage"},"mainEntityOfPage":SITE+rel}})]);
  }
  {const rel='careers/',up='../';const body=`<p class="lead">In-depth guides to a career in wine by Diego Muntoni, head of bars and beverage: qualifications, roles, skills, interviews, pay and progression. A new guide every week.</p><div class="grid">${CGv.map(x=>`<a class="card" href="${up}careers/${x.id}/"><div class="meta">${esc(x.c)} · ${esc(x.d)}</div><h2 class="ch">${esc(x.t)}</h2><p>${esc(x.s)}</p></a>`).join('')}</div>
<p><a class="btn" href="${up}#careers">Find sommelier jobs and use the job tracker</a></p>`;
   pages.push([rel,page({rel,title:TT('Sommelier Careers: How to Become a Sommelier','Sommelier Careers'),desc:'How to become a sommelier: qualifications (Court of Master Sommeliers, WSET), roles, skills, interviews, pay and career progression, from a wine professional.',
     keywords:['sommelier career','how to become a sommelier','sommelier qualifications','sommelier jobs','wine career','Court of Master Sommeliers','WSET'],h1:'Sommelier careers',crumbs:[['Sommelier careers',rel]],body,jsonld:{"@type":"CollectionPage","name":"Sommelier careers","url":SITE+rel}})]);}

  // ---------- NEWSLETTER (data/newsletter.json) ----------
  {let NI=[];try{NI=JSON.parse(fs.readFileSync(path.join(ROOT,'data','newsletter.json'),'utf8')).issues||[]}catch(e){console.warn('newsletter.json not read:',e.message)}
   NI=NI.filter(x=>x.d<=today);const abs=u=>/^https?:/.test(u||'')?u:SITE+(u||'');
   for(const x of NI){const up='../../',rel=`newsletter/${x.id}/`;
     const body=`<p class="meta">Newsletter · ${esc(x.d)}</p><p class="lead">${esc(x.intro)}</p>
${x.items.map(it=>`<h2>${esc(it.h)}</h2><p>${esc(it.p)}</p><p><a class="btn" href="${esc(abs(it.u))}">${esc(it.cta||'Read more')}</a></p>`).join('\n')}
<p>${esc(x.outro)}</p>
<p class="muted" style="font-size:14px">Missed an issue? <a href="${up}newsletter/">See all newsletters</a>.</p>`;
     pages.push([rel,page({rel,title:T(x.subject),desc:DS(...splitS(x.preview),['A past issue of The Wine Reference newsletter','A past newsletter issue']),keywords:['wine newsletter','The Wine Reference newsletter','wine recommendations','sommelier tips'],h1:x.subject,crumbs:[['Newsletter','newsletter/'],[x.d,rel]],body,
       jsonld:{"@type":"Article","headline":x.subject,"description":x.preview,"datePublished":x.d,"author":{"@type":"Person","name":"Diego Muntoni"},"mainEntityOfPage":SITE+rel}})]);}
   const rel='newsletter/',up='../';const body=`<p class="lead">A short weekly email from Diego Muntoni, head of bars and beverage: new wine stories, bottles worth opening, spirits and career advice. One email a week at most; unsubscribe any time.</p>
<h2>Past issues</h2><div class="grid">${NI.map(x=>`<a class="card" href="${up}newsletter/${x.id}/"><div class="meta">${esc(x.d)}</div><h3>${esc(x.subject)}</h3><p>${esc(x.preview)}</p></a>`).join('')||'<p class="muted">The first issue is on its way.</p>'}</div>`;
   pages.push([rel,page({rel,title:TT('The Wine Reference Newsletter: Weekly Wine Picks & Stories','The Wine Reference Newsletter'),desc:'Sign up for a short weekly email from a wine professional: new wine stories, bottles worth opening, spirits and career advice. Read past issues here.',keywords:['wine newsletter','weekly wine email','wine recommendations','sommelier newsletter'],h1:'The Wine Reference newsletter',crumbs:[['Newsletter',rel]],body,jsonld:{"@type":"CollectionPage","name":"The Wine Reference newsletter","url":SITE+rel}})]);}

  // ---- Seasonal guides (13 Dec 2026): dry-january/, burns-night-wine-whisky/, valentines-day-wine/ from tools/seasonal_guides.js ----
  {const SG=require('./seasonal_guides.js'),have=new Set(pages.map(x=>x[0]));
    for(const g of SG){const rel=g.slug+'/',up='../';
      const lk=(t,l)=>{if(!l)return esc(t);if(!have.has(l)){console.error('seasonal guide '+g.slug+': no page for link',l);return esc(t)}return `<a href="${up}${l}">${esc(t)}</a>`};
      const sec=x=>`<h2 id="${slug(x.h)}">${esc(x.h)}</h2>${(x.p||[]).map(t=>`<p>${esc(t)}</p>`).join('')}${(x.items||[]).map(([t,d,l])=>`<section class="xm"><h3>${lk(t,l)}</h3><p>${esc(d)}</p></section>`).join('')}`;
      const h=g.hero,body=`<img class="hero" src="${up}img/p/${esc(h[0])}" alt="${esc(h[3])}" width="800" height="533" fetchpriority="high" decoding="async"><p class="credit">Photo: <a href="https://unsplash.com/@${esc(h[2])}?utm_source=wine_reference&amp;utm_medium=referral" target="_blank" rel="noopener noreferrer">${esc(h[1])}</a> on Unsplash</p>
<p class="lead">${esc(g.intro[0])}</p>${g.intro.slice(1).map(t=>`<p>${esc(t)}</p>`).join('')}
<nav class="toc" aria-label="On this page"><ol>${g.sections.map(x=>`<li><a href="#${slug(x.h)}">${esc(x.h)}</a></li>`).join('')}</ol></nav>
${g.sections.map(sec).join('\n')}
<p class="vnote">Please drink responsibly. <a href="${up}terms/">Responsible drinking</a></p>
<p>${g.cta.map(([t,l])=>`<a class="btn" href="${up}${l}">${esc(t)}</a>`).join(' ')}</p>`;
      pages.push([rel,page({rel,title:TT(g.title),desc:g.desc,keywords:g.keywords,h1:g.h1,crumbs:[['Food pairing','food-pairing/'],[g.crumb,rel]],body,img:'img/p/'+h[0],imgAlt:h[3],
        jsonld:{"@type":"Article","headline":g.h1,"description":g.desc,"author":{"@type":"Person","name":"Diego Muntoni"},"mainEntityOfPage":SITE+rel}})]);
      have.add(rel);}}
  const GSN={};for(const n in GS)GSN[GS[n]]=n;
  const AMB=new Set(R.map(r=>r[0]).filter(n=>gfind(n)).map(n=>esc(n).toLowerCase()));
  const AMBL=h=>h.replace(/<a ((?:class="chip" )?href="[^"]*?(grapes|regions)\/([^\/"]+)\/")>([^<]+)<\/a>/g,(m,a,k,sl,t)=>{if(!AMB.has(t.trim().toLowerCase()))return m;
    const g=GSN[sl];const lab=k=='regions'?`${t} (wine region)`:`${t} (${g&&gplain(g)!=gplain(t.replace(/&[a-z]+;/g,''))?esc(g)+' ':''}grape)`;return `<a ${a} aria-label="${lab}">${t}</a>`});
  const seen=new Set();for(const [rel,html0] of pages){const html=AMBL(html0);if(seen.has(rel))throw new Error('Duplicate page '+rel);seen.add(rel);write(rel,html)}
  console.log('pages written:',pages.length);
  // RSS feed of the wine stories (feed.xml at the site root, newest 30 published stories)
  {const td=new Date().toISOString().slice(0,10);const live=(ST||[]).filter(x=>x.d<=td).sort((a,b)=>b.d.localeCompare(a.d)).slice(0,30);
   const x=t=>String(t==null?'':t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
   const items=live.map(it=>{const u=SITE+'stories/'+slug(it.id)+'/';return `<item><title>${x(it.t)}</title><link>${u}</link><guid isPermaLink="true">${u}</guid><pubDate>${new Date(it.d+'T07:00:00Z').toUTCString()}</pubDate><category>${x(it.c)}</category><description>${x(it.s)}</description>${it.img?`<enclosure url="${SITE}img/s/${x(it.img[0])}" type="image/webp" length="0"/>`:''}</item>`}).join('\n');
   fs.writeFileSync(path.join(ROOT,'feed.xml'),`<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>The Wine Reference: wine stories</title><link>${SITE}stories/</link><atom:link href="${SITE}feed.xml" rel="self" type="application/rss+xml"/><description>A new wine story every day by Diego Muntoni: history, people, places and curious facts.</description><language>en-gb</language>${live[0]?`<lastBuildDate>${new Date(live[0].d+'T07:00:00Z').toUTCString()}</lastBuildDate>`:''}\n${items}\n</channel></rss>\n`);
   console.log('feed.xml:',live.length,'stories');}

  execSync('python3 tools/make_sitemap.py',{cwd:ROOT,stdio:'inherit'});
})().catch(e=>{console.error(e);process.exit(1)});
