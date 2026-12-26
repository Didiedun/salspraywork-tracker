-- Keeps every login inside its own workshop. Changes no data. Safe to run twice.

-- 1. A signed-in user may change only the name on a membership. Before this they could change
--    workshop_id too, and so move their own row into any workshop.
--    Joining goes through join_workshop(), which runs with its own rights.
REVOKE INSERT, UPDATE ON public.workshop_members FROM anon, authenticated;
GRANT UPDATE (name) ON public.workshop_members TO authenticated;

-- 2. A job or a staff record can never move to another workshop.
CREATE OR REPLACE FUNCTION public.keep_workshop_id() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.workshop_id IS DISTINCT FROM OLD.workshop_id THEN
    RAISE EXCEPTION 'workshop_id cannot change' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_keep_workshop ON public.jobs;
CREATE TRIGGER trg_keep_workshop BEFORE UPDATE ON public.jobs
  FOR EACH ROW EXECUTE FUNCTION public.keep_workshop_id();
DROP TRIGGER IF EXISTS trg_keep_workshop ON public.employees;
CREATE TRIGGER trg_keep_workshop BEFORE UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.keep_workshop_id();

-- 3. An invite code stops working after its expiry date (seven days), as the page already says.
CREATE OR REPLACE FUNCTION public.join_workshop(invite_code text) RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_invite workshop_invites%ROWTYPE;
  v_user_id uuid := auth.uid();
BEGIN
  SELECT * INTO v_invite FROM workshop_invites
  WHERE code = upper(trim(invite_code)) AND used_at IS NULL AND (expires_at IS NULL OR expires_at > now()) LIMIT 1;
  IF NOT FOUND THEN RETURN json_build_object('error', 'invalid_code'); END IF;
  INSERT INTO workshop_members (workshop_id, user_id, role)
  VALUES (v_invite.workshop_id, v_user_id, 'worker')
  ON CONFLICT (workshop_id, user_id) DO NOTHING;
  UPDATE workshop_invites SET used_at = now() WHERE id = v_invite.id;
  RETURN json_build_object('ok', true, 'workshop_id', v_invite.workshop_id);
END $$;
