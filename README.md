# MedLink

![MedLink banner](docs/images/banner.svg)

**One connected history. Built at the doctor and the lab. Owned by the patient.**

[![Live app](https://img.shields.io/badge/live-medlink--mauve--beta.vercel.app-0a1c38)](https://medlink-mauve-beta.vercel.app)
![React](https://img.shields.io/badge/React-TypeScript-1fa97a)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20RLS-1fa97a)
![PWA](https://img.shields.io/badge/PWA-installable-7fc4e8)

> **Status:** working prototype with **sample data only**. MedLink does not diagnose
> and does not recommend drugs. AI drafts, the doctor edits and signs, and nothing
> is sent unsigned. Do not use with real patient data until legal, consent, and
> security review is complete.

**Live demo:** https://medlink-mauve-beta.vercel.app

![MedLink journey](docs/images/home-journey.svg)

*UI illustrations in this README are drawn from the live app design and use sample data.*

## The idea

In Egypt, a patient's history is scattered across paper prescriptions, lab printouts,
phone galleries, and WhatsApp threads. Results get lost, tests get repeated, and every
new doctor starts from zero.

MedLink builds **one connected patient record at the point of care**, instead of asking
the patient to collect paper afterwards:

1. **Patient consents** to the visit being recorded and shared with the doctor.
2. **Doctor records the visit.** In the full design, an AI scribe transcribes the
   consultation (Arabic / Egyptian dialect / English) and drafts the visit note,
   prescription, and lab request. Audio is deleted after transcription in the
   proposed design.
3. **Doctor edits and signs.** Nothing leaves the screen unsigned. The database
   itself rejects a lab request created from an unsigned visit.
4. **Lab receives the signed request live**, enters the result once, and delivers it
   straight into the patient's record with an "issued by lab" mark.
5. **Patient owns the record** and controls sharing with expiring QR links, an
   access log, and revoke-anytime consent.

### Why we believe it

Small validation sample, direction not proof: 14 patients/caregivers, 3 clinicians,
2 pharmacists.

- 10 of 14 could not find a past report in the last 12 months.
- 9 of 14 repeated a test or scan.
- 0 of 12 used a health app. Paper and WhatsApp are the real incumbent.
- 2 of 3 doctors spend more than 10 minutes per patient on documentation.
- Most requested: doctor notes/prescription (64%), lab results (57%).
- 3 of 3 doctors were comfortable with the concept and required Egyptian-dialect
  and drug-name accuracy. Lab willingness and pricing are still untested.

Context: 13.2 million adults with diabetes in Egypt, 22.4% (IDF 2024), a chronic-care
population that sees several providers and repeats the same tests.

### Business model (prototype assumptions)

| Who | Price | Note |
| --- | --- | --- |
| Clinics | 1,500 EGP/month | Saves documentation time |
| Labs | 5 EGP/result | Untested; labs may need to join free |
| Patients | Free | Reduces adoption friction |

Model break-even: month 6 at 5 clinics; cumulative break-even month 15 at 10 clinics;
cash cover needed 34,300 EGP. If AI costs 5 EGP/visit or labs pay nothing, break-even
rises to 19 clinics. These are planning assumptions, not results.

## Features by role

### Doctor

![Doctor workspace](docs/images/doctor.svg)

- My Patients: only patients with active consent, search and picker.
- Patient Record timeline and Results with trend charts and reference bands.
- New Visit: consent first (granted/refused is logged; refusal means manual entry,
  no recording), allergies and current medications visible, editable draft,
  quick-pick lab tests, duplicate-test warning within 90 days, draft autosave.
- Sign & send: prescription and lab request are created only after signing.
- Printed prescription with clinic name, signature box, and stamp box.
- New Results inbox, notifications, Ctrl+K search.

### Lab

![Lab workspace](docs/images/lab.svg)

- Pending Requests queue with age/priority, filter and sort, Realtime arrival.
- Test catalog prefill for unit and reference range.
- Delivered Results with turnaround tracking; every result carries the lab name
  and upload time.

### Patient

![Patient record, Arabic RTL](docs/images/patient-arabic.svg)

- My Record, My Results with trends and plain-language flags, My Prescriptions.
- **Full Arabic RTL workspace** with EN/العربية toggle.
- My Doctors: grant or revoke consent per doctor.
- Sharing: expiring QR link, copy/revoke, access log, printable share card.
- Emergency card, medication reminders (display only), record completeness meter,
  JSON export.
- "There is an error in my data" correction request, tracked to resolution.

### Admin

![Admin workspace](docs/images/admin.svg)

- Overview counts and charts, Approvals for pending doctors/labs, Users with
  search/filter and CSV export, Clinics & Labs management, Activity
  (audit + access logs), Correction Requests queue.
- Nobody can self-register as admin.

### Sign up

Patients are active immediately. Doctors and labs wait for admin approval, which
creates their linked doctor/lab record.

## Built from validation: six priorities

These came directly from doctors, pharmacists, and patients we interviewed:

1. **Printed prescription** with clinic name, signature, and stamp space,
   because pharmacists asked for it and e-prescription legal status is unclear.

   ![Printed prescription](docs/images/prescription.svg)

2. **"Issued by lab" mark** with lab name and upload time on every result,
   because all 3 doctors asked who issued it.
3. **Allergies and current medications** visible to the doctor and printed on
   the prescription.
4. **Consent before every visit**, granted or refused, recorded in the access log.
5. **Arabic RTL patient screen first**, because patients are Arabic-first.
6. **Data correction button** so patients can flag errors in their own record.

## Architecture

![Architecture](docs/images/architecture.svg)

| Layer | Technology |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, installable PWA |
| Backend | Supabase: Auth, Postgres, Storage, Realtime |
| Serverless | Vercel functions `api/transcribe.ts`, `api/draft.ts` (Stage 3 stubs) |
| Hosting | Vercel, auto-deploy from GitHub `main` |
| Charts | Hand-built SVG from real app data, with data-table alternatives |

```text
src/
  App.tsx              role workspaces (doctor, lab, patient, admin) + demo mode
  components/          Logo, charts, journey diagrams, extras
  lib/live.ts          live Supabase data layer
  lib/supabase.ts      client from VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
  lib/rules.js         pure access/flow rules, covered by npm test
api/                   transcribe + draft serverless stubs, keys server-side only
supabase/migrations/   schema, RLS, storage, seed, fixes, admin, priority features
docs/images/           README illustrations (SVG, sample data)
```

### Data model

Core tables: `profiles`, `clinics`, `doctors`, `labs`, `patients`, `consents`,
`visits`, `prescriptions`, `lab_requests`, `lab_results`, `shares`, `access_log`,
`audit_log`, `correction_requests`. Private storage buckets: `lab-reports`,
`visit-audio`.

### Security model (Row Level Security)

Access is decided by Postgres RLS, never by the client:

1. A patient sees only their own record.
2. A lab sees only requests sent to it.
3. A doctor sees a record only with active patient consent.
4. Prescriptions and lab requests are visible only from **signed** visits, and a
   trigger blocks creating a lab request from an unsigned visit.
5. Admin access goes through `is_admin()` policies; admin is never self-service.
6. API keys live only in server environment variables, never `VITE_`-prefixed.

Before any real patient data: security and privacy review, share-token hardening,
retention policy, and Egypt Law 151/2020 sensitive-health-data compliance.

## Run locally

```bash
npm install
npm run dev      # demo mode works offline, no accounts needed
npm test         # demo-flow + RLS rule checks
npm run build    # production build + PWA service worker
```

Demo mode runs the full loop offline with a ready transcript:
consent, record, transcript, editable draft, sign & send, lab result,
patient timeline, QR share with expiry and access log.

### Connect Supabase (live mode)

Create `.env.local` from `.env.example`:

```bash
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
# Server only, set in Vercel, never VITE_ prefixed:
# SUPABASE_SERVICE_ROLE_KEY=
# AI_PROVIDER_API_KEY=
```

Then run the migrations in order in the Supabase SQL editor:

```text
0001_schema.sql            0006_grants.sql
0002_rls.sql               0007_doctor_lab_request_select.sql
0003_storage.sql           0008_realtime_record.sql
0004_seed_sample.sql       0009_admin_signup.sql
0005_stage2_fixes.sql      0010_priority_features.sql
```

Seed the first admin manually: create the auth user in Supabase, then insert a
`profiles` row with role `admin` for that user UUID. Sample demo accounts exist on
the live deployment (doctor, lab, patient Sara, admin); passwords are not in this repo.

### Deploy

Push to GitHub `main`; Vercel builds and deploys automatically. Set
`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel for Production and Preview.

## Roadmap

- **Done:** live doctor/lab/patient/admin loop on Supabase with RLS and Realtime,
  Arabic RTL patient workspace, printed prescription, issued-by-lab results,
  consent logging, correction requests, PWA.
- **Next:** public `/share/:token` page with server-side expiry check and access
  logging, report file upload to Storage, real Add Patient flow.
- **Stage 3:** real AI transcription and drafting (Egyptian Arabic + English)
  with server-only keys, audio upload, transcribe, delete pipeline, and accuracy
  tests on simulated visits.
- **Later:** document scanning, emergency card sharing, trends and reminders,
  family records. Pilot with one clinic and one lab before charging anyone.

## Team

SBEN251 Entrepreneurship in Healthcare Industry, Cairo University.

| Member | Role |
| --- | --- |
| Mahmoud Yossef | Leader, project manager, risk and pitch |
| Mohamed Hossam | Research and validation |
| Omar Ehab | Business model, strategy, and finance |

## Honest limits

- Sample data only. No real patients, no diagnosis, no drug recommendations.
- AI transcription/drafting is designed and stubbed, not yet connected to a provider.
- Lab pricing and willingness are untested; lab staff were not reached in validation.
- Stated willingness to pay (11 of 14) is untested and usually overstates payment,
  which is why patients are free and clinics are the payer.
- Claims are softened on purpose: fewer repeated tests, not none; audio deleted
  in the proposed design, not yet in production.
