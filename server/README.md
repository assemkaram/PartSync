<!-- TEAM P01 | STEP P01-002 | Review this file, then remove this marker only. -->

# partsync API Server

خدمة Node.js 22+ مستقلة. تُدار المفاتيح الخاصة داخل `server/.env` أو إعدادات استضافة الخادم فقط.

## تشغيل واختبار

من جذر المشروع: `pnpm dev:server` و`pnpm test:server`.
ومن هذا المجلد: `pnpm dev` أو `pnpm start` أو `pnpm test`.

## المسارات

- `GET /api/health`
- `GET /api/auth/health`
- `POST /api/auth/signup`
- `POST /api/auth/login`
- `/api/ai/*`

## البيئة

يقرأ الخادم `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, `GEMINI_API_KEY_FALLBACK` (اختياري), `AI_RATE_LIMIT_SALT`, `CLIENT_ORIGIN`, `PORT`, `HOST`, `NODE_ENV`. يقبل مؤقتًا أسماء Supabase القديمة كبديل.

لا تضع أي قيمة سرية في العميل أو داخل مستودع Git. راجع `docs/ENV_SETUP_AR.md`.

## Supabase

- SQL migrations: `server/supabase/migrations/`
- Edge Function المستخدمة: `server/supabase/functions/retailer-sync/`
- فحوص المشروع: `server/scripts/`
