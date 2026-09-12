# Verify Flux Forensic Model

Status: Phase 0 design specification  
Scope: forensic attribution around the existing DRM system  
Security principle: forensic data must never become a decryption credential

## 1. Objectives

The forensic layer should help an asset owner answer:

- Which authorized playback copy was used?
- Which viewer session and access context were associated with that copy?
- When and where was the copy accessed?
- Does a recovered watermark or suspicious activity correlate with a known session?
- Which copy can be revoked without disabling every viewer of the asset?

It must provide evidence and confidence, not claim that a browser fingerprint proves a person's real-world identity.

## 2. Security boundary

The DRM path remains authoritative for playback:

```text
asset secret -> transport key -> encrypted segment-key blob -> decrypted playback
```

The forensic path is separate:

```text
viewer/access context -> playback session -> copy ID -> events/watermark -> investigation
```

Forensic values must satisfy all of the following:

- They do not unlock an asset.
- They do not derive or replace the transport key.
- They do not contain raw segment keys or private keys.
- They do not require uploading the unencrypted source video.
- They may be deleted or rotated without invalidating the asset's cryptographic design.
- They are treated as evidence with confidence, not as absolute identity proof.

## 3. Core concepts

### Asset

An encrypted video protected by Verify Flux. Existing `assets.id` remains the canonical asset identifier.

### Viewer identity

An optional known identity supplied by an authenticated customer, organization, or access provider. This is the strongest attribution signal and should be distinct from a browser fingerprint.

### Playback session

One authorized viewing instance. A session is created after successful authorization and receives a server-generated ID. It records lifecycle and playback activity but is not itself a decryption secret.

### Copy

An opaque, server-issued identifier representing a viewer-specific playback issuance. A copy can be revoked independently from the whole asset in a later phase.

### Fingerprint

A privacy-conscious, probabilistic correlation value derived from request and browser signals. It is supporting evidence only and must not be presented as a person's identity.

### Forensic event

An append-only record of an authorization, session, playback, security, or investigation action.

## 4. Proposed event taxonomy

| Event | Created by | Purpose |
|---|---|---|
| `unlock_attempt` | `/api/unlock` | Record allowed and denied authorization attempts |
| `unlock_allowed` | `/api/unlock` | Tie successful authorization to a session/copy |
| `unlock_denied` | `/api/unlock` | Investigate invalid, expired, killed, or unauthorized access |
| `session_started` | checkpoint flow | Record playback start |
| `session_heartbeat` | checkpoint flow | Record active playback and playhead progress |
| `session_ended` | player/server | Close a session when detectable |
| `segment_requested` | playback telemetry | Optional later signal for request behavior |
| `watermark_issued` | authorization flow | Record the copy/watermark association |
| `watermark_verified` | forensic scan | Record a recovered watermark and confidence |
| `suspicious_behavior` | rules engine | Record explainable anomaly findings |
| `copy_revoked` | owner/dashboard | Record copy-level revocation |
| `asset_killed` | owner/dashboard | Record whole-asset deactivation |

Each event should contain a stable event ID, asset ID, event type, event time, and a JSON metadata payload. Sensitive fields should be minimized and protected separately.

## 5. Initial data model

These are logical records for a future Supabase migration; this phase does not create tables yet.

### `playback_copies`

- `id`
- `asset_id`
- `viewer_identity_id` nullable
- `copy_code_hash`
- `watermark_id_hash`
- `status` (`active`, `revoked`, `expired`)
- `issued_at`
- `expires_at` nullable
- `revoked_at` nullable
- `metadata_json`

### `playback_sessions`

- `id`
- `asset_id`
- `copy_id` nullable during migration
- `viewer_identity_id` nullable
- `fingerprint_id` nullable
- `started_at`
- `last_seen`
- `ended_at` nullable
- `checkpoint`
- `last_segment` nullable
- `status`

### `forensic_events`

