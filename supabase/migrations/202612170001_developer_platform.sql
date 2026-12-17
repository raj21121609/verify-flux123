-- VerifyFlux Developer Platform & Multi-Tenant Architecture Migration
-- Backward-compatible with existing single-user assets (owner_email) and sessions.

create table if not exists public.organizations (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    owner_email text not null,
    slug text not null unique,
    created_at timestamptz not null default now()
);

create index if not exists organizations_owner_email_idx
    on public.organizations (owner_email);

create table if not exists public.organization_members (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    email text not null,
    role text not null check (role in ('owner', 'admin', 'developer')),
    created_at timestamptz not null default now(),
    unique (organization_id, email)
);

create table if not exists public.api_keys (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    name text not null default 'Default Key',
    environment text not null check (environment in ('live', 'test')),
    key_type text not null check (key_type in ('publishable', 'secret')),
    key_prefix text not null,
    key_hash text not null unique,
    last_used_at timestamptz,
    revoked_at timestamptz,
    created_at timestamptz not null default now()
);

create index if not exists api_keys_org_env_idx
    on public.api_keys (organization_id, environment, key_type)
    where revoked_at is null;

alter table public.assets
    add column if not exists organization_id uuid references public.organizations(id) on delete set null,
    add column if not exists storage_url text,
    add column if not exists updated_at timestamptz default now();

create index if not exists assets_org_idx
    on public.assets (organization_id, created_at desc)
    where organization_id is not null;

create table if not exists public.playback_authorizations (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    asset_id uuid not null references public.assets(id) on delete cascade,
    external_user_id text not null,
    token_jti text not null unique,
    allowed_origin text,
    expires_at timestamptz not null,
    used_at timestamptz,
    revoked_at timestamptz,
    metadata_json jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create index if not exists playback_auth_org_asset_idx
    on public.playback_authorizations (organization_id, asset_id, created_at desc);

create table if not exists public.webhook_endpoints (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    url text not null,
    signing_secret text not null,
    events text[] not null default array['playback.started', 'playback.revoked', 'security.capture_detected', 'forensic.watermark_verified'],
    active boolean not null default true,
    created_at timestamptz not null default now()
);

create index if not exists webhook_endpoints_org_idx
    on public.webhook_endpoints (organization_id)
    where active = true;

create table if not exists public.webhook_deliveries (
    id uuid primary key default gen_random_uuid(),
    webhook_id uuid not null references public.webhook_endpoints(id) on delete cascade,
    organization_id uuid not null references public.organizations(id) on delete cascade,
    event_id text not null,
    event_type text not null,
    payload_json jsonb not null default '{}'::jsonb,
    status text not null check (status in ('pending', 'delivered', 'failed')),
    http_status integer,
    attempts integer not null default 0,
    last_error text,
    delivered_at timestamptz,
    created_at timestamptz not null default now(),
    unique (webhook_id, event_id)
);

create index if not exists webhook_deliveries_org_time_idx
    on public.webhook_deliveries (organization_id, created_at desc);

create table if not exists public.api_request_logs (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    request_id text not null,
    method text not null,
    path text not null,
    status_code integer not null,
    key_prefix text,
    environment text,
    rate_limit_remaining integer,
    duration_ms integer,
    error_message text,
    created_at timestamptz not null default now()
);

create index if not exists api_request_logs_org_time_idx
    on public.api_request_logs (organization_id, created_at desc);

create table if not exists public.usage_records (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    period_month text not null,
    sessions_count integer not null default 0,
    api_requests_count integer not null default 0,
    forensic_verifications_count integer not null default 0,
    updated_at timestamptz not null default now(),
    unique (organization_id, period_month)
);

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.api_keys enable row level security;
alter table public.playback_authorizations enable row level security;
alter table public.webhook_endpoints enable row level security;
alter table public.webhook_deliveries enable row level security;
alter table public.api_request_logs enable row level security;
alter table public.usage_records enable row level security;
