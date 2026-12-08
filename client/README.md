<!-- TEAM P03 | STEP P03-087 | Review this file, then remove this marker only. -->

# partsync Client

واجهة React + Vite + JavaScript/JSX.

## التشغيل

من جذر المشروع: `pnpm dev:client`.
من هذا المجلد: `pnpm dev`.

الواجهة تعمل على `http://localhost:5173` وتستخدم Vite proxy لتمرير `/api` إلى Node API على المنفذ 3001.

انسخ `.env.example` إلى `.env.local` وأدخل رابط Supabase ومفتاح Publishable فقط. راجع `../docs/ENV_SETUP_AR.md`. لا تضع أسرار الخادم في هذا المجلد.
