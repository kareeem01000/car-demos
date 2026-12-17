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
import time
import hashlib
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
        if e.code in (403, 429) and 'rate limit' in (e.read()[:400].decode('utf-8', 'replace').lower()):
            # secondary rate limit: back off and retry this request
            for wait in (5, 15, 30, 60, 90):
                print(f'  rate limited, waiting {wait}s')
                time.sleep(wait)
                try:
                    with urllib.request.urlopen(r, timeout=120) as resp:
                        raw = resp.read()
                        return resp.status, (json.loads(raw) if raw else None)
                except urllib.error.HTTPError as e2:
                    if e2.code in (403, 429):
                        continue
                    raise SystemExit(f'{method} {path} -> {e2.code}')
            raise SystemExit('rate limited repeatedly, giving up')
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

    # 1. blobs (few at a time, cached by content so a retry resumes instead of
    #    re-uploading everything and tripping GitHub's secondary rate limit)
    cache_path = '/tmp/publish-blob-cache.json'
    cache = {}
    if os.path.exists(cache_path):
        try:
            cache = json.load(open(cache_path))
        except Exception:
            cache = {}
    key_of = lambda full: hashlib.sha1(open(full, 'rb').read()).hexdigest()

    def blob(item):
        full, rel = item
        k = key_of(full)
        if k in cache:
            return rel, cache[k]
        raw = open(full, 'rb').read()
        if os.path.splitext(rel)[1].lower() in TEXT_EXT:
            body = {'content': raw.decode('utf-8'), 'encoding': 'utf-8'}
        else:
            body = {'content': base64.b64encode(raw).decode(), 'encoding': 'base64'}
        _, out = req('POST', f'/repos/{a.repo}/git/blobs', token, body)
        time.sleep(0.12)
        return rel, out['sha'], k

    blobs = []
    with ThreadPoolExecutor(max_workers=3) as ex:
        for res in ex.map(blob, files):
            if len(res) == 2:
                rel, sha = res
            else:
                rel, sha, k = res
                cache[k] = sha
            blobs.append((rel, sha))
    json.dump(cache, open(cache_path, 'w'))
    print(f'uploaded {len(blobs)} blobs')

    # 2. parents (existing branch head, if any) and its tree, used as the base so
    #    files that are not in --dir are left alone instead of being deleted
    parents = []
    base_tree = None
    st, ref = req('GET', f'/repos/{a.repo}/git/ref/heads/{a.branch}', token, ok=(200, 404, 409))
    if st == 200 and ref and ref.get('object'):
        parents = [ref['object']['sha']]
        print('parent', parents[0])
        _, parent_commit = req('GET', f'/repos/{a.repo}/git/commits/{parents[0]}', token)
        base_tree = parent_commit['tree']['sha']
        print('base tree', base_tree)

    # 3. tree
    entries = [{'path': rel, 'mode': '100644', 'type': 'blob', 'sha': sha} for rel, sha in blobs]
    tree_body = {'tree': entries}
    if base_tree:
        tree_body['base_tree'] = base_tree
    _, tree = req('POST', f'/repos/{a.repo}/git/trees', token, tree_body)
    print('tree', tree['sha'])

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
