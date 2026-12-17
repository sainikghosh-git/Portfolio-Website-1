-- ============================================================
-- Supabase: Contact Messages Table
-- Run this in: Supabase Dashboard → SQL Editor → New Query
-- ============================================================

-- Enable the UUID extension (already on by default in Supabase)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ──────────────────────────────────────────────────────────────
-- Table: messages
-- Stores every contact form submission from the portfolio site.
-- ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.messages (
  id          UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW(),

  -- Form fields
  name        TEXT          NOT NULL CHECK (char_length(name)    BETWEEN 2 AND 80),
  email       TEXT          NOT NULL CHECK (char_length(email)   BETWEEN 5 AND 254),
  subject     TEXT                   CHECK (char_length(subject) <= 120),
  message     TEXT          NOT NULL CHECK (char_length(message) BETWEEN 10 AND 2000),

  -- Server-added metadata (may be NULL if behind certain proxies)
  ip          INET,
  user_agent  TEXT          CHECK (char_length(user_agent) <= 512),

  -- Admin workflow
  read        BOOLEAN       NOT NULL DEFAULT FALSE,
  archived    BOOLEAN       NOT NULL DEFAULT FALSE,
  replied_at  TIMESTAMPTZ,
  notes       TEXT          -- private admin notes, never shown to sender
);

-- ──────────────────────────────────────────────────────────────
-- Indexes
-- ──────────────────────────────────────────────────────────────

-- Admin inbox: show newest unread first
CREATE INDEX IF NOT EXISTS messages_created_at_idx ON public.messages (created_at DESC);

-- Quick filter: unread messages only
CREATE INDEX IF NOT EXISTS messages_read_idx       ON public.messages (read)       WHERE read = FALSE;

-- Quick filter: non-archived only
CREATE INDEX IF NOT EXISTS messages_archived_idx   ON public.messages (archived)   WHERE archived = FALSE;

-- ──────────────────────────────────────────────────────────────
-- Row Level Security (RLS)
-- ──────────────────────────────────────────────────────────────

-- Backend-only message access. Safe to repeat. No message data is changed.
BEGIN;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.messages FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS "public_can_insert_messages" ON public.messages;
DROP POLICY IF EXISTS "admin_can_select_messages" ON public.messages;
DROP POLICY IF EXISTS "admin_can_update_messages" ON public.messages;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.messages TO service_role;
COMMIT;
