-- WhatsApp chats inside the CRM. Every workshop's number is connected to Digital Depot's one YCloud account.
-- Nothing is received or sent until the owner connects a number on the Chats page.
-- Run in the SQL Editor. Safe to run twice.

-- Which WhatsApp account the workshop scanned, and when it last asked to connect. Kept in workshop_secrets
-- (RLS on, no policies: edge functions only), so nobody can point their workshop at someone else's account.
ALTER TABLE public.workshop_secrets
  ADD COLUMN IF NOT EXISTS ycloud_waba_id  text,
  ADD COLUMN IF NOT EXISTS ycloud_asked_at timestamptz;

-- One row: the address YCloud delivers to, and the secret that proves a delivery is theirs.
CREATE TABLE IF NOT EXISTS public.whatsapp_account (
  id             boolean PRIMARY KEY DEFAULT true CHECK (id),
  webhook_id     text NOT NULL,
  webhook_secret text NOT NULL
);

-- A row here = switched on. Deleting it (disconnect) removes our copy of the chats too.
CREATE TABLE IF NOT EXISTS public.whatsapp_connections (
  workshop_id  uuid PRIMARY KEY REFERENCES public.workshops(id) ON DELETE CASCADE,
  phone        text NOT NULL UNIQUE,                -- digits only, 60123456789; says whose message it is
  name         text,
  connected_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_chats (
  workshop_id uuid NOT NULL REFERENCES public.whatsapp_connections(workshop_id) ON DELETE CASCADE,
  phone       text NOT NULL,
  name        text,
  hidden      boolean NOT NULL DEFAULT false,       -- "not a customer": nothing from them is kept any more
  unread      integer NOT NULL DEFAULT 0,
  last_text   text,
  last_kind   text,
  last_at     timestamptz NOT NULL,
  last_in_at  timestamptz,                          -- replies are allowed for 24 hours from here
  PRIMARY KEY (workshop_id, phone)
);

CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  workshop_id uuid NOT NULL,
  id          text NOT NULL,                        -- WhatsApp's id, or ours for replies sent from here
  phone       text NOT NULL,
  from_me     boolean NOT NULL,
  via         text NOT NULL CHECK (via IN ('crm', 'phone', 'customer')),
  kind        text NOT NULL,
  body        text,
  media_url   text,                                 -- a link at YCloud (about 7 days); the file is never copied
  media_type  text,
  status      text,
  sent_at     timestamptz NOT NULL,
  PRIMARY KEY (workshop_id, id),
  FOREIGN KEY (workshop_id, phone) REFERENCES public.whatsapp_chats(workshop_id, phone) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS whatsapp_messages_chat ON public.whatsapp_messages (workshop_id, phone, sent_at DESC);

-- The free replies belong to the WhatsApp number, so they are counted apart from the chats: disconnecting
-- or hiding someone never brings them back. No message text and no customer's number in here.
CREATE TABLE IF NOT EXISTS public.whatsapp_replies (
  phone   text NOT NULL,                            -- the workshop's number, as in whatsapp_connections
  id      text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  charged boolean NOT NULL DEFAULT false,           -- YCloud reported it as not free
  PRIMARY KEY (phone, id)
);

-- Owners read their own chats, and may only mark them read (or hide one, through whatsapp_hide). Workers and the
-- public see nothing; everything else is written by the edge function.
ALTER TABLE public.whatsapp_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_chats       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_messages    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_replies     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_account     ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.whatsapp_account, public.whatsapp_connections, public.whatsapp_chats, public.whatsapp_messages, public.whatsapp_replies FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.whatsapp_connections, public.whatsapp_chats TO authenticated;
GRANT SELECT (workshop_id, id, phone, from_me, via, kind, body, media_type, status, sent_at) ON public.whatsapp_messages TO authenticated;
GRANT UPDATE (unread) ON public.whatsapp_chats TO authenticated;
GRANT ALL ON public.whatsapp_account, public.whatsapp_connections, public.whatsapp_chats, public.whatsapp_messages, public.whatsapp_replies TO service_role;

DROP POLICY IF EXISTS "owner reads connection" ON public.whatsapp_connections;
CREATE POLICY "owner reads connection" ON public.whatsapp_connections FOR SELECT TO authenticated
  USING (workshop_id IN (SELECT id FROM public.workshops WHERE owner_id = (SELECT auth.uid())));
DROP POLICY IF EXISTS "owner reads chats" ON public.whatsapp_chats;
CREATE POLICY "owner reads chats" ON public.whatsapp_chats FOR SELECT TO authenticated
  USING (workshop_id IN (SELECT id FROM public.workshops WHERE owner_id = (SELECT auth.uid())));
DROP POLICY IF EXISTS "owner marks chats" ON public.whatsapp_chats;
CREATE POLICY "owner marks chats" ON public.whatsapp_chats FOR UPDATE TO authenticated
  USING      (workshop_id IN (SELECT id FROM public.workshops WHERE owner_id = (SELECT auth.uid())))
  WITH CHECK (workshop_id IN (SELECT id FROM public.workshops WHERE owner_id = (SELECT auth.uid())));
DROP POLICY IF EXISTS "owner reads messages" ON public.whatsapp_messages;
CREATE POLICY "owner reads messages" ON public.whatsapp_messages FOR SELECT TO authenticated
  USING (workshop_id IN (SELECT id FROM public.workshops WHERE owner_id = (SELECT auth.uid())));

-- 012-345 6789, +60 12-345 6789 and 60123456789 are one person (same rule as track_jobs).
CREATE OR REPLACE FUNCTION public.phone_key(p text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$ SELECT regexp_replace(regexp_replace(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '^60', ''), '^0+', '') $$;

-- Is this number already someone the workshop has written down?
CREATE OR REPLACE FUNCTION public.whatsapp_known(ws uuid, p text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT length(public.phone_key(p)) >= 8 AND (
       EXISTS (SELECT 1 FROM public.jobs j       WHERE j.workshop_id = ws AND public.phone_key(j.phone) = public.phone_key(p))
    OR EXISTS (SELECT 1 FROM public.quotations q WHERE q.workshop_id = ws AND public.phone_key(q.customer_phone) = public.phone_key(p)))
$$;

-- Free replies the connected number has used this month; all of them once YCloud charges for one. Meta does
-- not say in which time zone the month starts, so count from both Malaysia's and California's first of the
-- month and trust the higher number.
CREATE OR REPLACE FUNCTION public.whatsapp_used(ws uuid) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT CASE WHEN auth.uid() IS NULL OR EXISTS (SELECT 1 FROM public.workshops w WHERE w.id = ws AND w.owner_id = auth.uid()) THEN (
    SELECT greatest(
      count(*) FILTER (WHERE r.sent_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Kuala_Lumpur') AT TIME ZONE 'Asia/Kuala_Lumpur'),
      count(*) FILTER (WHERE r.sent_at >= date_trunc('month', now() AT TIME ZONE 'America/Los_Angeles') AT TIME ZONE 'America/Los_Angeles'),
      CASE WHEN bool_or(r.charged AND r.sent_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Kuala_Lumpur') AT TIME ZONE 'Asia/Kuala_Lumpur') THEN 1000 END)::int
    FROM public.whatsapp_replies r JOIN public.whatsapp_connections c ON c.phone = r.phone
    WHERE c.workshop_id = ws)
  END
$$;

-- One message in, or one the owner sent from the phone. Everyone's chat is shown, like WhatsApp Web.
-- Someone who never became a customer is forgotten after 35 quiet days.
CREATE OR REPLACE FUNCTION public.whatsapp_receive(
  p_ws uuid, p_id text, p_phone text, p_name text, p_from_me boolean,
  p_kind text, p_body text, p_media_url text, p_media_type text, p_sent_at timestamptz
) RETURNS void
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.whatsapp_connections WHERE workshop_id = p_ws) THEN RETURN; END IF;
  DELETE FROM public.whatsapp_replies WHERE sent_at < now() - interval '35 days'; -- longer than any month
  DELETE FROM public.whatsapp_chats c
   WHERE c.workshop_id = p_ws AND NOT c.hidden AND c.last_at < now() - interval '35 days'
     AND public.phone_key(c.phone) NOT IN (
       SELECT public.phone_key(j.phone) FROM public.jobs j WHERE j.workshop_id = p_ws
       UNION SELECT public.phone_key(q.customer_phone) FROM public.quotations q WHERE q.workshop_id = p_ws);

  -- Hidden as "not a customer": keep nothing, unless they have been written down since.
  IF EXISTS (SELECT 1 FROM public.whatsapp_chats WHERE workshop_id = p_ws AND phone = p_phone AND hidden)
     AND NOT public.whatsapp_known(p_ws, p_phone) THEN RETURN; END IF;
  -- Delivered twice: already counted.
  IF EXISTS (SELECT 1 FROM public.whatsapp_messages WHERE workshop_id = p_ws AND id = p_id) THEN RETURN; END IF;

  INSERT INTO public.whatsapp_chats AS c (workshop_id, phone, name, unread, last_text, last_kind, last_at, last_in_at)
  VALUES (p_ws, p_phone, nullif(p_name, ''), CASE WHEN p_from_me THEN 0 ELSE 1 END, left(p_body, 200), p_kind,
          p_sent_at, CASE WHEN NOT p_from_me THEN p_sent_at END)
  ON CONFLICT (workshop_id, phone) DO UPDATE SET
    hidden     = false,
    name       = coalesce(EXCLUDED.name, c.name),
    unread     = CASE WHEN p_from_me THEN 0 ELSE c.unread + 1 END,
    last_text  = CASE WHEN EXCLUDED.last_at >= c.last_at THEN EXCLUDED.last_text ELSE c.last_text END,
    last_kind  = CASE WHEN EXCLUDED.last_at >= c.last_at THEN EXCLUDED.last_kind ELSE c.last_kind END,
    last_at    = greatest(c.last_at, EXCLUDED.last_at),
    last_in_at = greatest(c.last_in_at, EXCLUDED.last_in_at);

  INSERT INTO public.whatsapp_messages (workshop_id, id, phone, from_me, via, kind, body, media_url, media_type, status, sent_at)
  VALUES (p_ws, p_id, p_phone, p_from_me, CASE WHEN p_from_me THEN 'phone' ELSE 'customer' END,
          p_kind, left(p_body, 4096), p_media_url, p_media_type, CASE WHEN p_from_me THEN 'sent' END, p_sent_at)
  ON CONFLICT DO NOTHING;
END $$;

-- "Not a customer": our copy goes and only the number stays, so it can be ignored from now on.
CREATE OR REPLACE FUNCTION public.whatsapp_hide(ws uuid, p text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.workshops w WHERE w.id = ws AND w.owner_id = auth.uid()) THEN RETURN false; END IF;
  DELETE FROM public.whatsapp_messages WHERE workshop_id = ws AND phone = p;
  UPDATE public.whatsapp_chats SET hidden = true, name = NULL, unread = 0, last_text = NULL, last_kind = NULL, last_in_at = NULL
   WHERE workshop_id = ws AND phone = p;
  RETURN FOUND;
END $$;

-- Books one reply before it is sent, so two clicks at once can never pass the free limit.
-- Returns 'ok', or why it must go from the owner's own WhatsApp instead.
CREATE OR REPLACE FUNCTION public.whatsapp_book(p_ws uuid, p_id text, p_phone text, p_body text) RETURNS text
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE con public.whatsapp_connections; chat public.whatsapp_chats;
BEGIN
  SELECT * INTO con FROM public.whatsapp_connections WHERE workshop_id = p_ws FOR UPDATE;
  IF NOT FOUND THEN RETURN 'off'; END IF;
  IF EXISTS (SELECT 1 FROM public.whatsapp_replies WHERE phone = con.phone AND id = p_id)
     OR EXISTS (SELECT 1 FROM public.whatsapp_messages WHERE workshop_id = p_ws AND id = p_id) THEN RETURN 'duplicate'; END IF;
  -- Plan ended (same rule as planStatus in src/lib/plan.js): chats can still be read.
  IF EXISTS (SELECT 1 FROM public.workshops w WHERE w.id = p_ws AND w.trial_ends_at <= now()
             AND coalesce(w.paid_until, '-infinity') <= now()) THEN RETURN 'plan'; END IF;
  SELECT * INTO chat FROM public.whatsapp_chats WHERE workshop_id = p_ws AND phone = p_phone;
  IF NOT FOUND OR chat.hidden THEN RETURN 'unknown'; END IF;
  -- Five minutes early, so a reply is never refused on the way.
  IF coalesce(chat.last_in_at, '-infinity') < now() - interval '23 hours 55 minutes' THEN RETURN 'closed'; END IF;
  IF public.whatsapp_used(p_ws) >= 1000 THEN RETURN 'limit'; END IF;
  INSERT INTO public.whatsapp_replies (phone, id) VALUES (con.phone, p_id);
  INSERT INTO public.whatsapp_messages (workshop_id, id, phone, from_me, via, kind, body, status, sent_at)
  VALUES (p_ws, p_id, p_phone, true, 'crm', 'text', p_body, 'sending', now());
  UPDATE public.whatsapp_chats SET unread = 0, last_text = left(p_body, 200), last_kind = 'text', last_at = now()
   WHERE workshop_id = p_ws AND phone = p_phone;
  RETURN 'ok';
END $$;

-- Ticks only ever move forward, however late or often YCloud reports them.
CREATE OR REPLACE FUNCTION public.whatsapp_status(p_ws uuid, p_id text, p_status text, p_charged boolean) RETURNS void
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  steps text[] := ARRAY['sending', 'accepted', 'sent', 'delivered', 'read', 'failed'];
  ours  text   := (SELECT phone FROM public.whatsapp_connections WHERE workshop_id = p_ws);
BEGIN
  UPDATE public.whatsapp_messages SET status = p_status
   WHERE workshop_id = p_ws AND id = p_id AND via = 'crm'
     AND array_position(steps, p_status) > array_position(steps, status)
     AND NOT (p_status = 'failed' AND status IN ('delivered', 'read'));
  IF FOUND AND p_status = 'failed' THEN DELETE FROM public.whatsapp_replies WHERE phone = ours AND id = p_id; END IF;
  IF p_charged AND ours IS NOT NULL THEN
    INSERT INTO public.whatsapp_replies (phone, id, charged) VALUES (ours, p_id, true)
    ON CONFLICT (phone, id) DO UPDATE SET charged = true, sent_at = now();
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.whatsapp_known(uuid, text), public.whatsapp_used(uuid), public.whatsapp_hide(uuid, text),
  public.whatsapp_book(uuid, text, text, text),
  public.whatsapp_status(uuid, text, text, boolean),
  public.whatsapp_receive(uuid, text, text, text, boolean, text, text, text, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_used(uuid), public.whatsapp_hide(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.phone_key(text), public.whatsapp_known(uuid, text), public.whatsapp_used(uuid), public.whatsapp_book(uuid, text, text, text),
  public.whatsapp_status(uuid, text, text, boolean),
  public.whatsapp_receive(uuid, text, text, text, boolean, text, text, text, text, timestamptz) TO service_role;

NOTIFY pgrst, 'reload schema';
