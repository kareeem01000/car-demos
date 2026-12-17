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
@font-face{font-family:'Almarai';font-weight:400;src:url("../assets/fonts/almarai-400-ar.woff2") format("woff2")}
@font-face{font-family:'Almarai';font-weight:700;src:url("../assets/fonts/almarai-700-ar.woff2") format("woff2")}
@font-face{font-family:'Almarai Latin';font-weight:400;src:url("../assets/fonts/almarai-400-latin.woff2") format("woff2")}
@font-face{font-family:'Almarai Latin';font-weight:700;src:url("../assets/fonts/almarai-700-latin.woff2") format("woff2")}
*{box-sizing:border-box;margin:0;padding:0}
html,body{overflow:hidden}
body{width:1200px;height:630px;background:#FAF8F5;color:#14161A;font-family:'Almarai','Almarai Latin',system-ui,Tahoma,sans-serif}
.wrap{height:100%;padding:62px 76px 54px;display:flex;flex-direction:column;justify-content:space-between}
.mid{flex:1;display:flex;flex-direction:column;justify-content:center;padding-bottom:10px}
.kicker{display:flex;align-items:center;gap:14px;font-size:23px;font-weight:700;color:#5C6169}
.dot{width:11px;height:11px;border-radius:50%;background:#0F7A52;flex:0 0 auto}
h1{font-size:72px;line-height:1.16;font-weight:700;max-width:1000px;overflow-wrap:break-word}
.sub{font-size:27px;color:#5C6169;margin-top:16px;max-width:900px}
.foot{border-top:1px solid #E5E1D9;padding-top:20px;font-size:21px;color:#5C6169}
.foot b{color:#14161A;font-weight:700}
</style></head><body>
<div class="wrap">
 <div class="mid">
  <div class="kicker"><span class="dot"></span>${esc(lead.area || 'القاهرة')} · ${esc(cat.label)}</div>
  <h1 style="margin-top:26px">${esc(lead.name)}</h1>
  <div class="sub">${esc(cat.sub)}</div>
 </div>
 <div class="foot">نموذج تجريبي · تصميم <b>كريم طارق</b> · <span dir="ltr">0100 088 9309</span></div>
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
    const CONC = 8;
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
