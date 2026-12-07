#!/usr/bin/env node
/**
 * build.js - demo-site generator for car-service leads.
 *
 * Usage:  node build.js [leads.json] [outdir]
 *         node build.js leads.json out
 *
 * Input: JSON array of leads:
 *   id, name, category, area, address, phone, whatsapp, map_url,
 *   has_website, website_url, rating, reviews, source_url
 *
 * Output: <outdir>/sites/<slug>/index.html  (one page per lead)
 *         <outdir>/index.html               (list of all demos)
 *         <outdir>/robots.txt               (everything disallowed)
 *
 * Honesty rules baked in:
 *  - every page carries <meta name="robots" content="noindex,nofollow">
 *  - a quiet demo banner + footer line naming Kareem Tarek as the author
 *  - no years in business, no invented reviews, no invented staff names,
 *    no prices, no opening hours. Missing fields are omitted, not faked.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const AUTHOR = { name: 'كريم طارق', phone: '01000889309', wa: '201000889309' };

/* ---------- helpers ---------- */

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const AR2LAT = { 'ا': 'a', 'أ': 'a', 'إ': 'e', 'آ': 'a', 'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'g', 'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'z', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': 'a', 'غ': 'gh', 'ف': 'f', 'ق': 'q', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'و': 'w', 'ي': 'y', 'ى': 'a', 'ة': 'a', 'ء': '', 'ئ': 'e', 'ؤ': 'o', 'ﻻ': 'la', '،': '-', ' ': '-', '-': '-' };

function slugify(lead, index) {
  const clean = (raw) => String(raw || '').toLowerCase()
    .split('').map((ch) => (AR2LAT[ch] !== undefined ? AR2LAT[ch] : ch)).join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  // prefer the lead's id, then its name, then a stable fallback
  for (const raw of [lead.name, lead.id]) {
    const s = clean(raw);
    if (s.length >= 3) return s.slice(0, 60).replace(/-+$/, '');
  }
  return 'demo-' + (index + 1);
}

/** digits-only international form for wa.me / tel: */
function intl(phone) {
  if (!phone) return '';
  let d = String(phone).replace(/[^\d+]/g, '');
  const plus = d.startsWith('+');
  d = d.replace(/\D/g, '');
  if (!d) return '';
  if (plus) return d;
  if (d.startsWith('00')) return d.slice(2);
  if (d.startsWith('20')) return d;
  if (d.startsWith('0')) return '20' + d.slice(1);      // 01012345678 -> 201012345678
  if (d.length === 10 && d.startsWith('1')) return '20' + d; // 1012345678
  return d;
}

function prettyPhone(phone) {
  const d = intl(phone);
  if (!d) return '';
  if (d.startsWith('20') && d.length === 12) {
    const local = '0' + d.slice(2);
    return local.replace(/(\d{3})(\d{3})(\d{4})/, '$1 $2 $3');
  }
  return '+' + d;
}

/* ---------- category model ---------- */

const CATS = {
  mechanic: {
    label: 'صيانة سيارات',
    head: ['صيانة', 'عربيتك'],
    sub: 'ميكانيكا، عفشة، كهرباء، وتكييف في مكان واحد.',
    about: 'المكان شغال في صيانة السيارات من الميكانيكا والعفشة للكهربا والتكييف. تقدر تبعت نوع العربية والمشكلة على واتساب قبل ما تيجي، وإحنا نقولك الخطوة الجاية.',
    wa: 'عايز أستفسر عن صيانة عربيتي',
    services: [
      { t: 'فحص وتشخيص بالكمبيوتر', d: 'كشف الأعطال بجهاز التشخيص قبل أي إصلاح.', i: 'diag' },
      { t: 'ميكانيكا', d: 'صيانة المحرك ومعالجة الأعطال الميكانيكية.', i: 'engine' },
      { t: 'عفشة', d: 'صيانة العفشة الأمامية والخلفية وضبطها.', i: 'susp' },
      { t: 'كهرباء سيارات', d: 'كشف وإصلاح أعطال الكهربا والدينامو والمارش.', i: 'bolt' },
      { t: 'تكييف', d: 'صيانة التكييف وشحن الفريون.', i: 'ac' },
      { t: 'تغيير زيوت وفلاتر', d: 'تغيير الزيت والفلاتر بالسعر المتفق عليه.', i: 'oil' },
    ],
  },
  wash: {
    label: 'غسيل وتنظيف سيارات',
    head: ['غسيل', 'عربيتك'],
    sub: 'غسيل خارجي وداخلي، تلميع، وتنظيف من جوه.',
    about: 'المكان متخصص في غسيل وتنظيف السيارات: غسيل خارجي وداخلي، تنظيف الموتور، وتلميع. تقدر تسأل عن الميعاد والمدة على واتساب قبل ما تيجي.',
    wa: 'عايز أسأل عن غسيل العربية',
    services: [
      { t: 'غسيل خارجي', d: 'غسيل جسم العربية وتنشيف آمن على الدهان.', i: 'drop' },
      { t: 'غسيل داخلي', d: 'تنظيف الكراسي والفرش والتقفيل من جوه.', i: 'seat' },
      { t: 'تلميع', d: 'تلميع الدهان وإزالة الخدوش السطحية.', i: 'shine' },
      { t: 'تنظيف الموتور', d: 'تنظيف حوض الموتور بدون ضرر للكهربا.', i: 'engine' },
      { t: 'تنظيف الجنوط', d: 'تنظيف الجنوط والكاوتش من التراب والصدأ.', i: 'wheel' },
      { t: 'تعقيم وتنشيف', d: 'تعقيم الكابينة وتنشيف كامل بعد الغسيل.', i: 'spray' },
    ],
  },
  electric: {
    label: 'كهرباء سيارات',
    head: ['كهربا', 'عربيتك'],
    sub: 'بطاريات، دينامو، مارش، وكشف أعطال بالكمبيوتر.',
    about: 'المكان متخصص في كهرباء السيارات: بطاريات، دينامو ومارش، وأعطال الضفيرة، مع كشف بالكمبيوتر. لو العربية بتقطع أو مش بتدور، ابعث التفاصيل على واتساب.',
    wa: 'عندي مشكلة كهربا في العربية',
    services: [
      { t: 'بطاريات', d: 'فحص البطارية وتغييرها لو محتاجة.', i: 'battery' },
      { t: 'دينامو ومارش', d: 'صيانة وإصلاح الدينامو والمارش.', i: 'bolt' },
      { t: 'ضفيرة وأعطال كهربا', d: 'تتبع أعطال الكهربا وإصلاح الضفيرة.', i: 'wire' },
      { t: 'كشف بالكمبيوتر', d: 'قراءة أعطال الكنترول بجهاز التشخيص.', i: 'diag' },
      { t: 'إنارة وإشارات', d: 'إصلاح الإنارة والإشارات والكلاكسون.', i: 'light' },
      { t: 'كشافات وليدات', d: 'تركيب وصيانة الكشافات والليدات.', i: 'bulb' },
    ],
  },
  ac: {
    label: 'تكييف سيارات',
    head: ['تكييف', 'عربيتك'],
    sub: 'شحن فريون، صيانة الكمبروسر، وكشف التسريب.',
    about: 'المكان متخصص في تكييف السيارات: شحن فريون، صيانة الكمبروسر، وتنظيف دورة التكييف، مع كشف التسريب. قولنا نوع العربية والمشكلة على واتساب.',
    wa: 'عايز أظبط تكييف العربية',
    services: [
      { t: 'شحن فريون', d: 'شحن الفريون بالكمية المناسبة للعربية.', i: 'snow' },
      { t: 'صيانة الكمبروسر', d: 'فحص وإصلاح أو تغيير الكمبروسر.', i: 'engine' },
      { t: 'كشف تسريب', d: 'تحديد مكان التسريب قبل الشحن.', i: 'search' },
      { t: 'تنظيف دورة التكييف', d: 'تنظيف المواسير والرادياتير الداخلي.', i: 'wind' },
      { t: 'فلتر تكييف', d: 'تغيير فلتر التكييف وتنظيف الفتحات.', i: 'filter' },
      { t: 'فحص كامل للتكييف', d: 'فحص الضغط والحرارة والأداء.', i: 'diag' },
    ],
  },
  body: {
    label: 'سمكرة ودوكو',
    head: ['سمكرة', 'ودوكو'],
    sub: 'إصلاح الخبطات، السمكرة، والدهان.',
    about: 'المكان شغال في السمكرة والدوكو: إصلاح الخبطات، السمكرة، والدهان. ابعث صورة الضرر على واتساب وإحنا نقولك الشغل محتاج إيه.',
    wa: 'عايز أعرف تكلفة سمكرة ودوكو',
    services: [
      { t: 'سمكرة', d: 'فرد وإصلاح الصاج بعد الخبطة.', i: 'hammer' },
      { t: 'دوكو ودهان', d: 'دهان الجزء المتضرر ومطابقة اللون.', i: 'spray' },
      { t: 'إصلاح خبطات', d: 'معالجة الخبطات الصغيرة بدون دهان زيادة.', i: 'dent' },
      { t: 'تلميع وتنعيم', d: 'تلميع الدهان بعد الشغل.', i: 'shine' },
      { t: 'معالجة صدأ', d: 'تنظيف الصدأ وحماية المكان قبل الدهان.', i: 'shield' },
      { t: 'تركيب إكصدامات', d: 'فك وتركيب وضبط الإكصدامات والفوانيس.', i: 'car' },
    ],
  },
  tires: {
    label: 'كاوتش وترصيص',
    head: ['كاوتش', 'عربيتك'],
    sub: 'كاوتش جديد، ترصيص، ونيتروجين.',
    about: 'المكان متخصص في الكاوتش والترصيص: تغيير الكاوتش، الترصيص، والنيتروجين، مع إصلاح البنشر. اسأل عن المقاسات المتاحة على واتساب.',
    wa: 'عايز أسأل عن كاوتش لعربيتي',
    services: [
      { t: 'كاوتش جديد', d: 'مقاسات مختلفة حسب نوع العربية.', i: 'wheel' },
      { t: 'ترصيص', d: 'ترصيص العجل وتوازن الاتجاه.', i: 'balance' },
      { t: 'نيتروجين', d: 'تعبئة الكاوتش بالنيتروجين.', i: 'gauge' },
      { t: 'إصلاح بنشر', d: 'إصلاح البنشر والثقوب.', i: 'patch' },
      { t: 'تبديل وتدوير', d: 'تبديل الكاوتش للحفاظ على العمر.', i: 'swap' },
      { t: 'فحص الكاوتش', d: 'فحص الحالة والنقشة والضغط.', i: 'diag' },
    ],
  },
  oil: {
    label: 'زيوت وفلاتر',
    head: ['زيوت', 'وفلاتر'],
    sub: 'تغيير الزيت والفلاتر وشيك السوائل.',
    about: 'المكان متخصص في تغيير الزيوت والفلاتر وشيك السوائل. اسأل عن نوع الزيت المناسب لعربيتك على واتساب.',
    wa: 'عايز أغيّر زيت عربيتي',
    services: [
      { t: 'تغيير زيت الموتور', d: 'زيت حسب مواصفات العربية.', i: 'oil' },
      { t: 'فلتر زيت', d: 'تغيير فلتر الزيت مع كل غيار.', i: 'filter' },
      { t: 'فلتر هواء', d: 'تغيير فلتر الهواء.', i: 'wind' },
      { t: 'شيك السوائل', d: 'مراجعة مية التبريد والفرامل والزيت.', i: 'drop' },
      { t: 'تغيير زيت الفتيس', d: 'تغيير زيت الفتيس حسب النوع.', i: 'gear' },
      { t: 'فحص سريع', d: 'فحص عام سريع قبل السفر.', i: 'diag' },
    ],
  },
  parts: {
    label: 'قطع غيار سيارات',
    head: ['قطع غيار', 'عربيتك'],
    sub: 'قطع غيار واكسسوارات حسب نوع العربية.',
    about: 'المكان بيوفر قطع غيار واكسسوارات للسيارات حسب النوع والموديل. ابعث نوع العربية وسنة الصنع على واتساب وإحنا نقولك المتاح.',
    wa: 'عايز أسأل عن قطعة غيار',
    services: [
      { t: 'قطع غيار', d: 'قطع حسب نوع العربية والموديل.', i: 'gear' },
      { t: 'فلاتر', d: 'فلاتر زيت وهواء وبنزين.', i: 'filter' },
      { t: 'زيوت وسوائل', d: 'زيوت وسوائل بمواصفات معتمدة.', i: 'oil' },
      { t: 'بطاريات', d: 'بطاريات بمقاسات مختلفة.', i: 'battery' },
      { t: 'اكسسوارات', d: 'اكسسوارات داخلية وخارجية.', i: 'star' },
      { t: 'استشارة قطعة', d: 'اسأل قبل ما تشتري عشان تتأكد من المقاس.', i: 'search' },
    ],
  },
  suspension: {
    label: 'عفشة ومساعدين',
    head: ['عفشة', 'عربيتك'],
    sub: 'مساعدين، سوست، مقصات، وضبط زوايا.',
    about: 'المكان شغال في عفشة السيارات: مساعدين وسوست ومقصات وبوشنجات، مع ضبط الزوايا. قولنا نوع العربية والعرض اللي عندك على واتساب.',
    wa: 'عايز أظبط عفشة العربية',
    services: [
      { t: 'مساعدين', d: 'فحص وتغيير المساعدين الأمامي والخلفي.', i: 'susp' },
      { t: 'سوست', d: 'تغيير السوست وضبط ارتفاع العربية.', i: 'susp' },
      { t: 'مقصات وبوشنجات', d: 'تغيير المقصات والجلود والبوشنجات.', i: 'gear' },
      { t: 'ضبط زوايا', d: 'ضبط زوايا العجل بعد شغل العفشة.', i: 'balance' },
      { t: 'فحص العفشة', d: 'كشف كامل على العفشة قبل أي شغل.', i: 'diag' },
      { t: 'صوت وطرقعة', d: 'تحديد مصدر الطرقعة في العفشة وإصلاحه.', i: 'search' },
    ],
  },
  accessories: {
    label: 'اكسسوارات سيارات',
    head: ['اكسسوارات', 'عربيتك'],
    sub: 'كماليات، فرش، كشافات، وعزل حراري.',
    about: 'المكان بيوفر اكسسوارات وكماليات للسيارات: فرش، كشافات، سنتر لوك، وعزل حراري. ابعث نوع العربية على واتساب وإحنا نقولك المتاح.',
    wa: 'عايز أسأل عن اكسسوارات لعربيتي',
    services: [
      { t: 'فرش وكراسي', d: 'فرش جلد وقماش وتجليد الكراسي.', i: 'seat' },
      { t: 'كشافات وليدات', d: 'تركيب كشافات وليدات وإنارة إضافية.', i: 'bulb' },
      { t: 'عزل حراري', d: 'عزل حرارة وضوضاء للكابينة.', i: 'shield' },
      { t: 'سنتر لوك وإنذار', d: 'تركيب سنتر لوك وجهاز إنذار.', i: 'bolt' },
      { t: 'كاميرات وحساسات', d: 'تركيب كاميرا خلفية وحساسات ركن.', i: 'light' },
      { t: 'كماليات', d: 'كماليات داخلية وخارجية حسب المتاح.', i: 'star' },
    ],
  },
  general: {
    label: 'خدمات سيارات',
    head: ['خدمة', 'عربيتك'],
    sub: 'خدمات سيارات متكاملة في مكان واحد.',
    about: 'المكان بيقدم خدمات للسيارات. ابعث نوع العربية واللي محتاجه على واتساب وإحنا نقولك الخطوة الجاية.',
    wa: 'عايز أستفسر عن خدمة لعربيتي',
    services: [
      { t: 'صيانة دورية', d: 'فحص وصيانة دورية للعربية.', i: 'diag' },
      { t: 'ميكانيكا', d: 'معالجة الأعطال الميكانيكية.', i: 'engine' },
      { t: 'كهرباء', d: 'كشف وإصلاح أعطال الكهربا.', i: 'bolt' },
      { t: 'تكييف', d: 'صيانة وشحن التكييف.', i: 'ac' },
      { t: 'زيوت وفلاتر', d: 'تغيير الزيت والفلاتر.', i: 'oil' },
      { t: 'استشارة', d: 'اسأل قبل ما تيجي وإحنا نوجهك.', i: 'search' },
    ],
  },
};

function pickCategory(lead) {
  // the declared category wins; the business name is only a fallback, because a
  // name like "مركز صيانة ... والتكييف" would otherwise be filed under AC
  const match = (hay) => {
    if (!hay) return null;
    const has = (...w) => w.some((x) => hay.includes(x));
    if (has('غسيل', 'مغسلة', 'wash', 'تنظيف', 'detailing', 'تلميع')) return CATS.wash;
    if (has('تكييف', 'فريون', 'air con', 'a/c')) return CATS.ac;
    if (has('كهربا', 'كهرباء', 'electric', 'بطاريات', 'battery')) return CATS.electric;
    if (has('سمكرة', 'دوكو', 'دهان', 'body', 'paint', 'dent')) return CATS.body;
    if (has('كاوتش', 'إطارات', 'اطارات', 'tire', 'tyre', 'ترصيص')) return CATS.tires;
    if (has('زيت', 'زيوت', 'oil', 'lube', 'فلاتر')) return CATS.oil;
    if (has('قطع غيار', 'spare', 'parts', 'اكسسوار', 'accessor')) return CATS.parts;
    if (has('صيانة', 'ميكانيكا', 'mechanic', 'workshop', 'service', 'مركز', 'ورشة', 'جراج')) return CATS.mechanic;
    return null;
  };
  const slug = String(lead.category || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  const bySlug = {
    car_workshop: CATS.mechanic, mechanic: CATS.mechanic, workshop: CATS.mechanic,
    car_wash: CATS.wash, wash: CATS.wash, car_washing: CATS.wash,
    tire_shop: CATS.tires, tires: CATS.tires, tyre_shop: CATS.tires,
    auto_electrical: CATS.electric, electrical: CATS.electric, electrician: CATS.electric,
    car_accessories: CATS.accessories, accessories: CATS.accessories,
    body_shop: CATS.body, body: CATS.body, paint: CATS.body,
    suspension: CATS.suspension,
    oil_change: CATS.oil, oil: CATS.oil,
  };
  return bySlug[slug]
    || match(slug.replace(/_/g, ' '))
    || match(String(lead.name || '').toLowerCase())
    || CATS.general;
}

/* ---------- icons ---------- */

const ICONS = {
  diag: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4M7 10h2l1.5-3 2 6 1.5-3h3"/>',
  engine: '<path d="M4 12h2l2-3h5l2 3h3v4h-3l-2 3H8l-2-3H4z"/><path d="M9 6h6"/>',
  susp: '<path d="M8 3h8M8 21h8M12 3v18M8 7l8 2M8 11l8 2M8 15l8 2"/>',
  bolt: '<path d="M13 2 4 14h6l-1 8 9-12h-6z"/>',
  ac: '<path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9"/><circle cx="12" cy="12" r="2"/>',
  oil: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  wheel: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 4v5M12 15v5M4 12h5M15 12h5"/>',
  battery: '<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 7V4h3v3M14 7V4h3v3M8 12h3M9.5 10.5v3M14 12h3"/>',
  wire: '<path d="M4 6c4 0 4 12 8 12s4-12 8-12"/>',
  light: '<path d="M5 8h8a4 4 0 0 1 0 8H5z"/><path d="M18 9l3-2M18 15l3 2"/>',
  bulb: '<circle cx="12" cy="10" r="5"/><path d="M10 18h4M11 21h2"/>',
  snow: '<path d="M12 2v20M4 7l16 10M20 7 4 17"/>',
  wind: '<path d="M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M16 16l5 5"/>',
  hammer: '<path d="M14 4l6 6-3 3-6-6zM11 7 4 14l-1 6 6-1 7-7"/>',
  spray: '<rect x="4" y="9" width="8" height="12" rx="2"/><path d="M8 9V5h3M15 5h.01M18 8h.01M15 11h.01M18 14h.01M15 17h.01"/>',
  dent: '<path d="M3 15c4 0 5-6 9-6s5 6 9 6"/><path d="M6 19h12"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  car: '<path d="M4 15h16l-2-6H6z"/><circle cx="7.5" cy="17.5" r="1.5"/><circle cx="16.5" cy="17.5" r="1.5"/>',
  balance: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18"/>',
  gauge: '<path d="M4 18a8 8 0 1 1 16 0"/><path d="M12 18l4-5"/>',
  patch: '<circle cx="12" cy="12" r="8"/><path d="M8 12h8M12 8v8"/>',
  swap: '<path d="M4 8h12l-3-3M20 16H8l3 3"/>',
  seat: '<path d="M6 4h5a3 3 0 0 1 3 3v8H6z"/><path d="M6 15h10a2 2 0 0 1 2 2v3H6z"/>',
  shine: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>',
  drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  star: '<path d="M12 3l2.6 5.7 6.2.7-4.6 4.2 1.3 6.1L12 16.8 6.5 19.7l1.3-6.1L3.2 9.4l6.2-.7z"/>',
};

const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ICONS.star}</g></svg>`;

/* ---------- hero art (neutral, no fake workshop photos) ---------- */

const heroArt = (cat) => `
<svg class="art" viewBox="0 0 640 440" role="img" aria-label="رسم توضيحي لسيارة في ورشة صيانة">
 <defs>
  <linearGradient id="glow" x1="0" y1="0" x2="1" y2="1">
   <stop offset="0" stop-color="#ff3b4a" stop-opacity=".5"/>
   <stop offset="1" stop-color="#e11d2e" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="fl" x1="0" y1="0" x2="0" y2="1">
   <stop offset="0" stop-color="#e11d2e" stop-opacity=".3"/>
   <stop offset="1" stop-color="#e11d2e" stop-opacity="0"/>
  </linearGradient>
  <pattern id="grid" width="34" height="34" patternUnits="userSpaceOnUse">
   <path d="M34 0H0v34" fill="none" stroke="#ffffff" stroke-opacity=".045" stroke-width="1"/>
  </pattern>
 </defs>
 <rect width="640" height="440" rx="20" fill="#0e0e12"/>
 <rect width="640" height="440" rx="20" fill="url(#grid)"/>
 <circle cx="470" cy="120" r="200" fill="url(#glow)"/>
 <circle cx="320" cy="300" r="196" fill="none" stroke="#e11d2e" stroke-opacity=".18" stroke-width="1.5"/>
 <circle cx="320" cy="300" r="150" fill="none" stroke="#f5b72c" stroke-opacity=".10" stroke-width="1.5"/>
 <ellipse cx="320" cy="336" rx="230" ry="12" fill="url(#fl)"/>
 <!-- body -->
 <path d="M74 300C74 276 88 266 112 262L152 256C176 212 214 192 262 192H386C430 192 462 212 486 256L528 262C552 266 566 276 566 300Z" fill="#14141a" stroke="#f4f4f6" stroke-opacity=".92" stroke-width="3.2" stroke-linejoin="round"/>
 <!-- arches cut -->
 <circle cx="180" cy="300" r="45" fill="#0e0e12" stroke="none"/>
 <circle cx="470" cy="300" r="45" fill="#0e0e12" stroke="none"/>
 <path d="M135 300a45 45 0 0 1 90 0M425 300a45 45 0 0 1 90 0" fill="none" stroke="#f4f4f6" stroke-opacity=".55" stroke-width="2.4"/>
 <!-- glass -->
 <path d="M206 250L256 206H326V250Z" fill="#e11d2e" fill-opacity=".10" stroke="#f4f4f6" stroke-opacity=".7" stroke-width="2.4" stroke-linejoin="round"/>
 <path d="M340 206H388L432 250H340Z" fill="#e11d2e" fill-opacity=".10" stroke="#f4f4f6" stroke-opacity=".7" stroke-width="2.4" stroke-linejoin="round"/>
 <path d="M333 200V252" stroke="#f4f4f6" stroke-opacity=".35" stroke-width="2.2"/>
 <!-- details -->
 <path d="M74 272h12M556 272h10" stroke="#ff3b4a" stroke-width="4" stroke-linecap="round"/>
 <path d="M150 274h330" stroke="#f4f4f6" stroke-opacity=".14" stroke-width="2"/>
 <path d="M296 274h6M392 274h6" stroke="#f4f4f6" stroke-opacity=".45" stroke-width="3" stroke-linecap="round"/>
 <!-- wheels -->
 <g fill="#0b0b0d" stroke="#f4f4f6" stroke-width="3.2">
  <circle cx="180" cy="300" r="34"/><circle cx="470" cy="300" r="34"/>
 </g>
 <g fill="none" stroke="#f4f4f6" stroke-opacity=".5" stroke-width="2">
  <circle cx="180" cy="300" r="15"/><circle cx="470" cy="300" r="15"/>
  <path d="M180 285v30M165 300h30M470 285v30M455 300h30"/>
 </g>
 <!-- speed marks -->
 <g stroke="#e11d2e" stroke-width="3.2" stroke-linecap="round" opacity=".85">
  <path d="M60 372h40M60 388h64M60 404h26"/>
 </g>
 <g stroke="#f5b72c" stroke-width="3" stroke-linecap="round" opacity=".5">
  <path d="M582 372h-30M582 388h-18"/>
 </g>
</svg>`;


/* ---------- page ---------- */

const CSS = `
:root{--bg:#0b0b0d;--bg2:#121216;--card:#17171c;--line:#26262e;--red:#e11d2e;--red2:#ff3b4a;--gold:#f5b72c;--txt:#f4f4f6;--mut:#a3a3ae;--r:18px}
*{box-sizing:border-box;margin:0;padding:0}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{background:var(--bg);color:var(--txt);font-family:"Segoe UI","Noto Sans Arabic","Cairo",Tahoma,system-ui,sans-serif;line-height:1.75;font-size:17px;padding-bottom:88px;overflow-x:hidden}
img,svg{display:block;max-width:100%;height:auto}
a{color:inherit;text-decoration:none}
.wrap{width:min(1120px,100% - 32px);margin-inline:auto}
section{padding:64px 0}
h1,h2,h3{line-height:1.3;font-weight:800}
.eyebrow{display:inline-flex;gap:8px;align-items:center;color:var(--gold);font-weight:700;font-size:14px;letter-spacing:.4px;margin-bottom:12px}
.eyebrow:before{content:"";width:26px;height:3px;background:var(--red);border-radius:3px}
h2{font-size:clamp(24px,5.4vw,36px);margin-bottom:12px}
.lead{color:var(--mut);max-width:620px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:9px;padding:13px 24px;border-radius:999px;font-weight:700;font-size:16px;border:2px solid transparent;transition:.18s;min-height:50px;cursor:pointer}
.btn svg{width:20px;height:20px}
.btn-red{background:linear-gradient(135deg,var(--red),#b3101e);color:#fff;box-shadow:0 10px 28px -10px rgba(225,29,46,.75)}
.btn-red:hover{transform:translateY(-2px)}
.btn-wa{background:#1fa855;color:#fff}
.btn-wa:hover{background:#25c264}
.btn-line{border-color:#3a3a45;color:var(--txt)}
.btn-line:hover{border-color:var(--gold);color:var(--gold)}
/* demo bar */
.demo{background:#101014;border-bottom:1px solid var(--line);font-size:12.5px;color:var(--mut);padding:9px 0;text-align:center;line-height:1.6}
.demo b{color:#d9d9e0;font-weight:700}
.demo a{color:var(--gold);border-bottom:1px solid rgba(245,183,44,.35)}
/* header */
header{position:sticky;top:0;z-index:50;background:rgba(11,11,13,.88);backdrop-filter:blur(14px);border-bottom:1px solid var(--line)}
.nav{display:flex;align-items:center;justify-content:space-between;height:66px;gap:10px}
.brand{display:flex;align-items:center;gap:11px;font-weight:800;min-width:0}
.mono{flex:0 0 auto;width:42px;height:42px;border-radius:50%;border:2px solid var(--red);display:grid;place-items:center;font-size:18px;color:var(--red2);background:rgba(225,29,46,.1)}
.brand span{line-height:1.15;font-size:15.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:62vw}
.brand small{display:block;font-weight:500;color:var(--mut);font-size:11.5px}
nav ul{display:none;list-style:none;gap:24px;font-weight:600;color:var(--mut);font-size:15px}
nav a:hover{color:var(--txt)}
.nav .btn{padding:8px 15px;min-height:40px;font-size:14px}
/* hero */
.hero{padding:34px 0 54px;background:radial-gradient(820px 380px at 88% -12%,rgba(225,29,46,.26),transparent 62%),radial-gradient(520px 280px at 0% 100%,rgba(245,183,44,.09),transparent 62%)}
.hero .wrap{display:grid;gap:30px;align-items:center}
.pill{display:inline-flex;align-items:center;gap:7px;background:rgba(225,29,46,.13);border:1px solid rgba(225,29,46,.48);color:#ff8b95;padding:6px 13px;border-radius:999px;font-weight:700;font-size:13.5px;margin-bottom:16px}
.hero h1{font-size:clamp(30px,7.6vw,58px);margin-bottom:14px;letter-spacing:-.3px}
.hero h1 em{font-style:normal;color:var(--red2)}
.hero p{color:var(--mut);font-size:17px;max-width:540px;margin-bottom:24px}
.cta{display:flex;flex-wrap:wrap;gap:11px}
.cta .btn{flex:1 1 auto}
.facts{display:flex;flex-wrap:wrap;gap:9px 20px;margin-top:26px;color:var(--mut);font-size:14.5px}
.facts span{display:inline-flex;align-items:center;gap:7px}
.facts b{color:var(--txt);font-weight:700}
.facts svg{width:16px;height:16px;color:var(--gold)}
.hero-art{position:relative}
.hero-art .art{width:100%;border-radius:var(--r);border:1px solid var(--line);box-shadow:0 28px 70px -26px rgba(225,29,46,.5)}
.hero-art:before{content:"";position:absolute;inset:-9px;border-radius:26px;border:1px solid rgba(245,183,44,.22);transform:rotate(-1.4deg);pointer-events:none}
/* strip */
.strip{background:var(--red);color:#fff;overflow:hidden;padding:11px 0;font-weight:800;font-size:15px}
.strip div{display:flex;gap:30px;white-space:nowrap;animation:mq 30s linear infinite;width:max-content}
.strip span:after{content:"✦";margin-inline-start:30px;opacity:.55}
@keyframes mq{to{transform:translateX(50%)}}
@media (prefers-reduced-motion:reduce){.strip div{animation:none}}
/* services */
.grid{display:grid;gap:14px;margin-top:32px;grid-template-columns:1fr}
.svc{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:22px 20px;transition:.18s}
.svc:hover{border-color:rgba(225,29,46,.5);transform:translateY(-2px)}
.svc .ico{width:44px;height:44px;border-radius:12px;background:rgba(225,29,46,.12);border:1px solid rgba(225,29,46,.35);display:grid;place-items:center;margin-bottom:14px;color:var(--red2)}
.svc .ico svg{width:23px;height:23px}
.svc h3{font-size:17px;margin-bottom:6px}
.svc p{color:var(--mut);font-size:14.5px;line-height:1.65}
/* about */
.about{background:var(--bg2);border-block:1px solid var(--line)}
.about .wrap{display:grid;gap:26px;align-items:center}
.about ul{list-style:none;margin-top:20px;display:grid;gap:11px}
.about li{display:flex;gap:10px;color:#dcdce2;font-size:15.5px}
.about li:before{content:"✓";color:var(--red2);font-weight:800;flex:0 0 auto}
.note{margin-top:18px;color:#8b8b96;font-size:13.5px;border-inline-start:2px solid var(--gold);padding-inline-start:12px}
/* contact */
.cbox{display:grid;gap:14px;margin-top:30px}
.card{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:22px 20px}
.card h3{font-size:16px;margin-bottom:14px;color:var(--gold)}
.card p{color:#d3d3db;font-size:15.5px}
.num{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;padding:12px 0;border-bottom:1px dashed #2c2c36}
.num:last-child{border-bottom:0;padding-bottom:0}
.num b{font-size:19px;letter-spacing:.5px;direction:ltr;unicode-bidi:isolate}
.acts{display:flex;gap:8px}
.acts .btn{padding:8px 14px;min-height:40px;font-size:14px}
.card .btn{width:100%;margin-top:12px}
.card .btn+.btn{margin-top:9px}
.info dl{display:grid;grid-template-columns:auto 1fr;gap:10px 14px;font-size:15px}
.info dt{color:#8b8b96;white-space:nowrap}
.info dd{color:#e6e6ec;font-weight:600;margin:0}
@media(max-width:759px){.hcta{display:none}}
/* footer */
footer{background:#08080a;border-top:1px solid var(--line);padding:26px 0 30px;color:#8b8b96;font-size:13.5px;text-align:center;line-height:1.9}
footer b{color:#d9d9e0}
/* sticky bar */
.bar{position:fixed;inset-inline:0;bottom:0;z-index:60;display:flex;gap:10px;padding:10px 14px calc(10px + env(safe-area-inset-bottom));background:rgba(11,11,13,.94);backdrop-filter:blur(12px);border-top:1px solid var(--line)}
.bar .btn{flex:1;min-height:48px;font-size:15.5px}
/* desktop */
@media(min-width:760px){
 section{padding:80px 0}
 .grid{grid-template-columns:repeat(2,1fr)}
 .cbox{grid-template-columns:repeat(2,1fr)}
 .hero{padding:56px 0 72px}
 .hero .wrap{grid-template-columns:1.05fr .95fr;gap:44px}
 .hero p{font-size:18px}
 .cta .btn{flex:0 0 auto}
}
@media(min-width:1000px){
 nav ul{display:flex}
 .grid{grid-template-columns:repeat(3,1fr)}
 .about .wrap{grid-template-columns:1.15fr .85fr}
 .brand span{max-width:none}
 .bar{display:none}
 body{padding-bottom:0}
}
`;

function page(lead, cat, slug, allSlugs) {
  // WhatsApp only when we have a whatsapp number, or a phone that is actually a
  // mobile: a landline 02xxxxxxx is not on WhatsApp and the button would dead-end
  let wa = intl(lead.whatsapp);
  if (!wa) {
    const p = intl(lead.phone);
    if (/^20(10|11|12|15)\d{8}$/.test(p)) wa = p;
  }
  const tel = intl(lead.phone || lead.whatsapp);
  const telPretty = prettyPhone(lead.phone || lead.whatsapp);
  const waText = encodeURIComponent(lead._waMsg);
  const hasRating = lead.rating != null && String(lead.rating).trim() !== '' && Number(lead.rating) > 0;
  const reviews = lead.reviews != null && String(lead.reviews).trim() !== '' ? Number(lead.reviews) : null;
  const title = `${lead.name}${lead.area ? ' | ' + lead.area : ''} | ${cat.label}`;
  const desc = `${lead.name}${lead.area ? ' - ' + lead.area : ''}. ${cat.sub}`;

  // ratings are null on nearly every lead: an empty star row is worse than none,
  // so the rating is never rendered
  const ratingFact = '';

  const addressLine = lead.address ? `<p>${esc(lead.address)}</p>` : `<p>${esc(lead.area || '')}</p>`;
  const mapBtn = lead.map_url
    ? `<a class="btn btn-red" href="${esc(lead.map_url)}" target="_blank" rel="noopener">افتح الموقع على الخريطة</a>`
    : '';
  const callBtn = tel ? `<a class="btn btn-line" href="tel:+${tel}">اتصل الآن</a>` : '';
  const BASE = (process.env.BASE_URL || '').replace(/\/$/, '');
  const waIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12.04 2C6.6 2 2.2 6.4 2.2 11.84c0 1.94.55 3.75 1.5 5.28L2 22l5.02-1.64a9.8 9.8 0 0 0 5.02 1.38c5.44 0 9.84-4.4 9.84-9.84S17.48 2 12.04 2zm5.7 13.9c-.24.68-1.4 1.3-1.94 1.34-.54.05-1.03.24-3.5-.72-2.98-1.18-4.86-4.26-5-4.46-.15-.2-1.18-1.58-1.18-3.02 0-1.43.75-2.13 1.02-2.42.27-.3.58-.37.78-.37.2 0 .4 0 .58.01.19.01.44-.07.68.52.25.6.85 2.06.92 2.2.07.15.12.32.02.52-.1.2-.2.32-.39.52-.19.2-.4.45-.57.6-.19.19-.38.39-.16.77.22.38.98 1.62 2.1 2.62 1.45 1.29 2.66 1.69 3.04 1.88.38.19.6.16.82-.1.22-.25.94-1.1 1.19-1.48.25-.38.5-.31.84-.19.34.13 2.16 1.02 2.53 1.2.37.19.62.28.71.44.09.16.09.94-.15 1.62z"/></svg>';

  const ld = {
    '@context': 'https://schema.org',
    '@type': 'AutoRepair',
    name: lead.name,
    ...(tel ? { telephone: '+' + tel } : {}),
    ...(lead.area || lead.address ? { address: { '@type': 'PostalAddress', ...(lead.address ? { streetAddress: lead.address } : {}), ...(lead.area ? { addressLocality: lead.area } : {}), addressRegion: 'القاهرة', addressCountry: 'EG' } } : {}),
  };

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex,nofollow,noarchive">
<meta name="googlebot" content="noindex,nofollow">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="theme-color" content="#0b0b0d">
<meta property="og:title" content="${esc(lead.name)}">
<meta property="og:description" content="${esc(cat.sub)}">
<meta property="og:locale" content="ar_EG">
<meta property="og:type" content="website">
${BASE ? `<meta property="og:image" content="${BASE}/assets/og/${slug}.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:url" content="${BASE}/sites/${slug}/">` : ''}
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230b0b0d'/%3E%3Cpath d='M6 20h20l-3-7H9z' fill='%23e11d2e'/%3E%3Ccircle cx='11' cy='22' r='2' fill='%23f4f4f6'/%3E%3Ccircle cx='21' cy='22' r='2' fill='%23f4f4f6'/%3E%3C/svg%3E">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<style>${CSS}</style>
</head>
<body>
<div class="demo">نموذج تجريبي · تصميم <a href="https://wa.me/${AUTHOR.wa}" target="_blank" rel="noopener">${AUTHOR.name}</a> · مش الصفحة الرسمية للمكان</div>
<header>
 <div class="wrap nav">
  <a class="brand" href="#top"><span class="mono">${esc((lead.name || '؟').trim().charAt(0))}</span><span>${esc(lead.name)}<small>${esc(cat.label)}${lead.area ? ' · ' + esc(lead.area) : ''}</small></span></a>
  <nav><ul><li><a href="#services">الخدمات</a></li><li><a href="#about">عن المكان</a></li><li><a href="#contact">تواصل</a></li></ul></nav>
  ${tel ? `<a class="btn btn-red hcta" href="tel:+${tel}">اتصل الآن</a>` : ''}
 </div>
</header>
<main id="top">
<section class="hero">
 <div class="wrap">
  <div>
   <span class="pill">${lead.area ? esc(lead.area) + ' · ' : ''}${esc(cat.label)}</span>
   <h1>${esc(cat.head[0])} <em>${esc(cat.head[1])}</em></h1>
   <p>${esc(lead.name)}${lead.area ? ' في ' + esc(lead.area) : ''}. ${esc(cat.sub)}</p>
   <div class="cta">
    ${wa ? `<a class="btn btn-wa" href="https://wa.me/${wa}?text=${waText}" target="_blank" rel="noopener">${waIcon}كلمنا على واتساب</a>` : ''}
    ${tel ? `<a class="btn btn-line" href="tel:+${tel}"><bdi dir="ltr">${esc(telPretty)}</bdi></a>` : ''}
    ${!wa && !tel && lead.map_url ? `<a class="btn btn-red" href="${esc(lead.map_url)}" target="_blank" rel="noopener">شوف المكان على الخريطة</a>` : ''}
   </div>
   <div class="facts">
    ${lead.area ? `<span><b>${esc(lead.area)}</b></span>` : ''}
    <span>${esc(cat.label)}</span>
    ${ratingFact}
   </div>
  </div>
  <div class="hero-art">${heroArt(cat)}</div>
 </div>
</section>

<div class="strip" aria-hidden="true"><div>${cat.services.concat(cat.services).map((s) => `<span>${esc(s.t)}</span>`).join('')}</div></div>

<section id="services">
 <div class="wrap">
  <span class="eyebrow">الخدمات</span>
  <h2>إيه اللي بنعمله</h2>
  <p class="lead">${esc(cat.sub)}</p>
  <div class="grid">
   ${cat.services.map((s) => `<article class="svc"><div class="ico">${icon(s.i)}</div><h3>${esc(s.t)}</h3><p>${esc(s.d)}</p></article>`).join('\n   ')}
  </div>
 </div>
</section>

<section class="about" id="about">
 <div class="wrap">
  <div>
   <span class="eyebrow">عن المكان</span>
   <h2>${esc(lead.name)}</h2>
   <p class="lead">${esc(cat.about)}</p>
   <ul>
    ${cat.services.slice(0, 4).map((s) => `<li>${esc(s.t)}</li>`).join('\n    ')}
    ${lead.area ? `<li>بنستقبل العملاء من ${esc(lead.area)} والمناطق القريبة</li>` : ''}
   </ul>
   <p class="note">الأسعار والمواعيد بتتأكد بالتواصل المباشر. الصفحة دي نموذج تجريبي من ${AUTHOR.name}.</p>
  </div>
  <div class="card info">
   <h3>تفاصيل المكان</h3>
   <dl>
    <dt>النوع</dt><dd>${esc(cat.label)}</dd>
    ${lead.area ? `<dt>المنطقة</dt><dd>${esc(lead.area)}</dd>` : ''}
    ${lead.address ? `<dt>العنوان</dt><dd>${esc(lead.address)}</dd>` : ''}
    ${telPretty ? `<dt>التواصل</dt><dd dir="ltr" style="text-align:right">${esc(telPretty)}</dd>` : ''}
   </dl>
  </div>
 </div>
</section>

<section id="contact">
 <div class="wrap">
  <span class="eyebrow">تواصل</span>
  <h2>كلمنا قبل ما تيجي</h2>
  <p class="lead">ابعت نوع العربية والمشكلة على واتساب، أو اتصل مباشرة.</p>
  <div class="cbox">
   <div class="card">
    <h3>التواصل</h3>
    ${telPretty ? `<div class="num"><b>${esc(telPretty)}</b><div class="acts">${tel ? `<a class="btn btn-line" href="tel:+${tel}">اتصال</a>` : ''}${wa ? `<a class="btn btn-wa" href="https://wa.me/${wa}?text=${waText}" target="_blank" rel="noopener">واتساب</a>` : ''}</div></div>` : '<p>رقم التواصل غير متاح حالياً.</p>'}
   </div>
   <div class="card">
    <h3>المكان</h3>
    ${addressLine}
    ${lead.area && !lead.address ? `<p style="margin-top:10px;color:#8b8b96;font-size:14px">${esc(lead.area)}</p>` : ''}
    ${mapBtn}
   </div>
  </div>
 </div>
</section>
</main>

<footer>
 <div class="wrap">
  <div><b>${esc(lead.name)}</b>${lead.area ? ' · ' + esc(lead.area) : ''} · ${esc(cat.label)}</div>
  <div>صفحة نموذجية من تصميم ${AUTHOR.name} · <a href="https://wa.me/${AUTHOR.wa}" target="_blank" rel="noopener">${AUTHOR.phone}</a></div>
 </div>
</footer>

<div class="bar">
 ${wa ? `<a class="btn btn-wa" href="https://wa.me/${wa}?text=${waText}" target="_blank" rel="noopener">واتساب</a>` : ''}
 ${tel ? `<a class="btn btn-red" href="tel:+${tel}">اتصل الآن</a>` : ''}
</div>
</body>
</html>
`;
}

/* ---------- index ---------- */

const GROUP_META = {
  1: { label: 'مفيش موقع', cls: 'g1' },
  2: { label: 'سوشيال بس', cls: 'g2' },
  3: { label: 'مش معروف', cls: 'g3' },
  4: { label: 'عنده موقع', cls: 'g4' },
};

function indexPage(rows) {
  const counts = {};
  rows.forEach((r) => { counts[r.group] = (counts[r.group] || 0) + 1; });
  const legend = [1, 2, 3, 4]
    .filter((g) => counts[g])
    .map((g) => `<span class="lg ${GROUP_META[g].cls}">${GROUP_META[g].label} <b>${counts[g]}</b></span>`)
    .join('');

  const tr = rows.map((r, i) => `<tr>
   <td class="ix">${i + 1}</td>
   <td class="n"><a href="sites/${r.slug}/" target="_blank" rel="noopener">${esc(r.lead.name)}</a><span class="ph2" dir="ltr">${esc(r.phone || '')}</span></td>
   <td class="cat">${esc(r.cat.label)}</td>
   <td class="ar">${esc(r.lead.area || '')}</td>
   <td dir="ltr" class="ph">${esc(r.phone || '')}</td>
   <td><span class="chip ${GROUP_META[r.group].cls}">${GROUP_META[r.group].label}</span></td>
   <td><a class="go" href="sites/${r.slug}/" target="_blank" rel="noopener">افتح</a></td>
  </tr>`).join('\n');

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive">
<title>نسخ تجريبية - ${rows.length} مكان</title>
<style>
:root{--bg:#0b0b0d;--card:#17171c;--line:#26262e;--red:#e11d2e;--gold:#f5b72c;--txt:#f4f4f6;--mut:#a3a3ae;--green:#1fa855}
*{box-sizing:border-box}
a{color:inherit;text-decoration:none}
body{margin:0;background:var(--bg);color:var(--txt);font-family:"Segoe UI","Noto Sans Arabic",Tahoma,sans-serif;line-height:1.6}
.wrap{width:min(1100px,100% - 24px);margin:0 auto;padding:24px 0 60px}
h1{font-size:23px;margin:0 0 6px}
p.sub{color:var(--mut);margin:0 0 14px;font-size:14px;max-width:760px}
.lgs{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}
.lg{font-size:12.5px;padding:5px 10px;border-radius:999px;border:1px solid var(--line);color:var(--mut)}
.lg b{color:var(--txt)}
input{width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--txt);font-size:15px;font-family:inherit;margin-bottom:14px}
table{width:100%;border-collapse:collapse;font-size:14px}
th,td{text-align:right;padding:10px 7px;border-bottom:1px solid var(--line);vertical-align:middle}
th{color:var(--gold);font-size:12.5px;font-weight:700;position:sticky;top:0;background:var(--bg);z-index:2}
td.ix{color:#6c6c78;font-variant-numeric:tabular-nums;width:34px}
td.n{font-weight:700}
td.n a{color:#f4f4f6}
td.n a:hover{color:var(--gold)}
td.cat,td.ar{color:#b9b9c4;font-size:13px}
td.ph{color:var(--mut);font-variant-numeric:tabular-nums;white-space:nowrap;font-size:13px}
td.n{overflow-wrap:anywhere}
.ph2{display:none}
.chip{display:inline-block;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:700;white-space:nowrap}
.g1{background:rgba(225,29,46,.16);color:#ff8b95;border-color:rgba(225,29,46,.5)}
.g2{background:rgba(245,183,44,.14);color:#f5b72c;border-color:rgba(245,183,44,.45)}
.g3{background:rgba(255,255,255,.06);color:#a3a3ae;border-color:var(--line)}
.g4{background:rgba(31,168,85,.13);color:#4fd07f;border-color:rgba(31,168,85,.4)}
a.go{display:inline-block;background:linear-gradient(135deg,var(--red),#b3101e);color:#fff;padding:6px 13px;border-radius:999px;font-size:12.5px;font-weight:700;white-space:nowrap}
@media(max-width:760px){
 table{table-layout:fixed;width:100%}
 th:nth-child(1),td:nth-child(1),th:nth-child(3),td:nth-child(3),th:nth-child(4),td:nth-child(4),th:nth-child(5),td:nth-child(5){display:none}
 th,td{padding:10px 4px;font-size:13px}
 th:nth-child(2){width:auto}th:nth-child(6){width:84px}th:nth-child(7){width:64px}
 .ph2{display:block;font-size:12px;color:var(--mut);font-weight:400;margin-top:2px}
 .chip{font-size:10.5px;padding:2px 7px}
 a.go{padding:6px 10px;font-size:12px}
}
</style>
</head>
<body>
<div class="wrap">
 <h1>النسخ التجريبية — ${rows.length} مكان</h1>
 <p class="sub">مرتبة بالأولوية: الأول اللي مفيش له موقع خالص، وبعده اللي عنده صفحة سوشيال بس، وبعده اللي مش معروف، وأخيرا اللي عنده موقع. جوه كل مجموعة الترتيب زي ملف البيانات. كل رابط بيفتح نسخة بالمكان والمنطقة ورقمه. كل الصفحات <b>noindex</b> ومش هتظهر في جوجل.</p>
 <div class="lgs">${legend}</div>
 <input id="q" placeholder="ابحث بالاسم أو المنطقة أو النوع..." oninput="f()">
 <table id="t"><thead><tr><th>#</th><th>الاسم</th><th>النوع</th><th>المنطقة</th><th>التليفون</th><th>الحالة</th><th></th></tr></thead>
 <tbody>
${tr}
 </tbody></table>
</div>
<script>
function f(){var q=document.getElementById('q').value.trim();var rows=document.querySelectorAll('#t tbody tr');for(var i=0;i<rows.length;i++){rows[i].style.display=rows[i].innerText.indexOf(q)>-1?'':'none';}}
</script>
</body>
</html>`;
}

/* ---------- main ---------- */

function groupOf(lead) {
  const hay = [lead.notes, lead.website_url, lead.source_url, lead.address, lead.name]
    .filter(Boolean).join(' ').toLowerCase();
  const hasSocial = /facebook|fb\.com|instagram|insta/.test(hay);
  if (lead.has_website === true) return 4;          // already has a site: pitch last
  if (lead.has_website === false) return hasSocial ? 2 : 1; // 2 = social page only
  return 3;                                          // unknown
}

function main() {
  const inFile = process.argv[2] || 'leads.json';
  const outDir = process.argv[3] || 'out';
  const leads = JSON.parse(fs.readFileSync(inFile, 'utf8'));
  if (!Array.isArray(leads)) throw new Error('leads file must be a JSON array');

  const taken = new Set();
  const rows = [];
  const slugMap = {};
  for (let i = 0; i < leads.length; i++) {
    const lead = leads[i];
    if (!lead || !lead.name) { console.warn(`skip lead ${i}: no name`); continue; }
    const cat = pickCategory(lead);
    lead._waMsg = cat.wa;

    let slug = slugify(lead, i);
    if (taken.has(slug)) slug = slugify({ name: lead.name + ' ' + (lead.area || '') }, i);
    let n = 1;
    const base = slug;
    while (taken.has(slug)) { n += 1; slug = `${base}-${n}`; }
    taken.add(slug);
    if (lead.id) slugMap[lead.id] = slug;

    const dir = path.join(outDir, 'sites', slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), page(lead, cat, slug));
    rows.push({ slug, lead, cat, phone: lead.phone || lead.whatsapp || '', group: groupOf(lead), idx: i });
  }

  // priority order: group first, then the order they came in the file
  rows.sort((a, b) => (a.group - b.group) || (a.idx - b.idx));

  fs.writeFileSync(path.join(outDir, 'index.html'), indexPage(rows));
  fs.writeFileSync(path.join(outDir, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  fs.writeFileSync(path.join(outDir, 'leads.used.json'), JSON.stringify(leads, null, 2));
  fs.writeFileSync(path.join(outDir, 'slugs.json'), JSON.stringify(slugMap, null, 1));
  const byGroup = rows.reduce((m, r) => (m[r.group] = (m[r.group] || 0) + 1, m), {});
  console.log(`built ${rows.length} pages -> ${outDir}`);
  console.log('groups', JSON.stringify(byGroup));
  console.log(rows.slice(0, 6).map((r) => `  ${r.group} /sites/${r.slug}/  ${r.lead.name}`).join('\n'));
}

main();
