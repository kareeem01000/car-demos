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
  if (d.startsWith('20')) {
    const local = '0' + d.slice(2);              // 01001509268 (mobile) / 0233022775 (landline)
    if (local.length === 11) return local.replace(/^(\d{4})(\d{3})(\d{4})$/, '$1 $2 $3');
    if (local.length === 10) return local.replace(/^(\d{2})(\d{4})(\d{4})$/, '$1 $2 $3');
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

/* ---------- styles ---------- */

const WA_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12.04 2C6.6 2 2.2 6.4 2.2 11.84c0 1.94.55 3.75 1.5 5.28L2 22l5.02-1.64a9.8 9.8 0 0 0 5.02 1.38c5.44 0 9.84-4.4 9.84-9.84S17.48 2 12.04 2zm5.7 13.9c-.24.68-1.4 1.3-1.94 1.34-.54.05-1.03.24-3.5-.72-2.98-1.18-4.86-4.26-5-4.46-.15-.2-1.18-1.58-1.18-3.02 0-1.43.75-2.13 1.02-2.42.27-.3.58-.37.78-.37.2 0 .4 0 .58.01.19.01.44-.07.68.52.25.6.85 2.06.92 2.2.07.15.12.32.02.52-.1.2-.2.32-.39.52-.19.2-.4.45-.57.6-.19.19-.38.39-.16.77.22.38.98 1.62 2.1 2.62 1.45 1.29 2.66 1.69 3.04 1.88.38.19.6.16.82-.1.22-.25.94-1.1 1.19-1.48.25-.38.5-.31.84-.19.34.13 2.16 1.02 2.53 1.2.37.19.62.28.71.44.09.16.09.94-.15 1.62z"/></svg>';
const PHONE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M6.6 3.5h3l1.4 3.6-2 1.3a11.5 11.5 0 0 0 5.6 5.6l1.3-2 3.6 1.4v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z"/></svg>';
const PIN_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11z"/><circle cx="12" cy="10" r="2.6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';

const CSS = `
@font-face{font-family:'Almarai';font-style:normal;font-weight:400;font-display:swap;src:url("../../assets/fonts/almarai-400-ar.woff2") format("woff2")}
@font-face{font-family:'Almarai';font-style:normal;font-weight:700;font-display:swap;src:url("../../assets/fonts/almarai-700-ar.woff2") format("woff2")}
@font-face{font-family:'Almarai Latin';font-style:normal;font-weight:400;font-display:swap;src:url("../../assets/fonts/almarai-400-latin.woff2") format("woff2")}
@font-face{font-family:'Almarai Latin';font-style:normal;font-weight:700;font-display:swap;src:url("../../assets/fonts/almarai-700-latin.woff2") format("woff2")}
:root{
 --paper:#FAF8F5;--card:#FFFFFF;--ink:#14161A;--ink2:#33373E;--muted:#5C6169;--faint:#7A7F87;
 --line:#E5E1D9;--line2:#D5D0C6;--accent:#0F7A52;--accent-d:#0B6242;--r:14px;
 --w:min(1080px,100% - 40px);
}
*{box-sizing:border-box;margin:0;padding:0}
html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}
body{background:var(--paper);color:var(--ink);font-family:'Almarai','Almarai Latin',system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;font-size:16.5px;line-height:1.85;font-weight:400;-webkit-font-smoothing:antialiased;padding-bottom:78px;overflow-x:hidden}
@media(min-width:900px){body{padding-bottom:0}}
img,svg{display:block;max-width:100%}
a{color:inherit;text-decoration:none}
h1,h2,h3{font-weight:700;line-height:1.25;text-wrap:balance;overflow-wrap:break-word}
.wrap{width:var(--w);margin-inline:auto}
section{scroll-margin-top:74px}
.label{display:flex;align-items:center;gap:10px;font-size:12.5px;font-weight:700;color:var(--muted);margin-bottom:14px}
.label:before{content:"";width:22px;height:1px;background:var(--line2);flex:0 0 auto}
h2{font-size:clamp(23px,5.2vw,33px);margin-bottom:10px}
.lede{font-size:clamp(16px,3.9vw,18.5px);line-height:1.85;color:var(--ink2);max-width:38ch;text-wrap:pretty}
/* buttons */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:9px;font-family:inherit;font-size:15.5px;font-weight:700;line-height:1.2;padding:0 20px;min-height:52px;border-radius:12px;border:1px solid transparent;cursor:pointer;text-align:center;transition:background-color .15s ease,border-color .15s ease,color .15s ease}
.btn svg{width:19px;height:19px;flex:0 0 auto}
.btn bdi{font-variant-numeric:tabular-nums}
.btn-primary{background:var(--accent);color:#fff}
.btn-primary:hover{background:var(--accent-d)}
.btn-ghost{background:transparent;color:var(--ink);border-color:var(--line2)}
.btn-ghost:hover{border-color:var(--ink)}
.btn-lg{min-height:56px;font-size:16.5px;padding:0 26px}
:focus-visible{outline:2px solid var(--accent);outline-offset:3px;border-radius:12px}
/* demo strip */
.demo{background:#F1EEE7;border-bottom:1px solid var(--line);color:var(--muted);font-size:12px;line-height:1.7;padding:8px 14px;text-align:center}
.demo b{color:var(--ink2);font-weight:700}
.demo a{color:var(--ink2);font-weight:700;border-bottom:1px solid var(--line2)}
/* header */
header{position:sticky;top:0;z-index:40;background:rgba(250,248,245,.95);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.hrow{display:flex;align-items:center;gap:12px;min-height:64px}
.brand{display:flex;flex-direction:column;min-width:0;margin-inline-end:auto}
.bname{font-weight:700;font-size:15px;line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.bmeta{font-size:11.5px;color:var(--muted);line-height:1.45;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
header nav{display:none}
header .btn{min-height:42px;padding:0 14px;font-size:14px;border-radius:11px}
header .btn svg{width:17px;height:17px}
@media(min-width:900px){
 header nav{display:flex;gap:26px;font-size:15px;color:var(--ink2);margin-inline-end:8px}
 header nav a:hover{color:var(--accent)}
 .bname{font-size:16.5px}
 .bmeta{font-size:12.5px}
}
/* hero */
.hero{padding:32px 0 40px;border-bottom:1px solid var(--line)}
.hero-grid{display:grid;gap:34px}
h1{font-size:clamp(32px,8.8vw,54px);line-height:1.15;margin-bottom:12px;text-wrap:pretty}
.harea{font-size:clamp(14.5px,3.6vw,17px);color:var(--muted);font-weight:700;margin-bottom:18px;text-wrap:pretty}
.cta{display:flex;flex-wrap:wrap;gap:10px;margin-top:26px}
.cta .btn{flex:1 1 100%}
.fine{font-size:13px;color:var(--muted);margin-top:16px;line-height:1.7}
.idcard{margin-top:28px;border-top:1px solid var(--line);padding-top:20px}
.idcard dl{display:grid;grid-template-columns:auto 1fr;gap:12px 16px;font-size:14.5px;line-height:1.7}
.idcard dt{color:var(--muted)}
.idcard dd{color:var(--ink);font-weight:700;margin:0}
.idcard .maplink{display:inline-flex;align-items:center;gap:7px;margin-top:18px;font-size:14px;font-weight:700;color:var(--accent);border-bottom:1px solid rgba(15,122,82,.35);padding-bottom:3px}
.idcard .maplink svg{width:16px;height:16px}
@media(min-width:560px){.cta .btn{flex:0 1 auto}}
@media(min-width:900px){
 .hero{padding:82px 0 76px}
 .hero-grid{grid-template-columns:1.32fr .68fr;gap:64px;align-items:start}
 h1{font-size:clamp(42px,4.4vw,56px);line-height:1.14;margin-bottom:14px;max-width:19ch}
 .idcard{margin-top:0;border:1px solid var(--line);border-top:1px solid var(--line);border-radius:var(--r);background:var(--card);padding:26px 24px}
 .idcard .maplink{margin-top:22px}
}
/* services */
.svc{padding:34px 0 40px}
.svc .sub{color:var(--muted);max-width:48ch;font-size:15.5px}
.svc-grid{list-style:none;display:grid;grid-template-columns:1fr;margin-top:20px}
.svc-grid li{display:grid;grid-template-columns:auto 1fr;gap:15px;padding:20px 0;border-top:1px solid var(--line);align-items:start}
.svc-grid .ico{width:40px;height:40px;border:1px solid var(--line);border-radius:11px;display:grid;place-items:center;color:var(--ink2);background:var(--card)}
.svc-grid .ico svg{width:21px;height:21px}
.svc-grid h3{font-size:16.5px;margin-bottom:3px}
.svc-grid p{font-size:14.5px;color:var(--muted);line-height:1.75}
@media(min-width:760px){.svc-grid{grid-template-columns:repeat(2,1fr);column-gap:44px}}
@media(min-width:1000px){.svc-grid{grid-template-columns:repeat(3,1fr);column-gap:52px}}
@media(min-width:900px){.svc{padding:78px 0 86px}.svc-grid li{padding:24px 0}}
/* place */
.place{background:var(--card);border-block:1px solid var(--line);padding:34px 0 42px}
.place-grid{display:grid;gap:30px}
.honest{list-style:none;display:grid;gap:9px;margin-top:22px;font-size:15px;color:var(--ink2);line-height:1.8}
.honest li{display:flex;gap:10px}
.honest li:before{content:"";flex:0 0 auto;width:6px;height:6px;border-radius:50%;background:var(--line2);margin-top:11px}
.addr{border-top:1px solid var(--line);padding-top:22px}
.addr h3{font-size:12.5px;color:var(--muted);font-weight:700;margin-bottom:8px}
.addr p{font-size:15.5px;color:var(--ink);margin-bottom:18px;line-height:1.8}
.addr .btn{min-height:46px;font-size:14.5px}
@media(min-width:900px){
 .place{padding:78px 0}
 .place-grid{grid-template-columns:1.28fr .72fr;gap:64px}
 .addr{border-top:0;padding-top:0;border-inline-start:1px solid var(--line);padding-inline-start:34px}
}
/* contact */
.contact{padding:36px 0 46px}
.contact p{color:var(--muted);max-width:44ch;margin-bottom:26px;font-size:15.5px}
@media(min-width:900px){.contact{padding:84px 0 92px}}
/* footer */
footer{border-top:1px solid var(--line);padding:26px 0 34px;font-size:13.5px;color:var(--muted);line-height:1.9}
footer .fname{color:var(--ink);font-weight:700;font-size:14.5px}
footer a{color:var(--accent);font-weight:700}
footer .fnote{color:var(--faint);font-size:12.5px;margin-top:6px;max-width:60ch;line-height:1.8}
/* sticky bar */
.bar{position:fixed;inset-inline:0;bottom:0;z-index:50;display:flex;gap:8px;padding:10px 14px calc(10px + env(safe-area-inset-bottom));background:rgba(250,248,245,.97);backdrop-filter:blur(12px);border-top:1px solid var(--line)}
.bar .btn{flex:1;min-height:50px;font-size:15.5px}
.bar .btn-ghost{flex:0 0 auto;padding:0 18px}
@media(min-width:900px){.bar{display:none}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}.btn{transition:none}}
`;

/* ---------- page ---------- */

function page(lead, cat, slug) {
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
  const title = `${lead.name}${lead.area ? ' | ' + lead.area : ''} | ${cat.label}`;
  const desc = `${lead.name}${lead.area ? ' - ' + lead.area : ''}. ${cat.sub}`;
  const BASE = (process.env.BASE_URL || '').replace(/\/$/, '');
  const waHref = wa ? `https://wa.me/${wa}?text=${waText}` : '';
  const areaLine = `${lead.area ? esc(lead.area) + ' · ' : ''}${esc(cat.label)}`;

  const ld = {
    '@context': 'https://schema.org',
    '@type': 'AutoRepair',
    name: lead.name,
    ...(tel ? { telephone: '+' + tel } : {}),
    ...(lead.area || lead.address ? { address: { '@type': 'PostalAddress', ...(lead.address ? { streetAddress: lead.address } : {}), ...(lead.area ? { addressLocality: lead.area } : {}), addressRegion: 'القاهرة', addressCountry: 'EG' } } : {}),
  };

  const favicon = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%2314161A'/%3E%3Ccircle cx='16' cy='16' r='5' fill='%230F7A52'/%3E%3C/svg%3E";

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex,nofollow,noarchive">
<meta name="googlebot" content="noindex,nofollow">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="theme-color" content="#FAF8F5">
<meta property="og:title" content="${esc(lead.name)}">
<meta property="og:description" content="${esc(cat.sub)}">
<meta property="og:locale" content="ar_EG">
<meta property="og:type" content="website">
${BASE ? `<meta property="og:image" content="${BASE}/assets/og/${slug}.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:url" content="${BASE}/sites/${slug}/">` : ''}
<link rel="icon" href="${favicon}">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<style>${CSS}</style>
</head>
<body>
<div class="demo">نموذج تجريبي · تصميم <a href="https://wa.me/${AUTHOR.wa}" target="_blank" rel="noopener">${AUTHOR.name}</a> · مش الصفحة الرسمية للمكان</div>

<header>
 <div class="wrap hrow">
  <a class="brand" href="#top"><span class="bname">${esc(lead.name)}</span><span class="bmeta">${areaLine}</span></a>
  <nav aria-label="أقسام الصفحة"><a href="#services">الخدمات</a><a href="#place">المكان</a><a href="#contact">التواصل</a></nav>
  ${wa ? `<a class="btn btn-primary" href="${waHref}" target="_blank" rel="noopener">${WA_ICON}واتساب</a>`
      : (tel ? `<a class="btn btn-primary" href="tel:+${tel}">${PHONE_ICON}اتصال</a>` : '')}
 </div>
</header>

<main id="top">
<section class="hero">
 <div class="wrap hero-grid">
  <div>
   <h1>${esc(lead.name)}</h1>
   <p class="harea">${areaLine}</p>
   <p class="lede">${esc(cat.sub)}</p>
   <div class="cta">
    ${wa ? `<a class="btn btn-primary" href="${waHref}" target="_blank" rel="noopener">${WA_ICON}كلمنا على واتساب</a>` : ''}
    ${tel ? `<a class="btn ${wa ? 'btn-ghost' : 'btn-primary'}" href="tel:+${tel}">${PHONE_ICON}اتصل <bdi dir="ltr">${esc(telPretty)}</bdi></a>` : ''}
    ${!wa && !tel && lead.map_url ? `<a class="btn btn-primary" href="${esc(lead.map_url)}" target="_blank" rel="noopener">شوف المكان على الخريطة</a>` : ''}
   </div>
   <p class="fine">الأسعار والمواعيد بتتأكد بالتواصل المباشر.</p>
  </div>
  <aside class="idcard" aria-label="بيانات المكان">
   <dl>
    <dt>النوع</dt><dd>${esc(cat.label)}</dd>
    ${lead.area ? `<dt>المنطقة</dt><dd>${esc(lead.area)}</dd>` : ''}
    ${lead.address ? `<dt>العنوان</dt><dd>${esc(lead.address)}</dd>` : ''}
    ${telPretty ? `<dt>التواصل</dt><dd><bdi dir="ltr">${esc(telPretty)}</bdi></dd>` : ''}
   </dl>
   ${lead.map_url ? `<a class="maplink" href="${esc(lead.map_url)}" target="_blank" rel="noopener">${PIN_ICON}افتح على الخريطة</a>` : ''}
  </aside>
 </div>
</section>

<section class="svc" id="services">
 <div class="wrap">
  <span class="label">الخدمات</span>
  <h2>إيه اللي بنعمله</h2>
  <ul class="svc-grid">
   ${cat.services.map((s) => `<li><span class="ico">${icon(s.i)}</span><div><h3>${esc(s.t)}</h3><p>${esc(s.d)}</p></div></li>`).join('\n   ')}
  </ul>
 </div>
</section>

<section class="place" id="place">
 <div class="wrap place-grid">
  <div>
   <span class="label">المكان</span>
   <h2>عن ${esc(lead.name)}</h2>
   <p class="lede">${esc(cat.about)}</p>
   <ul class="honest">
    ${lead.area ? `<li>بنستقبل العملاء من ${esc(lead.area)} والمناطق القريبة</li>` : ''}
    <li>الصفحة دي نموذج عرض، مش الصفحة الرسمية للمكان</li>
   </ul>
  </div>
  <div class="addr">
   <h3>العنوان</h3>
   <p>${esc(lead.address || lead.area || '')}</p>
   ${lead.map_url ? `<a class="btn btn-ghost" href="${esc(lead.map_url)}" target="_blank" rel="noopener">${PIN_ICON}افتح على الخريطة</a>` : ''}
  </div>
 </div>
</section>

<section class="contact" id="contact">
 <div class="wrap">
  <span class="label">التواصل</span>
  <h2>كلمنا قبل ما تيجي</h2>
  <p>ابعت نوع العربية والمشكلة على واتساب، أو اتصل مباشرة.</p>
  <div class="cta">
   ${wa ? `<a class="btn btn-primary btn-lg" href="${waHref}" target="_blank" rel="noopener">${WA_ICON}واتساب <bdi dir="ltr">${esc(telPretty)}</bdi></a>` : ''}
   ${tel ? `<a class="btn ${wa ? 'btn-ghost' : 'btn-primary'} btn-lg" href="tel:+${tel}">${PHONE_ICON}اتصال مباشر <bdi dir="ltr">${esc(telPretty)}</bdi></a>` : ''}
  </div>
  ${!tel && !wa ? '<p class="fine">رقم التواصل غير متاح حالياً.</p>' : ''}
 </div>
</section>
</main>

<footer>
 <div class="wrap">
  <p class="fname">${esc(lead.name)}${lead.area ? ' · ' + esc(lead.area) : ''}</p>
  <p>صفحة نموذجية من تصميم <a href="https://wa.me/${AUTHOR.wa}" target="_blank" rel="noopener">${AUTHOR.name}</a> · <a href="https://wa.me/${AUTHOR.wa}" target="_blank" rel="noopener"><bdi dir="ltr">${prettyPhone(AUTHOR.phone)}</bdi></a></p>
  <p class="fnote">دي مش الصفحة الرسمية للمكان. اتعملت كنموذج عرض من غير أسعار أو مواعيد، والبيانات المكتوبة جاية من دليل تجاري عام.</p>
 </div>
</footer>

<div class="bar">
 ${wa ? `<a class="btn btn-primary" href="${waHref}" target="_blank" rel="noopener">${WA_ICON}واتساب</a>` : ''}
 ${tel ? `<a class="btn ${wa ? 'btn-ghost' : 'btn-primary'}" href="tel:+${tel}">${PHONE_ICON}اتصال</a>` : ''}
</div>
</body>
</html>
`;
}

/* ---------- index ---------- */

const GROUP_META = {
  1: { label: 'مفيش موقع', cls: 'g1', note: 'الأولوية الأولى' },
  2: { label: 'سوشيال بس', cls: 'g2', note: 'صفحة فيسبوك/انستجرام' },
  3: { label: 'مش معروف', cls: 'g3', note: 'محتاج تتأكد' },
  4: { label: 'عنده موقع', cls: 'g4', note: 'الأولوية الأخيرة' },
};

function indexPage(rows) {
  const counts = {};
  rows.forEach((r) => { counts[r.group] = (counts[r.group] || 0) + 1; });
  const legend = [1, 2, 3, 4]
    .filter((g) => counts[g])
    .map((g) => `<span class="lg"><b>${counts[g]}</b> ${GROUP_META[g].label}</span>`)
    .join('');

  const tr = rows.map((r, i) => `<tr>
   <td class="ix">${i + 1}</td>
   <td class="n"><a href="sites/${r.slug}/" target="_blank" rel="noopener">${esc(r.lead.name)}</a><span class="ph2" dir="ltr">${esc(prettyPhone(r.phone) || '')}</span></td>
   <td class="cat">${esc(r.cat.label)}</td>
   <td class="ar">${esc(r.lead.area || '')}</td>
   <td dir="ltr" class="ph">${esc(prettyPhone(r.phone) || '')}</td>
   <td><span class="chip ${GROUP_META[r.group].cls}">${GROUP_META[r.group].label}</span></td>
   <td class="go"><a href="sites/${r.slug}/" target="_blank" rel="noopener">افتح</a></td>
  </tr>`).join('\n');

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive">
<title>النسخ التجريبية - ${rows.length} مكان</title>
<style>
@font-face{font-family:'Almarai';font-weight:400;font-display:swap;src:url("assets/fonts/almarai-400-ar.woff2") format("woff2")}
@font-face{font-family:'Almarai';font-weight:700;font-display:swap;src:url("assets/fonts/almarai-700-ar.woff2") format("woff2")}
@font-face{font-family:'Almarai Latin';font-weight:400;font-display:swap;src:url("assets/fonts/almarai-400-latin.woff2") format("woff2")}
@font-face{font-family:'Almarai Latin';font-weight:700;font-display:swap;src:url("assets/fonts/almarai-700-latin.woff2") format("woff2")}
:root{--paper:#FAF8F5;--card:#FFFFFF;--ink:#14161A;--ink2:#33373E;--muted:#5C6169;--faint:#7A7F87;--line:#E5E1D9;--line2:#D5D0C6;--accent:#0F7A52;--w:min(1120px,100% - 32px)}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--paper);color:var(--ink);font-family:'Almarai','Almarai Latin',system-ui,Tahoma,sans-serif;font-size:15px;line-height:1.7;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}
.wrap{width:var(--w);margin-inline:auto;padding:30px 0 70px}
h1{font-size:clamp(22px,4vw,29px);font-weight:700;line-height:1.3;margin-bottom:8px}
.sub{color:var(--muted);font-size:14px;max-width:78ch;margin-bottom:18px;line-height:1.8}
.sub b{color:var(--ink2);font-weight:700}
.lgs{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px}
.lg{font-size:12.5px;padding:6px 12px;border:1px solid var(--line);border-radius:999px;color:var(--muted);background:var(--card)}
.lg b{color:var(--ink);font-weight:700;margin-inline-end:3px}
input{width:100%;padding:13px 15px;border-radius:12px;border:1px solid var(--line2);background:var(--card);color:var(--ink);font-size:15px;font-family:inherit;margin-bottom:18px}
input::placeholder{color:var(--faint)}
input:focus{outline:2px solid var(--accent);outline-offset:1px;border-color:transparent}
table{width:100%;border-collapse:collapse;font-size:14px}
th,td{text-align:right;padding:12px 8px;border-bottom:1px solid var(--line);vertical-align:middle}
th{color:var(--faint);font-size:12px;font-weight:700;position:sticky;top:0;background:var(--paper);z-index:2;border-bottom:1px solid var(--line2)}
tbody tr:hover{background:#F4F1EB}
td.ix{color:var(--faint);font-variant-numeric:tabular-nums;width:36px}
td.n{font-weight:700}
td.n a:hover{color:var(--accent)}
td.cat,td.ar{color:var(--muted);font-size:13px}
td.ph{color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap;font-size:13px}
td.n{overflow-wrap:anywhere}
.ph2{display:none}
.chip{display:inline-block;padding:3px 10px;border-radius:999px;font-size:11.5px;font-weight:700;white-space:nowrap;border:1px solid transparent}
.g1{background:var(--ink);color:#FAF8F5}
.g2{background:#E7E2D8;color:var(--ink)}
.g3{background:#F1EEE7;color:var(--muted)}
.g4{background:transparent;border-color:var(--line2);color:var(--muted)}
td.go a{display:inline-block;border:1px solid var(--line2);border-radius:999px;padding:5px 14px;font-size:12.5px;font-weight:700;color:var(--ink)}
td.go a:hover{border-color:var(--ink)}
footer{border-top:1px solid var(--line);margin-top:26px;padding-top:18px;color:var(--faint);font-size:12.5px;line-height:1.9}
footer a{color:var(--accent);font-weight:700}
@media(max-width:760px){
 table{table-layout:fixed;width:100%}
 th:nth-child(1),td:nth-child(1),th:nth-child(3),td:nth-child(3),th:nth-child(4),td:nth-child(4),th:nth-child(5),td:nth-child(5){display:none}
 th,td{padding:12px 4px;font-size:13.5px}
 th:nth-child(2){width:auto}th:nth-child(6){width:92px}th:nth-child(7){width:64px}
 .ph2{display:block;font-size:12px;color:var(--faint);font-weight:400;margin-top:2px;font-variant-numeric:tabular-nums}
 .chip{font-size:10.5px;padding:2px 8px}
 td.go a{padding:5px 11px;font-size:12px}
 .wrap{padding-top:22px}
}
</style>
</head>
<body>
<div class="wrap">
 <h1>النسخ التجريبية — ${rows.length} مكان</h1>
 <p class="sub">مرتبة بالأولوية: الأول اللي مفيش له موقع خالص، وبعده اللي عنده صفحة سوشيال بس، وبعده اللي مش معروف، وأخيرا اللي عنده موقع. كل رابط بيفتح نسخة بالمكان والمنطقة ورقمه. كل الصفحات <b>noindex</b> ومش هتظهر في جوجل.</p>
 <div class="lgs">${legend}</div>
 <input id="q" placeholder="ابحث بالاسم أو المنطقة أو النوع..." oninput="f()">
 <table id="t"><thead><tr><th>#</th><th>الاسم</th><th>النوع</th><th>المنطقة</th><th>التليفون</th><th>الحالة</th><th></th></tr></thead>
 <tbody>
${tr}
 </tbody></table>
 <footer>صفحة داخلية لـ<a href="https://wa.me/${AUTHOR.wa}" target="_blank" rel="noopener">${AUTHOR.name}</a> · ${prettyPhone(AUTHOR.phone)} · النسخ دي نماذج عرض ومش الصفحات الرسمية للأماكن.</footer>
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

  // self-hosted fonts travel with the build
  const fontSrc = path.join(__dirname, '..', 'assets', 'fonts');
  if (fs.existsSync(fontSrc)) {
    const fontDst = path.join(outDir, 'assets', 'fonts');
    fs.mkdirSync(fontDst, { recursive: true });
    for (const f of fs.readdirSync(fontSrc)) {
      fs.copyFileSync(path.join(fontSrc, f), path.join(fontDst, f));
    }
  }
  const byGroup = rows.reduce((m, r) => (m[r.group] = (m[r.group] || 0) + 1, m), {});
  console.log(`built ${rows.length} pages -> ${outDir}`);
  console.log('groups', JSON.stringify(byGroup));
  console.log(rows.slice(0, 6).map((r) => `  ${r.group} /sites/${r.slug}/  ${r.lead.name}`).join('\n'));
}

main();
