-- The first 10 workshops now get 3 months free instead of 12. They still pay RM20 a month
-- after that. Only new sign-ups are affected: this rule runs when a workshop is created,
-- so the existing workshops keep the date they already have.
CREATE OR REPLACE FUNCTION public.set_workshop_trial() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (SELECT count(*) FROM public.workshops) < 10 THEN
    NEW.early_bird := true;
    NEW.trial_ends_at := now() + interval '3 months';
  ELSE
    NEW.early_bird := false;
    NEW.trial_ends_at := now() + interval '14 days';
  END IF;
  NEW.plan := 'trial';
  NEW.paid_until := NULL;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.set_workshop_trial() FROM PUBLIC, anon, authenticated;
