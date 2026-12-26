-- 1. A real warranty date on each job. Workshops were typing it into the notes.
--    The app shows the field only once this column exists.
ALTER TABLE public.jobs ADD COLUMN IF NOT EXISTS warranty_until date;

-- 2. Reports sent from the app's "report a problem" form. Until now the form only opened
--    the phone's email app, so a report was lost unless the user pressed send there too.
--    Read them in the Supabase dashboard: Table Editor > feedback. App users can add a
--    report but cannot read any, and the sender and time are set by the database.
CREATE TABLE IF NOT EXISTS public.feedback (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workshop   text CHECK (char_length(workshop) <= 200),
  name       text CHECK (char_length(name) <= 100),
  message    text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 4000),
  page       text CHECK (char_length(page) <= 200),
  user_id    uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE
);
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "feedback_add_own" ON public.feedback;
CREATE POLICY "feedback_add_own" ON public.feedback FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

REVOKE ALL ON public.feedback FROM PUBLIC, anon, authenticated;
GRANT INSERT (workshop, name, message, page) ON public.feedback TO authenticated;
GRANT ALL ON public.feedback TO service_role;
