#!/usr/bin/env node
/**
 * make-og.js - 1200x630 link-preview card per lead (WhatsApp/OG image).
 *
 * Usage: node make-og.js [leads.json] [outdir]
 * Needs google-chrome on PATH. One Chrome launch per lead (~0.7s each).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const AR2LAT = { 'ا': 'a', 'أ': 'a', 'إ': 'e', 'آ': 'a', 'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'g', 'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'z', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': 'a', 'غ': 'gh', 'ف': 'f', 'ق': 'q', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'و': 'w', 'ي': 'y', 'ى': 'a', 'ة': 'a', 'ء': '', 'ئ': 'e', 'ؤ': 'o', ' ': '-', '-': '-' };
const slugify = (lead, i) => {
  const clean = (raw) => String(raw || '').toLowerCase().split('')
    .map((c) => (AR2LAT[c] !== undefined ? AR2LAT[c] : c)).join('')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  for (const raw of [lead.name, lead.id]) {
    const s = clean(raw);
    if (s.length >= 3) return s.slice(0, 60).replace(/-+$/, '');
  }
  return 'demo-' + (i + 1);
};
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const card = (lead, cat) => `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<style>
*{box-sizing:border-box;margin:0;padding:0}
html{overflow:hidden}
html,body{overflow:hidden}body{width:1200px;height:630px;background:#0b0b0d;color:#f4f4f6;font-family:"Segoe UI","Noto Sans Arabic",Tahoma,sans-serif;overflow:hidden;position:relative}
.grid{position:absolute;inset:0;background-image:linear-gradient(#ffffff08 1px,transparent 1px),linear-gradient(90deg,#ffffff08 1px,transparent 1px);background-size:40px 40px}
.glow{position:absolute;width:900px;height:900px;border-radius:50%;background:radial-gradient(circle,#ff2d3f55,transparent 60%);left:-260px;top:40px}
.glow2{position:absolute;width:760px;height:760px;border-radius:50%;background:radial-gradient(circle,#e11d2e33,transparent 65%);right:-300px;top:-360px}
.wrap{position:relative;height:100%;padding:64px 72px;display:flex;flex-direction:column;justify-content:space-between}
.pill{display:inline-block;border-inline-start:6px solid #e11d2e;background:#e11d2e22;border:1px solid #e11d2e88;color:#ff8b95;padding:8px 18px;border-radius:999px;font-size:22px;font-weight:700}
h1{font-size:74px;line-height:1.15;margin:22px 0 14px;letter-spacing:-1px;max-width:800px}
p{color:#a3a3ae;font-size:28px;max-width:760px}
.foot{display:flex;align-items:center;justify-content:space-between;border-top:1px solid #26262e;padding-top:22px;font-size:22px;color:#8b8b96}
.foot b{color:#f5b72c;margin:0 7px}
.car{position:absolute;left:60px;bottom:130px;width:420px;opacity:.95}
</style></head><body>
<div class="grid"></div><div class="glow"></div><div class="glow2"></div>
<svg class="car" viewBox="0 0 640 440"><g fill="none" stroke="#f4f4f6" stroke-opacity=".92" stroke-width="7" stroke-linejoin="round"><path d="M74 300C74 276 88 266 112 262L152 256C176 212 214 192 262 192H386C430 192 462 212 486 256L528 262C552 266 566 276 566 300Z"/><circle cx="180" cy="300" r="34"/><circle cx="470" cy="300" r="34"/></g><g fill="none" stroke="#e11d2e" stroke-width="7" stroke-linecap="round"><path d="M70 372h44M70 392h68"/></g></svg>
<div class="wrap">
 <div>
  <span class="pill">${esc(lead.area || 'القاهرة')}${lead.category ? ' · ' + esc(lead.category) : ''}</span>
  <h1>${esc(lead.name)}</h1>
  <p>${esc(cat.sub)}</p>
 </div>
 <div class="foot"><span>نموذج تجريبي · تصميم <b>كريم طارق</b> · 01000889309</span><span>${esc(cat.label)}</span></div>
</div>
</body></html>`;

function main() {
  const inFile = process.argv[2] || 'leads.json';
  const outDir = process.argv[3] || 'out';
  const leads = JSON.parse(fs.readFileSync(inFile, 'utf8'));
  const ogDir = path.join(outDir, 'assets', 'og');
  fs.mkdirSync(ogDir, { recursive: true });
  const tmp = path.join(outDir, '.ogtmp');
  fs.mkdirSync(tmp, { recursive: true });

  // slugs come from build.js so the image name always matches the page path
  const slugFile = path.join(outDir, 'slugs.json');
  const slugMap = fs.existsSync(slugFile) ? JSON.parse(fs.readFileSync(slugFile, 'utf8')) : {};

  const src = fs.readFileSync(path.join(__dirname, 'build.js'), 'utf8');
  const pickCategory = new Function('require',
    src.slice(src.indexOf('const CATS ='), src.indexOf('/* ---------- icons ---------- */')) + '\nreturn pickCategory;')(require);

  const jobs = [];
  const seen = new Map();
  for (let i = 0; i < leads.length; i++) {
    const lead = leads[i];
    if (!lead || !lead.name) continue;
    let slug = slugMap[lead.id];
    if (!slug) {
      slug = slugify(lead, i);
      const k = (seen.get(slug) || 0) + 1;
      seen.set(slug, k);
      if (k > 1) slug = `${slug}-${k}`;
    }
    const html = path.resolve(tmp, slug + '.html');
    fs.writeFileSync(html, card(lead, pickCategory(lead)));
    const jpg = path.resolve(ogDir, slug + '.jpg');
    if (fs.existsSync(jpg)) continue;   // already rendered: makes a rerun a resume
    jobs.push({ html, png: path.resolve(ogDir, slug + '.png'), jpg });
  }

  const shoot = ({ html, png, jpg }) => new Promise((resolve, reject) => {
    execFile('google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=1200,630', '--virtual-time-budget=1200', `--screenshot=${png}`, 'file://' + html],
      { timeout: 60000 }, (err) => {
        if (err) return reject(err);
        execFile('python3', ['-c', "from PIL import Image;import sys;Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2],'JPEG',quality=82,optimize=True,progressive=True)", png, jpg], (e2) => {
          if (e2) return reject(e2);
          fs.unlinkSync(png);
          resolve();
        });
      });
  });

  (async () => {
    const CONC = 6;
    let done = 0;
    for (let i = 0; i < jobs.length; i += CONC) {
      await Promise.all(jobs.slice(i, i + CONC).map(shoot));
      done += Math.min(CONC, jobs.length - i);
      if (done % 40 === 0) console.log(`  ${done}/${jobs.length}`);
    }
    fs.rmSync(tmp, { recursive: true, force: true });
    console.log(`wrote ${done} og images -> ${ogDir}`);
  })();
}

main();
