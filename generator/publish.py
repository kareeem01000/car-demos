#!/usr/bin/env python3
"""
publish.py - push a built site directory to a GitHub repo in one commit.

Uses the GitHub Git Data API (blobs -> tree -> commit -> ref update), so no
git binary and no local clone are needed. Re-runnable: an existing branch is
updated on top of its current head instead of being force-replaced.

Usage:
  python3 publish.py --dir out --repo kareeem01000/car-demos \
      --token-file /tmp/gh_token [--branch main] [--message "..."] [--dry-run]
"""
import argparse
import base64
import json
import os
import sys
import urllib.request
import urllib.error
from concurrent.futures import ThreadPoolExecutor

API = 'https://api.github.com'
TEXT_EXT = {'.html', '.txt', '.json', '.css', '.js', '.svg', '.md', '.xml'}


def req(method, path, token, body=None, ok=(200, 201, 204)):
    url = path if path.startswith('http') else API + path
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    r.add_header('Authorization', 'Bearer ' + token)
    r.add_header('Accept', 'application/vnd.github+json')
    r.add_header('X-GitHub-Api-Version', '2022-11-28')
    r.add_header('User-Agent', 'instinct-car-demos')
    if data:
        r.add_header('Content-Type', 'application/json')
    try:
        with urllib.request.urlopen(r, timeout=120) as resp:
            raw = resp.read()
            return resp.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            parsed = json.loads(raw)
        except Exception:
            parsed = {'raw': raw[:400].decode('utf-8', 'replace')}
        if e.code in ok:
            return e.code, parsed
        raise SystemExit(f'{method} {path} -> {e.code}: {json.dumps(parsed)[:600]}')


def walk(root):
    for base, _dirs, files in os.walk(root):
        for f in files:
            if f.startswith('.'):
                continue
            full = os.path.join(base, f)
            yield full, os.path.relpath(full, root).replace(os.sep, '/')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dir', required=True)
    ap.add_argument('--repo', required=True, help='owner/name')
    ap.add_argument('--token-file', required=True)
    ap.add_argument('--branch', default='main')
    ap.add_argument('--message', default='car-service demo sites')
    ap.add_argument('--dry-run', action='store_true')
    a = ap.parse_args()

    token = open(a.token_file).read().strip()
    files = sorted(walk(a.dir))
    print(f'{len(files)} files under {a.dir}')

    if a.dry_run:
        for full, rel in files[:10]:
            print(' ', rel, os.path.getsize(full))
        print('  ...')
        return

    # 0. an empty repo cannot take blobs: seed the branch with one tiny file first
    st, _ = req('GET', f'/repos/{a.repo}/git/ref/heads/{a.branch}', token, ok=(200, 404, 409))
    if st != 200:
        req('PUT', f'/repos/{a.repo}/contents/.init', token,
            {'message': 'init', 'content': base64.b64encode(b'init\n').decode(), 'branch': a.branch})
        print('seeded empty repo')

    # 1. blobs (parallel)
    def blob(item):
        full, rel = item
        raw = open(full, 'rb').read()
        if os.path.splitext(rel)[1].lower() in TEXT_EXT:
            body = {'content': raw.decode('utf-8'), 'encoding': 'utf-8'}
        else:
            body = {'content': base64.b64encode(raw).decode(), 'encoding': 'base64'}
        _, out = req('POST', f'/repos/{a.repo}/git/blobs', token, body)
        return rel, out['sha']

    with ThreadPoolExecutor(max_workers=8) as ex:
        blobs = list(ex.map(blob, files))
    print(f'uploaded {len(blobs)} blobs')

    # 2. tree
    entries = [{'path': rel, 'mode': '100644', 'type': 'blob', 'sha': sha} for rel, sha in blobs]
    _, tree = req('POST', f'/repos/{a.repo}/git/trees', token, {'tree': entries})
    print('tree', tree['sha'])

    # 3. parents (existing branch head, if any)
    parents = []
    st, ref = req('GET', f'/repos/{a.repo}/git/ref/heads/{a.branch}', token, ok=(200, 404, 409))
    if st == 200 and ref and ref.get('object'):
        parents = [ref['object']['sha']]
        print('parent', parents[0])

    # 4. commit
    body = {'message': a.message, 'tree': tree['sha']}
    if parents:
        body['parents'] = parents
    _, commit = req('POST', f'/repos/{a.repo}/git/commits', token, body)
    print('commit', commit['sha'])

    # 5. ref
    if parents:
        req('PATCH', f'/repos/{a.repo}/git/refs/heads/{a.branch}', token, {'sha': commit['sha'], 'force': False})
    else:
        req('POST', f'/repos/{a.repo}/git/refs', token, {'ref': f'refs/heads/{a.branch}', 'sha': commit['sha']})
    print('branch', a.branch, '->', commit['sha'])
    print(f'https://github.com/{a.repo}')


if __name__ == '__main__':
    main()
