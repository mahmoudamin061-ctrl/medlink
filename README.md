# MedLink — real web app (Stage 1 + demo-mode foundation)

One connected history. React + TypeScript + Vite + Tailwind, installable PWA.
Backend: Supabase (Auth, Postgres, Storage, Realtime). Deploy: Vercel.
**Sample data only. No diagnosis or drug recommendations** — AI drafts, doctor edits and signs.

## Run now (demo mode, no accounts needed)
```bash
npm install
npm run dev      # open the printed URL, pick a demo account
npm test         # demo-flow + RLS rule checks
npm run build    # production build + PWA service worker
```
Demo mode works fully offline with a ready transcript: consent → record → transcript →
editable draft → sign & send → lab result → patient timeline → QR share with expiry + access log.

## Architecture
- `src/` app screens (login, doctor, lab, patient — no role switcher in the real app;
  demo accounts exist only because no Supabase project is connected yet)
- `src/lib/supabase.ts` client from `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`,
  auth + Realtime subscription helpers; used automatically when env vars exist
- `src/lib/rules.js` pure access/flow rules, mirrored by RLS and covered by `npm test`
- `supabase/migrations/` 0001 schema · 0002 RLS · 0003 storage buckets/policies · 0004 sample seed
- `api/transcribe.ts`, `api/draft.ts` Vercel serverless stubs. **Keys only in server env**
  (`AI_PROVIDER_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`), never `VITE_`-prefixed.
  Without a key they return the demo transcript/draft. Audio is deleted in the proposed
  design immediately after transcription (server deletes the Storage object).

## RLS rules (0002_rls.sql)
1. Patient sees only their own record. 2. Lab sees only requests sent to it.
3. Doctor sees a record only with active patient consent.
Plus: prescriptions/lab requests visible to lab & patient only from **signed** visits,
and a trigger blocks creating a lab request from an unsigned visit.

## What Mahmoud does next (Stage 2 wiring)
1. Create a Supabase project (supabase.com) — free tier is fine.
2. In the SQL editor (or `supabase db push` with the CLI), run migrations 0001 → 0004 in order.
3. Auth → Users: create three users (doctor, lab, patient emails + passwords).
   Then uncomment/fill the profile inserts in `0004_seed_sample.sql` with their UUIDs and run them.
4. Copy `.env.example` to `.env`, fill `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`
   (Project Settings → API). **Never paste keys in chat** — put them in `.env` / Vercel env directly.
5. Test with all three accounts: lab must not see another lab's requests, patient only own
   record, doctor blocked without consent, unsigned visit cannot reach the lab.
6. Vercel: import this folder as a project, add the same env vars (+ server keys later), deploy.

## Remaining honestly
- Stage 2: verify auth/RLS/Realtime against his real Supabase project; replace demo state
  with live queries per screen; share-link public page (`/share/:token`) with server-side check.
- Stage 3: real AI provider key (Arabic/Egyptian dialect/English transcription + drafting),
  audio upload → transcribe → delete pipeline, accuracy tests on simulated visits.
- Not done: Vercel deploy (needs his account), admin interface (in the prototype, not yet here),
  real patient data (must not be used until legal/consent review, Law 151/2020).