- `id`
- `asset_id`
- `session_id` nullable
- `copy_id` nullable
- `event_type`
- `event_time`
- `ip_hash` nullable
- `user_agent_hash` nullable
- `origin` nullable
- `viewer_url` nullable
- `segment_number` nullable
- `playback_time` nullable
- `risk_score` nullable
- `metadata_json`

### `viewer_fingerprints`

- `id`
- `fingerprint_hash`
- `signal_version`
- `first_seen_at`
- `last_seen_at`
- `confidence` nullable

Raw IP and raw user-agent retention should be avoided unless a deliberate compliance decision requires them.

## 6. Attribution confidence

The dashboard should distinguish evidence strength:

- **High:** verified watermark maps to a unique copy ID and an authenticated viewer identity.
- **Medium:** verified watermark maps to a unique copy ID but the viewer identity is unknown.
- **Low:** session, IP, URL, or browser signals correlate with activity but no watermark was recovered.
- **Unknown:** evidence is incomplete or conflicting.

The UI must show the evidence behind a conclusion rather than displaying an unqualified “user did it” label.

## 7. Retention and privacy defaults

Recommended defaults:

- Detailed playback events: 30 days.
- Aggregated asset security summaries: 12 months.
- Revocation and watermark verification records: retain while the asset exists, subject to owner deletion.
- Raw IP addresses: do not store by default; store a keyed hash or coarse representation.
- Browser fingerprints: rotate when the signal version changes and never use as a permanent person identifier.

Owners should be able to delete forensic records independently from encrypted assets, subject to any contractual or legal retention requirement.

## 8. Required invariants before implementation

Every later phase must preserve these checks:

1. No raw video is uploaded for forensic processing.
2. No segment key is sent to forensic endpoints.
3. A copy ID or watermark ID cannot authorize `/api/unlock`.
4. Checkpoint and event writes require a valid server-issued session/token.
5. Dashboard queries enforce authenticated asset ownership server-side.
6. Kill switch behavior remains unchanged or becomes stricter.
7. Forensic failures must fail closed for attribution but must not silently weaken DRM authorization.
8. Event payloads are size-limited and validated to prevent log/storage abuse.

## 9. Phase 0 exit criteria

Phase 0 is complete when:

- The event taxonomy is accepted.
- The distinction between identity, session, copy, fingerprint, and watermark is preserved in implementation.
- Retention/privacy defaults are agreed.
- The DRM invariants above are treated as release gates.
- Phase 1 can begin with authenticated playback/session tokens and server-side authorization checks.

## 10. Phase 6 event ledger

The Phase 6 migration is available at
`supabase/migrations/202609120001_forensic_events.sql`. Apply it through the
Supabase SQL editor or the project's migration runner before enabling forensic
event collection in production.

The current server integration records session starts, heartbeat activity,
watermark issuance, and successfully verified watermark envelopes. Event writes
are best-effort: a forensic storage failure is logged but cannot block DRM
playback, kill-switch behavior, or asset decryption.

## 11. Phase 7 anomaly rules

Phase 7 uses deterministic rules so each alert can be explained and audited.
The initial rules are:

- `rapid_sessions_same_network`: three or more sessions for one asset from the
  same IP within ten minutes; risk score 55.
- `repeated_watermark_verification`: five or more verified scans for one copy
  in seven days; risk score 35.

These records are advisory evidence only. They do not identify a person, block
playback, revoke a copy, or alter the DRM trust path.

## 12. Production activation checklist

Before deploying the owner-facing forensic controls:

1. Set `FIREBASE_PROJECT_ID` in the Vercel/server environment. Owner APIs fail
   closed until Firebase ID tokens can be verified.
2. Apply `supabase/migrations/202609120001_forensic_events.sql`.
3. Apply `supabase/migrations/202609120002_revoked_copies.sql`.
4. Ensure every production owner uses Firebase authentication; local development
   sessions intentionally cannot call owner-only APIs.

After activation, dashboard asset queries, forensic timelines, copy revocation,
asset creation, and global kill requests require a verified Firebase ID token.
