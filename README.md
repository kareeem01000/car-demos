# car-demos — نسخ تجريبية لمواقع خدمة السيارات

صفحات نموذجية (demo) لكل مكان، عشان تتبعت كرابط حقيقي بدل وصف.

- كل صفحة على مسار مستقل: `sites/<slug>/`
- كل الصفحات فيها `<meta name="robots" content="noindex,nofollow">` و`robots.txt` بيمنع الزحف
- الصفحات بتوضح إنها **نموذج تجريبي من تصميم كريم طارق** وليست الصفحة الرسمية للمكان
- مفيش صور حقيقية للمكان، ومفيش أرقام أو مراجعات أو أسعار مخترعة

## إعادة التوليد

```
node build.js leads.json out          # يبني صفحة لكل lead
node make-og.js leads.json out        # صور المعاينة 1200x630
BASE_URL=https://kareeem01000.github.io/car-demos node build.js leads.json out
python3 publish.py --dir out --repo kareeem01000/car-demos --token-file /tmp/gh_token
```

`index.html` في الجذر فيه ليستة كل النسخ بروابطها.
