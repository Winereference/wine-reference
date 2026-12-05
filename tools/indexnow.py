#!/usr/bin/env python3
"""Tell Bing (and the other IndexNow search engines: Yandex, Seznam, Naver, Yep) which pages changed.

Run by .github/workflows/pages.yml after each publish:
  python3 tools/indexnow.py <previous-commit-sha>   -> submits pages that are new or whose <lastmod> changed
  python3 tools/indexnow.py all                     -> submits every page in sitemap.xml (manual run)
If the previous sitemap can't be read, it falls back to pages with lastmod of today or yesterday.
Never fails the publish: errors are printed and the script exits 0.
"""
import datetime, json, re, subprocess, sys, urllib.request

HOST = 'thewinereference.co.uk'
KEY = '5213b8206923510c66264cdcdf688b2f'
# Send to the shared endpoint and to Bing's own (Bing's dashboard credits direct submissions sooner).
APIS = ['https://api.indexnow.org/indexnow', 'https://www.bing.com/indexnow']


def pairs(xml):
    return dict(re.findall(r'<loc>([^<]+)</loc>\s*<lastmod>([^<]+)</lastmod>', xml))


def main():
    arg = sys.argv[1] if len(sys.argv) > 1 else ''
    now = pairs(open('sitemap.xml', encoding='utf-8').read())
    if arg == 'all':
        urls = list(now)
    else:
        old = None
        if arg and not set(arg) <= {'0'}:
            try:
                old = pairs(subprocess.run(['git', 'show', f'{arg}:sitemap.xml'], capture_output=True, text=True, check=True).stdout)
            except Exception as e:
                print('previous sitemap not available:', str(e)[:120])
        if old:
            urls = [u for u, d in now.items() if old.get(u) != d]
            # Same-day edits keep the same <lastmod>, so also compare the content fingerprints in tools/page-dates.json.
            try:
                pd_now = json.load(open('tools/page-dates.json', encoding='utf-8'))
                pd_old = json.loads(subprocess.run(['git', 'show', f'{arg}:tools/page-dates.json'], capture_output=True, text=True, check=True).stdout)
                base = f'https://{HOST}/'
                for rel, v in pd_now.items():
                    u = base + rel
                    if u in now and u not in urls and (pd_old.get(rel) or [None])[0] != v[0]:
                        urls.append(u)
            except Exception as e:
                print('page fingerprints not compared:', str(e)[:120])
        else:
            day = datetime.date.today()
            recent = {str(day), str(day - datetime.timedelta(days=1))}
            urls = [u for u, d in now.items() if d in recent]
    urls = [u for u in urls if u.startswith(f'https://{HOST}/')]
    print(f'IndexNow: {len(urls)} changed page(s) of {len(now)}')
    try:
        with urllib.request.urlopen(f'https://{HOST}/{KEY}.txt', timeout=20) as r:
            body = r.read().decode().strip()
            print('key file:', r.status, 'matches' if body == KEY else f'MISMATCH ({body[:40]!r})')
    except Exception as e:
        print('key file check failed:', e)
    for API in (APIS if urls else []):
      for i in range(0, len(urls), 10000):
          body = json.dumps({'host': HOST, 'key': KEY, 'keyLocation': f'https://{HOST}/{KEY}.txt',
                             'urlList': urls[i:i + 10000]}).encode()
          req = urllib.request.Request(API, data=body, headers={'Content-Type': 'application/json; charset=utf-8'})
          try:
              with urllib.request.urlopen(req, timeout=30) as r:
                  print('IndexNow response:', API.split('/')[2], r.status)
          except urllib.error.HTTPError as e:
              print('IndexNow HTTP error:', e.code, e.read()[:200])
          except Exception as e:
              print('IndexNow failed:', e)


if __name__ == '__main__':
    main()
