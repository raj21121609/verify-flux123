-- VerifyFlux GeoTrace: additive geolocation columns on public.sessions.
-- Safe to run on existing databases; legacy session rows with NULL geo fields
-- continue working without modification.

alter table public.sessions
    add column if not exists city text,
    add column if not exists region text,
    add column if not exists country text,
    add column if not exists latitude double precision,
    add column if not exists longitude double precision,
    add column if not exists geo_updated_at timestamptz;

create index if not exists sessions_viewer_ip_geo_idx
    on public.sessions (viewer_ip, geo_updated_at desc)
    where geo_updated_at is not null;

create index if not exists sessions_asset_last_seen_idx
    on public.sessions (asset_id, last_seen desc);
