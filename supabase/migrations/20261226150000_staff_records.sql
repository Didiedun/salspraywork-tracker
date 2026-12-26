-- Staff records: contract details, last day, staff number, a small photo and a change log.
-- Only the workshop's owner sees or changes these. A worker still reads their own row and
-- may fill in their own IC, phone, EPF/SOCSO and bank numbers, nothing else.
-- Safe to run more than once, and before the website update.

ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS staff_no text,
  ADD COLUMN IF NOT EXISTS employment_status text NOT NULL DEFAULT 'permanent',
  ADD COLUMN IF NOT EXISTS contract_end date,
  ADD COLUMN IF NOT EXISTS last_date date,
  ADD COLUMN IF NOT EXISTS photo text;

ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_employment_status_check;
ALTER TABLE public.employees ADD CONSTRAINT employees_employment_status_check
  CHECK (employment_status IN ('permanent', 'contract', 'probation'));
-- The photo is a thumbnail kept in the row itself, so the row's own access rules protect it.
-- (Files in the attachments bucket can be opened by anyone who has the link.)
ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_photo_check;
ALTER TABLE public.employees ADD CONSTRAINT employees_photo_check
  CHECK (photo IS NULL OR (photo LIKE 'data:image/jpeg;base64,%' AND length(photo) <= 60000));

-- Replaces the version in 20261002120000: that one listed the columns a worker may NOT
-- change, so every new column was open until someone remembered to add it. This one lists
-- the columns a worker MAY change.
CREATE OR REPLACE FUNCTION public.employees_owner_fields() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  ws uuid := CASE WHEN TG_OP = 'UPDATE' THEN OLD.workshop_id ELSE NEW.workshop_id END;
  own text[] := ARRAY['ic_number', 'phone', 'epf_number', 'socso_number', 'bank_name', 'bank_account'];
BEGIN
  -- The service role, the dashboard / SQL editor and the workshop's owner may change anything.
  IF coalesce(auth.role(), current_user::text) IN ('service_role', 'postgres', 'supabase_admin')
     OR EXISTS (SELECT 1 FROM public.workshops w WHERE w.id = ws AND w.owner_id = auth.uid()) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- A worker's own profile starts with no pay; the owner sets pay and employment details.
    NEW.basic_salary := 0;
    NEW.status := 'active';
    NEW.is_epf := true;
    NEW.is_socso := true;
    NEW.is_eis := true;
    NEW.staff_no := NULL;
    NEW.employment_status := 'permanent';
    NEW.contract_end := NULL;
    NEW.last_date := NULL;
    NEW.photo := NULL;
    RETURN NEW;
  END IF;

  IF (to_jsonb(NEW) - own) IS DISTINCT FROM (to_jsonb(OLD) - own) THEN
    RAISE EXCEPTION 'Only the workshop owner can change pay or employment details'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.employees_owner_fields() FROM PUBLIC, anon, authenticated;

-- Who changed what, and when. Written only by the trigger below; the app can read it, not edit it.
CREATE TABLE IF NOT EXISTS public.employee_changes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id uuid NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  changed_by  uuid,
  action      text NOT NULL CHECK (action IN ('added', 'changed')),
  changes     jsonb NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS employee_changes_workshop_idx ON public.employee_changes (workshop_id, created_at DESC);
CREATE INDEX IF NOT EXISTS employee_changes_employee_idx ON public.employee_changes (employee_id);

ALTER TABLE public.employee_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.employee_changes FROM anon, authenticated;
GRANT SELECT ON public.employee_changes TO authenticated;
DROP POLICY IF EXISTS "owners_read_employee_changes" ON public.employee_changes;
CREATE POLICY "owners_read_employee_changes" ON public.employee_changes FOR SELECT TO authenticated
  USING (workshop_id IN (SELECT w.id FROM public.workshops w WHERE w.owner_id = (SELECT auth.uid())));

CREATE OR REPLACE FUNCTION public.log_employee_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  diff jsonb := '{}';
BEGIN
  IF NEW.workshop_id IS NULL THEN RETURN NULL; END IF;
  IF TG_OP = 'UPDATE' THEN
    -- For identity and bank numbers the log says that they changed, never what they were.
    SELECT coalesce(jsonb_object_agg(n.key,
        CASE WHEN n.key IN ('ic_number', 'epf_number', 'socso_number', 'bank_account', 'photo') THEN '{}'::jsonb
             ELSE jsonb_build_object('from', o.value, 'to', n.value) END), '{}')
      INTO diff
      FROM jsonb_each(to_jsonb(NEW)) n JOIN jsonb_each(to_jsonb(OLD)) o ON o.key = n.key
     WHERE n.value IS DISTINCT FROM o.value;
    IF diff = '{}' THEN RETURN NULL; END IF;
  END IF;
  INSERT INTO public.employee_changes (workshop_id, employee_id, changed_by, action, changes)
  VALUES (NEW.workshop_id, NEW.id, auth.uid(), CASE TG_OP WHEN 'INSERT' THEN 'added' ELSE 'changed' END, diff);
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.log_employee_change() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_log_employee_change ON public.employees;
CREATE TRIGGER trg_log_employee_change AFTER INSERT OR UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.log_employee_change();

NOTIFY pgrst, 'reload schema';
