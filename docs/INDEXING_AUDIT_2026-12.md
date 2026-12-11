# تدقيق الفهرسة والزحف — v2.8.3 (2026-12-10)

> مبني على تصديري Search Console بتاريخ 2026-12-08 (Coverage + Validation) وعلى فحص مصدري للمستودع عند HEAD = `73df6b8` (2026-10-25).

## الأرقام المعطاة
- مفهرس: 638 · غير مفهرس: 13,750 (≈ 14,388 رابطاً معروفاً لـ Google مقابل 7,966 في الخريطة).
- 404/410: 4,793 · 5xx: 1,265 · مكتشفة لكن غير مفهرسة: 7,595 (لم تُزحف قط: آخر زحف = 1970-01-01).
- الخريطة سليمة: 7,524 وظيفة نشطة + 442 صفحة غير وظيفية.

## المشاكل التي ثبتت من الكود
1. **فخّ زحف (crawl trap)**: `/jobs` يقبل 15 معاملاً وكل رابط داخلي يحملها (الترقيم، الفلاتر، `/categories/*` → `/jobs?category=`، `/countries/*` → `/jobs?country=`) كان `index, follow` بلا قيد في robots.txt. فضاء روابط غير محدود، كل منها عرض D1 مستقل (نافذة 2000 صف + json_each).
2. **صفحات دول مزيفة**: `/countries/hybrid`، `/countries/remote-tx-remote-us`، `/countries/south-san-francisco-hq`، `/countries/canada-hybrid-ontario` … تُشتق من نص `location` الحر، وكانت `index, follow` وموجودة في `sitemap-countries.xml` بشرط واحد هو وجود وظيفتين.
3. **خطأ الخادم يُعاد كـ 500 بلا `Retry-After`** من صفحة الطوارئ. أتمة حسب CHANGELOG أكثر من حادثة استنفاد لحصة D1 (5M صف مقروء/يوم) تتحول فيها كل الصفحات إلى هذه الصفحة.
4. **نطاق `www`**: لا يوجد توجيه لـ `www.jobforion.com`، وكل صفحة تبني الـ canonical من أصل الطلب.
5. **`employment_type` من Ashby**: `FullTime` → `fulltime` (لا يطابق فلاتر `full_time` ولا تعريف JobPosting).

## ما تغيّر
| الملف | التغيير |
|---|---|
| `src/app/crawl-policy.js` (جديد) | `X-Robots-Tag: noindex, follow` لكل صفحة HTML عنوانها فيه query string |
| `src/index.js` | توصيل سياسة الزحف؛ 301 من `www.` إلى النطاق الأساسي؛ الرد الأخير 503 |
| `src/app/fallback-error.js` | 503 + `Retry-After: 120` بدل 500 |
| `src/routes/assets.router.js` | robots.txt من قائمة قواعد (`ROBOTS_RULES`) مع Disallow لـ `/jobs?` `/remote-jobs?` `/companies?` `/companies/*?` `/countries/*?` `/skills/*?` `/categories/*?` `/job/*?` `/blog?` `/?` — بدون `/*?` العامة حتى تبقى `/logo/<slug>.png?domain=` قابلة للجلب |
| `src/lib/seo/sitemap.js` | `sitemap-countries.xml` = دول حقيقية فقط |
| `src/pages/seo/countries.js` | الفهرسة للدول الحقيقية فقط؛ فهرس `/countries` يعرض الدول الحقيقية فقط (ما لم تكن أقل من 5) |
| `src/lib/jobs/employment-type.js` (جديد) + `src/providers/ashby.js` | توحيد `employment_type` |
| `tests/crawl-policy.test.mjs` (جديد) + `package.json` | اختبارات ورفع الإصدار إلى 2.8.3 |

## ما فُحص ولم يُعدّل
- توليد 404 مقابل 410 لصفحات الوظائف: الكود يُرجع 410 لأي معرّف أقل من أعلى معرّف أو موجود في `job_tombstones`، وSearch Console يجمع 404 و410 تحت "Not found (404)".
- JSON-LD للوظائف: `validThrough` من `expires_at` والراتب رقمي من قبل.
- خطأ HTML في `home.js` (`<option value="30">Last 30 days</select>`): تم تجاهله، المتصفح يغلق الـ option تلقائياً.
- لم يُحدّد حد أدنى لطول وصف الوظيفة (قرار المالك).

## مفتوح (يحتاج بيانات من الإنتاج)
- **سبب الـ 5xx (1,265)**: لا يمكن تحديده من الكود. افحص `SELECT id, path, substr(message,1,160) FROM error_logs ORDER BY id DESC LIMIT 50`، ولوحة D1 (قراءات الصفوف اليومية) وWorkers Metrics (Exceeded CPU / Resources).
- خطة Cloudflare: المشروع مصمّم حول حدود الخطة المجانية (5M قراءة/يوم، 50 subrequest، 10ms CPU). الترقية إلى Workers Paid تزيل هذه القيود.
- أسماء شركات Ashby/Lever/Greenhouse تُخزّن كـ slug (`company: boardName`).
- بعد النشر: اطلب التحقق في Search Console مرة واحدة.

## التحقق قبل الدمج
```
node scripts/audit.mjs
npm test
```
بعد النشر: `curl -sI "https://jobforion.com/jobs?page=2"` يجب أن يُظهر `x-robots-tag: noindex, follow`، و`curl -sI https://www.jobforion.com/` يجب أن يُظهر `301`، و`/robots.txt` يحتوي `Disallow: /jobs?`.
