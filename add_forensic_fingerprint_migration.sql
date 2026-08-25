-- Migration to add forensic_fingerprint to sessions table
-- Run this in your Supabase SQL editor

ALTER TABLE sessions
ADD COLUMN IF NOT EXISTS forensic_fingerprint text;
