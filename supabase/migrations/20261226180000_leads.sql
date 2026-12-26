-- Leads (prospek): people asking a workshop for a price, before there is a quotation or a job.
-- They arrive from the workshop's public enquiry form (/w/<slug>/tanya) or are typed in by the owner.
-- Owner-only, like quotations: workers and the public cannot read them.
-- Run in the SQL Editor before publishing the page. Safe to run twice.

CREATE TABLE IF NOT EXISTS public.leads (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id  uuid NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
  name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  phone        text NOT NULL CHECK (char_length(phone) BETWEEN 8 AND 25),
  car          text CHECK (char_length(car) <= 80),
  message      text CHECK (char_length(message) <= 1000),
  source       text NOT NULL DEFAULT 'other'
               CHECK (source IN ('page', 'instagram', 'tiktok', 'facebook', 'google', 'whatsapp', 'other')),
  -- "Quoted" is not stored: it follows from quotation_id and that quotation's own status.
  status       text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'won', 'lost')),
  quotation_id uuid REFERENCES public.quotations(id) ON DELETE SET NULL,
  contacted_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS leads_workshop_created_idx ON public.leads (workshop_id, created_at DESC);

ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "leads_owner_all" ON public.leads;
CREATE POLICY "leads_owner_all" ON public.leads FOR ALL TO authenticated
  USING      (workshop_id IN (SELECT id FROM public.workshops WHERE owner_id = (SELECT auth.uid())))
  WITH CHECK (workshop_id IN (SELECT id FROM public.workshops WHERE owner_id = (SELECT auth.uid())));
REVOKE ALL ON public.leads FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.leads TO authenticated;
GRANT ALL ON public.leads TO service_role;

-- The enquiry form. Anyone can call it, so it checks everything, says nothing about what is
-- stored, and has limits: 3 enquiries a day per phone number and 30 an hour per workshop.
CREATE OR REPLACE FUNCTION public.submit_lead(
  p_slug text, p_name text, p_phone text, p_car text DEFAULT NULL, p_message text DEFAULT NULL, p_source text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_workshop uuid;
  v_name   text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_phone  text := btrim(coalesce(p_phone, ''));
  v_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_car    text := nullif(btrim(coalesce(p_car, '')), '');
  v_msg    text := nullif(btrim(coalesce(p_message, '')), '');
BEGIN
  IF char_length(v_name) NOT BETWEEN 1 AND 80 OR char_length(v_digits) NOT BETWEEN 8 AND 15
     OR char_length(v_phone) > 25 OR char_length(v_car) > 80 OR char_length(v_msg) > 1000 THEN
    RETURN 'invalid';
  END IF;
  SELECT id INTO v_workshop FROM public.workshops WHERE slug = p_slug;
  IF v_workshop IS NULL THEN RETURN 'invalid'; END IF;

  -- One at a time per workshop, or many calls at once would all pass the limits below.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_workshop::text, 0));
  IF (SELECT count(*) FROM public.leads
      WHERE workshop_id = v_workshop AND created_at > now() - interval '1 hour') >= 30
     OR (SELECT count(*) FROM public.leads
         WHERE workshop_id = v_workshop AND created_at > now() - interval '1 day'
           AND right(regexp_replace(phone, '\D', '', 'g'), 8) = right(v_digits, 8)) >= 3 THEN
    RETURN 'busy';
  END IF;

  INSERT INTO public.leads (workshop_id, name, phone, car, message, source)
  VALUES (v_workshop, v_name, v_phone, v_car, v_msg,
          CASE WHEN p_source IN ('instagram', 'tiktok', 'facebook', 'google', 'whatsapp') THEN p_source ELSE 'page' END);
  RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.submit_lead(text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_lead(text, text, text, text, text, text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
