-- Backend-only message access. Safe to repeat. No message data is changed.
BEGIN;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.messages FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS "public_can_insert_messages" ON public.messages;
DROP POLICY IF EXISTS "admin_can_select_messages" ON public.messages;
DROP POLICY IF EXISTS "admin_can_update_messages" ON public.messages;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.messages TO service_role;
COMMIT;
