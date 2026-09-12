-- Copy-level revocation ledger. A revoked copy is checked during authenticated
-- playback heartbeats and cannot be used as a DRM credential.

create table if not exists public.revoked_copies (
    asset_id uuid not null references public.assets(id) on delete cascade,
    copy_id text not null,
    revoked_at timestamptz not null default now(),
    reason text not null default '',
    primary key (asset_id, copy_id),
    constraint revoked_copies_reason_size check (octet_length(reason) <= 512)
);

alter table public.revoked_copies enable row level security;

-- Service-role API writes and reads this table. Do not grant anonymous access.
