-- Customer emails when a job moves to a new stage, made safe. Run in the SQL Editor after
-- the new notify-customer function is live. Safe to run twice.
--
-- The old trigger carried a Supabase key and the function trusted whatever it was sent.
-- Now the trigger sends only the job's id, with no key, and the function looks the rest up.

-- One row per job and stage: a customer is never emailed twice about the same stage, however
-- often the function is called. Only the server reads or writes it.
CREATE TABLE IF NOT EXISTS public.job_emails (
  job_id  uuid        NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  stage   text        NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (job_id, stage)
);
ALTER TABLE public.job_emails ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.job_emails FROM anon, authenticated;
GRANT ALL ON public.job_emails TO service_role;

CREATE OR REPLACE FUNCTION public.notify_customer_email() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM net.http_post(
    url := 'https://nociphzezdjzumznesya.supabase.co/functions/v1/notify-customer',
    body := jsonb_build_object('job_id', NEW.id));
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- An email must never stop a workshop from moving a job.
  RAISE WARNING 'Customer email not queued: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_customer_email() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS "job-stage-notify" ON public.jobs;
CREATE TRIGGER "job-stage-notify" AFTER UPDATE OF stage ON public.jobs
  FOR EACH ROW WHEN (NEW.stage IS DISTINCT FROM OLD.stage AND NEW.customer_email IS NOT NULL)
  EXECUTE FUNCTION public.notify_customer_email();

NOTIFY pgrst, 'reload schema';
