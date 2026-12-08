<!-- TEAM P02 | STEP P02-096 | Review this file, then remove this marker only. -->

# إعداد البيئة — partsync

المشروع يحتاج ملفي بيئة محليين فقط. لا تضع مفاتيح حقيقية داخل Git أو ZIP.

## 1) واجهة المتصفح — `client/.env.local`

انسخ `client/.env.example` إلى `client/.env.local`:

| المتغير                         | القيمة                                                                                                                             |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_API_BASE_URL`             | فارغ محليًا. Vite يمرر `/api` إلى خادم Node على `localhost:3001`. عند النشر المنفصل ضع رابط **الباك إند** الفعلي، لا رابط الواجهة. |
| `VITE_APP_URL`                  | اختياري؛ اتركه فارغًا محليًا، ويُستخدم رابط الموقع الحالي تلقائيًا.                                                                |
| `VITE_SUPABASE_URL`             | تم وضع رابط مشروعك الحالي في ملف المثال.                                                                                           |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | **ناقص:** أنشئ مفتاح `sb_publishable_...` جديدًا من Supabase Dashboard. لا تعتمد على مفتاح `anon` القديم بعد تدوير المفاتيح.       |

لا تضع أي `sb_secret_...` أو مفتاح Gemini في `client/.env.local`، ولا تستخدم بادئة `VITE_` للأسرار.

## 2) خادم Node — `server/.env`

انسخ `server/.env.example` إلى `server/.env`:

| المتغير                               | المطلوب                                                                                                                                                              |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT=3001`                           | جاهز للتطوير المحلي.                                                                                                                                                 |
| `HOST=0.0.0.0`                        | جاهز؛ يسمح للخادم بالاستماع على واجهات الشبكة عند الحاجة.                                                                                                            |
| `NODE_ENV=development`                | جاهز محليًا؛ اجعله `production` على الاستضافة.                                                                                                                       |
| `CLIENT_ORIGIN=http://localhost:5173` | جاهز محليًا؛ في الإنتاج اكتب أصل الواجهة الكامل مع `https://` دون مسار.                                                                                              |
| `SUPABASE_URL`                        | رابط مشروعك، مُعبّأ في ملف المثال.                                                                                                                                   |
| `SUPABASE_PUBLISHABLE_KEY`            | **ناقص:** نفس مفتاح `sb_publishable_...` المستخدم للواجهة.                                                                                                           |
| `SUPABASE_SECRET_KEY`                 | **ناقص وحساس جدًا:** مفتاح `sb_secret_...` جديد للخادم فقط.                                                                                                          |
| `AI_RATE_LIMIT_SALT`                  | **ناقص ومطلوب في الإنتاج:** أنشئ قيمة عشوائية ثابتة بالأمر أدناه. في التطوير المحلي يوجد fallback غير إنتاجي، لكن لا تعتمد عليه عند النشر. لا تغيّر القيمة كل تشغيل. |
| `GEMINI_API_KEY`                      | **ناقص بعد تدوير المفتاح:** مفتاح Gemini جديد من Google AI Studio.                                                                                                   |
| `GEMINI_API_KEY_FALLBACK`             | اختياري؛ اتركه فارغًا ما لم تنشئ مفتاحًا إضافيًا من مشروع Google مختلف.                                                                                              |

توليد `AI_RATE_LIMIT_SALT` في PowerShell:

```powershell
([Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))).ToLower()
```

ضع الناتج في `server/.env` واحتفظ بنسخة آمنة منه.

## 3) Supabase Edge Function — مزامنة المتاجر

وظيفة `server/supabase/functions/retailer-sync/` تعمل على Supabase، وليست داخل عملية Node المحلية.

- يحقن Supabase تلقائيًا `SUPABASE_URL` و`SUPABASE_SECRET_KEYS` داخل Edge Function. قيمة `SUPABASE_SECRET_KEYS` كائن JSON؛ الكود يقرأ المفتاح المسمى `default`.
- لا تضف `SUPABASE_SECRET_KEYS` أو `SUPABASE_SECRET_KEY` يدويًا إلى Edge Function Secrets؛ بادئة `SUPABASE_` محجوزة لمتغيرات المنصة. `SUPABASE_SECRET_KEY` في `server/.env` خاص بخادم Node فقط.
- وظيفة المزامنة تستخدم المفتاح في ترويسة `apikey` وتتحقق منه داخل المعالج. لذلك إعدادها في `server/supabase/config.toml` هو `verify_jwt = false`، وليس اعتمادًا على فحص JWT الافتراضي.
- انشر التحديث بعد تدوير المفاتيح: `pnpm --dir server functions:deploy:retailer-sync`.

### جدولة المزامنة اليومية

