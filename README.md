# MedLink — real web app (Stage 2: live Supabase wiring + demo mode)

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
- `src/` app screens (login, doctor, lab, patient, admin placeholder — real sessions
  route by profile role, no role switcher; demo buttons keep working offline)
- `src/lib/live.ts` Stage 2 live data layer: profile fetch, doctor patients/timeline,
  sign-and-send (draft → signed → prescription → lab request, in that order),
  lab queue + Realtime inserts + result delivery, patient record/shares/access log.
  All access is decided by RLS, never by the client
- `src/lib/supabase.ts` client from `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`,
  auth + Realtime subscription helpers; used automatically when env vars exist
- `src/lib/rules.js` pure access/flow rules, mirrored by RLS and covered by `npm test`
- `supabase/migrations/` 0001 schema · 0002 RLS · 0003 storage buckets/policies · 0004 sample seed · 0005 Stage 2 fixes (proposed, run manually)
- `api/transcribe.ts`, `api/draft.ts` Vercel serverless stubs. **Keys only in server env**
  (`AI_PROVIDER_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`), never `VITE_`-prefixed.
  Without a key they return the demo transcript/draft. Audio is deleted in the proposed
  design immediately after transcription (server deletes the Storage object).

## RLS rules (0002_rls.sql)
1. Patient sees only their own record. 2. Lab sees only requests sent to it.
3. Doctor sees a record only with active patient consent.
Plus: prescriptions/lab requests visible to lab & patient only from **signed** visits,
and a trigger blocks creating a lab request from an unsigned visit.

## Stage 2 status (live wiring done in code)
- Supabase project is live (schema + RLS + storage from 0001–0003), app deployed on Vercel
  with `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` set there and in local `.env.local`
  (never committed).
- Demo auth accounts (sample data only; passwords are NOT in this repo):
  `doctor@example.com` (Dr. Sample), `lab@example.com` (Sample Lab),
  `patient@example.com` (Sara A.), seeded with profiles, clinic/lab/doctor/patient
  rows and an active patient→doctor consent.
- Signing in with email/password loads the profile and routes by role. Doctor sees
  consented patients + timeline and can sign & send a visit; lab sees its queue,
  gets Realtime toasts on new requests, and delivers results; patient sees own
  signed record, creates QR shares with expiry, and reads the access log.
- **Run `supabase/migrations/0005_stage2_fixes.sql`** in the SQL editor: lab UPDATE
  policy for request status, lab read of assigned patient names, `lab_requests`
  added to the Realtime publication, prescriptions require a signed visit.
  Until then, result delivery still works but the request status may stay `sent`,
  queue names may be hidden, and Realtime toasts may not fire.
- Test with all three accounts: lab must not see another lab's requests, patient only
  own record, doctor blocked without consent, unsigned visit cannot reach the lab.

## Remaining honestly
- Stage 2 remaining: run migration 0005, verify auth/RLS/Realtime end to end with the
  three demo accounts on the deployed site; share-link public page (`/share/:token`)
  with server-side check + access-log insert.
- Stage 3: real AI provider key (Arabic/Egyptian dialect/English transcription + drafting),
  audio upload → transcribe → delete pipeline, accuracy tests on simulated visits.
- Not done: admin management screens (placeholder here; full version in the prototype),
  real patient data (must not be used until legal/consent review, Law 151/2020).
