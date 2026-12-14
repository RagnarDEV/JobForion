# تنسيق الدول في كل مكان — v2.9.0 (2026-12-12)

## المشكلة
`jobs.location` نص حر تكتبه تسعة مزوّدي وظائف بصيغ مختلفة (`Austin, TX` · `San Francisco, CA, us` · `Remote - TX` · `U.S.` · `Canada - Hybrid - Ontario`). كان كل مكان في الموقع يفسّر هذا النص بطريقته:

- **`/countries/us`**: المُطابق القديم كان يزيل النقطة الأخيرة من `U.S.` ثم يبحث عن مفتاح منقطّب فلا يجده، فتُنشأ دولة مزيّفة مكرّرة مع `/countries/united-states`.
- **عدادات غير متطابقة**: بطاقة الدولة تجمع `US` و`TX` و`United States` معاً، بينما صفحتها كانت تبحث عن نهاية `, United States` حرفياً فتعرض أقل بكثير مما تعدّ.
- **فلتر `/jobs?country=`** كان يطابق الاسم الحرفي فقط، فلا يرى `Austin, TX` ضمن United States.
- **أعلام بالـ emoji**: تظهر حروفاً (`US`) على Windows.
- نصوص ليست دولاً (`Hybrid`, `HQ`, `Remote - TX`) كانت تظهر كـ "دول".
- كل بطاقة وظيفة تعرض الموقع كما وصل من المزوّد (`austin, tx, us`).

## الحل: تعريف واحد
`src/lib/directory/country-data.js` — دوال نقية بلا I/O:

| الدالة | وظيفتها |
|---|---|
| `extractCountry(location)` | أي دولة هذه الوظيفة؟ (ISO كامل + أسماء بديلة + ولايات أمريكا + مقاطعات كندا + ولايات أستراليا + دول المملكة + مدن مشهورة + فواصل `Remote - TX`) |
| `formatLocationDisplay(raw)` | النص المعروض الموحّد: `Austin, TX` ← `Austin, TX, United States` |
| `countryLocationSql(names)` | شرط SQL يطابق كل تهجئة للدولة (بلا معاملات مربوطة، لتجنب حد 100 معامل في D1) |
| `matchSegment`, `lookupCountry`, `isoToFlagEmoji` | أدوات مساعدة |

قاعدة الرموز المكوّنة من حرفين: الكبيرة ← ولاية أمريكية أولاً (`TX`, `CA`=كاليفورنيا)، ثم مقاطعة كندية، ثم دولة ISO. الصغيرة ← دولة ISO (`us`, `de` من SmartRecruiters) إذا كان النص مختلط الحالة. وإذا كانت مدينة النص تنتمي للدولة نفسها تفوز المدينة (`Berlin, DE` ألمانيا وليس Delaware).

## ما تغيّر
| الملف | التغيير |
|---|---|
| `src/lib/directory/country-data.js` (جديد) | مصدر الحقيقة الوحيد |
| `src/lib/directory/flag-proxy.js` (جديد) | `/flags/<iso>.svg` من نفس النطاق، تُجلب من flagcdn.com مرة وتُخزّن سنة على الحافة؛ تحقق من الرمز، ورفض أي SVG فيه سكربتات أو مراجع خارجية |
| `src/lib/directory/country-flags.js` | مبني على country-data؛ أضيف `countryFlagHtml` و`FLAG_CSS` و`countryIso` (الواجهات القديمة باقية) |
| `src/lib/directory/geo-data.js` | واجهة للمحرك الجديد (إصلاح `U.S.`) |
| `src/lib/directory/entities.js` | الدول من `extractCountry` فقط (لا نصوص ليست دولاً)؛ العدادات وقوائم الوظائف من نفس الصفوف المحسوبة مسبقاً؛ روابط `/countries/us` و`/uk` تُحلّ إلى الدولة الرسمية |
| `src/lib/platform/site-cache.js` | صفان جديدان: `dir:countries` (عدادات دقيقة لكل الوظائف النشطة) و`dir:country_jobs` (أحدث 200 معرّف لكل دولة) |
| `src/routes/api/jobs.api.js` | فلتر الدولة يطابق كل تهجئة؛ و`location` تُعاد منسّقة |
| `src/components/job-card.js` | كل بطاقة تعرض الموقع منسّقاً |
| `src/routes/pages.router.js` | صفحة الوظيفة تعرض نفس التنسيق (ومنه تصل الدولة إلى JSON-LD) |
| `src/pages/seo/countries.js` | أعلام صورية، canonical = الرابط الرسمي، نص الفهرس "countries" فقط |
| `src/index.js` | مسار `/flags/` |
| `tests/countries.test.mjs` + `package.json` | اختبارات، الإصدار 2.9.0 |

## ملاحظات تشغيلية
- الصفان الجديدان يُبنيان في أول `refreshSiteCache` (كل نحو 12.5 ساعة، أو يدوياً من لوحة الإدارة). قبل ذلك تعمل صفحات الدول بالمسار الاحتياطي (نافذة محدودة)، لذلك قد تبدو العدادات أقل حتى التحديث الأول.
- صفحات `/countries/hybrid` وأمثالها تعيد 404 بعد الآن (ليست دولاً).
- أسماء المدن بلا دولة (`London`, `Berlin`) تُنسب لدولها من قائمة مدن مشهورة، وبقية المدن الغامضة لا تُنسب.
- التبعية الخارجية الوحيدة الجديدة: flagcdn.com (مرة لكل علم لكل محطة، ثم الحافة). إن تعذّرت يعود العلم إلى emoji تلقائياً.
