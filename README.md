# car-demos — نسخ تجريبية لمواقع خدمة السيارات (القاهرة والجيزة)

200 صفحة نموذجية، واحدة لكل مكان، عشان تتبعت كرابط حقيقي بدل وصف.

- كل صفحة على مسار مستقل: `sites/<slug>/`
- الترتيب في `index.html` بالأولوية: مفيش موقع (80) ← سوشيال بس (35) ← مش معروف (72) ← عنده موقع (13)، وجوه كل مجموعة نفس ترتيب ملف البيانات
- كل الصفحات `<meta name="robots" content="noindex,nofollow">` و`robots.txt` بيمنع الزحف
- كل صفحة فيها شريط صغير فوق: **نموذج تجريبي · تصميم كريم طارق · مش الصفحة الرسمية للمكان**، وسطر في الفوتر بنفس الاسم والرقم
- مفيش صور حقيقية للمكان، ومفيش أرقام مخترعة: مفيش سنوات خبرة، مفيش مراجعات، مفيش أسعار، مفيش مواعيد
- واتساب بيظهر بس لو فيه رقم موبايل. الأرقام الأرضية مالهاش زرار واتساب
- من غير `map_url` مفيش زرار خريطة
- صور المعاينة (1200x630) في `assets/og/` باسم نفس الـslug

## إعادة التوليد

```
node build.js leads.json out
node make-og.js leads.json out
BASE_URL=https://kareeem01000.github.io/car-demos node build.js leads.json out
python3 publish.py --dir out --repo kareeem01000/car-demos --token-file /tmp/gh_token
```

`publish.py` يرفع النصوص inline في tree واحد (عشان حدود GitHub) والصور blob blob.
