-- MedLink Stage 1: schema. Sample data only. No diagnosis / drug recommendations anywhere.
create extension if not exists pgcrypto;
create type public.app_role as enum ('doctor','lab','patient','admin');
create type public.visit_status as enum ('draft','signed');
create type public.request_status as enum ('sent','result_ready','delivered');

create table public.clinics (id uuid primary key default gen_random_uuid(), name text not null, created_at timestamptz default now());
create table public.labs (id uuid primary key default gen_random_uuid(), name text not null, created_at timestamptz default now());
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.app_role not null, display_name text not null,
  clinic_id uuid references public.clinics(id), lab_id uuid references public.labs(id),
  created_at timestamptz default now());
create table public.patients (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles(id),
  full_name text not null, date_of_birth date, created_at timestamptz default now());
create table public.doctors (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles(id),
  clinic_id uuid references public.clinics(id), full_name text not null);
create table public.consents (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  doctor_id uuid not null references public.doctors(id) on delete cascade,
  scope text not null default 'record_access', granted_at timestamptz default now(),
  revoked_at timestamptz, unique(patient_id, doctor_id, scope));
create table public.visits (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id),
  doctor_id uuid not null references public.doctors(id),
  status public.visit_status not null default 'draft',
  transcript text, note text, signed_at timestamptz, signed_by uuid references public.doctors(id),
  created_at timestamptz default now(),
  check (status = 'draft' or (signed_at is not null and signed_by is not null)));
create table public.prescriptions (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references public.visits(id) on delete cascade,
  patient_id uuid not null references public.patients(id),
  items jsonb not null default '[]', created_at timestamptz default now());
create table public.lab_requests (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references public.visits(id),
  patient_id uuid not null references public.patients(id),
  lab_id uuid not null references public.labs(id),
  test_name text not null, status public.request_status not null default 'sent',
  created_at timestamptz default now());
create table public.lab_results (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.lab_requests(id),
  patient_id uuid not null references public.patients(id),
  lab_id uuid not null references public.labs(id),
  value text not null, unit text, reference_range text, report_path text,
  issued_at timestamptz default now());
create table public.shares (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id),
  token text not null unique default encode(gen_random_bytes(18),'hex'),
  expires_at timestamptz not null, revoked_at timestamptz, created_at timestamptz default now());
create table public.access_log (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid references public.patients(id), share_id uuid references public.shares(id),
  actor text not null, action text not null, created_at timestamptz default now());
create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid, action text not null, entity text, entity_id uuid, created_at timestamptz default now());
