-- PlantGuard incident history. Run once in the Supabase SQL editor.
--
-- Only the server touches this table, using the project's secret key, which
-- bypasses row level security. Row level security is on with no policies, so
-- the public (anon) and signed-in roles can neither read nor write anything.

create table if not exists public.incident_reports (
  id             uuid primary key,
  created_at     timestamptz not null default now(),
  -- Summary columns, so the history list does not have to load full reports.
  top_cause      text,
  top_score      numeric,
  degraded       boolean not null default false,
  critical_count integer not null default 0,
  verified_count integer not null default 0,
  rejected_count integer not null default 0,
  -- The complete validated incident report.
  report         jsonb not null
);

create index if not exists incident_reports_created_at_idx
  on public.incident_reports (created_at desc);

alter table public.incident_reports enable row level security;

revoke all on table public.incident_reports from anon, authenticated;