Migration `017_retailer_cron_secret_key.sql` يحدّث مهمة `pg_cron` كي ترسل المفتاح الجديد في ترويسة `apikey` بدل `Authorization: Bearer` القديمة. قبل تطبيقه، اضبط إعدادَي قاعدة البيانات المحميين:

- `app.settings.supabase_url` = رابط مشروع Supabase.
- `app.settings.supabase_secret_key` = المفتاح السري الجديد `sb_secret_...`.

اضبطهما من إعدادات قاعدة البيانات/إعدادات PostgreSQL المخصصة في لوحة Supabase، ولا تكتب المفتاح في ملف migration أو SQL محفوظ في Git. بعد ضبطهما، شغّل `pnpm --dir server db:push`. إذا لم تكن الإعدادات أو إضافتا `pg_cron` و`pg_net` جاهزة، يفشل Migration 017 عمدًا بدل تسجيل نجاح غير صحيح؛ أكمل الإعداد ثم أعد المحاولة.

مهم: لا تعدّل Migration 009 القديمة بعد تطبيقها؛ Migration 017 هي الترقية الجديدة القابلة للتطبيق بأمان على قاعدة موجودة.

## 4) ما الذي تغيّر في القيم التي أرسلتها؟

- `VITE_API_BASE_URL=http://localhost:5173/` كان يشير إلى **الواجهة نفسها** وليس إلى خادم API. اتركه فارغًا محليًا. عند نشر الخادم منفصلًا استخدم عنوان API الحقيقي.
- `VITE_APP_URL=http://localhost:5173/` اختياري؛ اتركه فارغًا محليًا لتجنّب ربط البناء بعنوان محلي.
- رابط Supabase الذي أرسلته صحيح كقيمة إعداد عامة، لذلك أُدرج في القالبين.
- قيمة `anon` القديمة لا توضع في القوالب الجديدة؛ استبدلها بمفتاح Publishable جديد.
- قيمة `service_role` التي أرسلتها سر إداري قديم؛ لا تستخدمها مجددًا. استبدلها بـ Secret key جديد في الخادم.
- مفتاح Gemini الذي أرسلته يجب تدويره؛ لا أضعه في ملفات المشروع. المفتاح الاحتياطي اختياري.
- `GEMINI_MODEL` حُذف من ملف البيئة لأنه لم يكن يُقرأ من الخادم؛ اختيار النماذج موجود في `client/src/services/ai/models.js`.
- `AI_RATE_LIMIT_SALT` ليس مفتاح خدمة خارجيًا؛ ولّده محليًا كما سبق.

## 5) من أين تحصل على المفاتيح الناقصة؟

1. **Supabase:** افتح مشروعك → `Project Settings` → `API Keys` → أنشئ/انسخ `Publishable key` و`Secret key`. المفتاح الأول يوضع في العميل والخادم، والثاني في الخادم فقط. تعليمات الانتقال الرسمية: https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys
2. **Gemini:** افتح https://aistudio.google.com/app/apikey ثم أنشئ مفتاح Gemini API جديدًا للمشروع وضعه في `GEMINI_API_KEY` على الخادم فقط.
3. **Salt:** ولّده بالأمر المحلي أعلاه؛ لا تحتاج حسابًا أو موقعًا خارجيًا.

## 6) تنبيه أمني عاجل — المفاتيح التي تم إرسالها في المحادثة

تم لصق مفتاح Supabase القديم من نوع `service_role` ومفتاح Gemini في نص المحادثة. تعامل معهما كمفاتيح مكشوفة:

1. أنشئ Supabase Publishable وSecret جديدين أولًا.
2. حدّث `client/.env.local` و`server/.env` وإعدادات الاستضافة بالمفاتيح الجديدة.
3. أعد نشر خادم Node وEdge Function، واختبر تسجيل الدخول والتسجيل ومزامنة المتاجر وAI.
4. بعد التأكد من انتقال كل الخدمات، عطّل مفاتيح Supabase القديمة `anon` و`service_role` من `Project Settings → API Keys`. عند إيقاف المفاتيح القديمة قد يتوقف الاثنان معًا، لذلك لا تعطّلها قبل تحديث العميل والخادم والوظائف.
5. من Google AI Studio احذف/أوقف مفتاح Gemini الذي أرسلته وأنشئ بديلًا، ثم حدّث إعدادات الخادم وأعد تشغيله.

لا ترسل المفاتيح الجديدة هنا أو في GitHub Issues أو ملفات CSV. المراجع الرسمية: https://supabase.com/docs/guides/security/rotate-leaked-api-keys وhttps://ai.google.dev/gemini-api/docs/get-started

## 7) فحص الإعدادات والتشغيل

```bash
pnpm audit:env
pnpm dev
```

ثم اختبر `http://localhost:3001/api/health` وافتح تسجيل الدخول وميزة AI. إذا ظهرت مشكلة quota أو guest AI، تأكد من تطبيق migrations `013` و`014` في Supabase.
