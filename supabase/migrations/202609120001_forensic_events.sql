-- Phase 6 forensic evidence ledger.
-- Apply in the Supabase SQL editor or migration runner before enabling
-- dashboard investigation queries. This table contains metadata only;
-- never store video, segment keys, transport keys, or session tokens here.

create table if not exists public.forensic_events (
    id uuid primary key default gen_random_uuid(),
    asset_id uuid not null references public.assets(id) on delete cascade,
    session_id uuid references public.sessions(id) on delete set null,
    copy_id text,
    event_type text not null check (event_type in (
        'unlock_attempt',
        'unlock_allowed',
        'unlock_denied',
        'session_started',
        'session_heartbeat',
        'session_ended',
        'segment_requested',
        'watermark_issued',
        'watermark_verified',
        'suspicious_behavior',
        'copy_revoked',
        'asset_killed'
    )),
    event_time timestamptz not null default now(),
    risk_score smallint check (risk_score between 0 and 100),
    metadata_json jsonb not null default '{}'::jsonb,
    constraint forensic_events_metadata_size check (octet_length(metadata_json::text) <= 4096)
);

create index if not exists forensic_events_asset_time_idx
    on public.forensic_events (asset_id, event_time desc);
create index if not exists forensic_events_copy_time_idx
    on public.forensic_events (copy_id, event_time desc)
    where copy_id is not null;
create index if not exists forensic_events_session_time_idx
    on public.forensic_events (session_id, event_time desc)
    where session_id is not null;

alter table public.forensic_events enable row level security;

-- Service-role API writes bypass RLS. Do not create an anonymous read policy:
-- owners must be authenticated and authorized before dashboard exposure.
