-- Phase 7 Capture Guard forensic events extension.
-- Adds 'capture_detected' and 'capture_suspected' to allowable forensic event types
-- while preserving existing event types and constraints.

alter table public.forensic_events
    drop constraint if exists forensic_events_event_type_check;

alter table public.forensic_events
    add constraint forensic_events_event_type_check check (event_type in (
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
        'capture_detected',
        'capture_suspected',
        'copy_revoked',
        'asset_killed'
    ));
