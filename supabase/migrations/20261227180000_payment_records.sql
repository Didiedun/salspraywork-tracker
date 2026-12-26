-- Every payment on a job gets its own record: how much, how, and the day it came in. The
-- daily report reads these. Until now a job only kept the total received, so the report had
-- to guess the day from the last change to the job.
-- Nothing already saved is changed, and older money gets no made-up date. Safe to run twice.
BEGIN;

-- Counter payments go in public.payments next to the online ones. There, provider is the
-- method: cash, duitnow, card or other ('toyyibpay' is an online payment).
CREATE OR REPLACE FUNCTION public.record_job_payment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  received numeric;
  before numeric := 0;
  change numeric;
  entry record;
BEGIN
  -- "Paid" can be switched on without typing an amount: then the whole price has come in.
  -- src/lib/daily.js (received) uses the same rule.
  received := CASE WHEN NEW.paid THEN greatest(coalesce(NEW.total_amount, 0) - coalesce(NEW.discount, 0), coalesce(NEW.downpayment, 0))
    ELSE coalesce(NEW.downpayment, 0) END;
  IF TG_OP = 'UPDATE' THEN
    before := CASE WHEN OLD.paid THEN greatest(coalesce(OLD.total_amount, 0) - coalesce(OLD.discount, 0), coalesce(OLD.downpayment, 0))
      ELSE coalesce(OLD.downpayment, 0) END;
  END IF;
  change := round(received - before, 2);

  IF change > 0 THEN
    INSERT INTO public.payments (workshop_id, job_id, purpose, amount_original, amount_paid, currency, provider, status, paid_at)
    VALUES (NEW.workshop_id, NEW.id, 'job', change, change, 'MYR',
      CASE WHEN NEW.payment_method IN ('cash', 'duitnow', 'card') THEN NEW.payment_method ELSE 'other' END, 'paid', now());
  ELSIF change < 0 THEN
    -- Money given back is in public.refunds (saved just before the job). Anything beyond that
    -- is a typing mistake being fixed: that money never came in, so take it off the newest
    -- counter records. amount_original keeps what was typed first. Online records never change.
    SELECT -change - coalesce(sum(amount), 0) INTO change FROM public.refunds
      WHERE job_id = NEW.id AND created_at >= OLD.updated_at;
    FOR entry IN SELECT id, amount_paid FROM public.payments
      WHERE job_id = NEW.id AND purpose = 'job' AND status = 'paid' AND provider <> 'toyyibpay' AND amount_paid > 0
      ORDER BY paid_at DESC, id
    LOOP
      EXIT WHEN change <= 0;
      UPDATE public.payments SET amount_paid = greatest(entry.amount_paid - change, 0), updated_at = now() WHERE id = entry.id;
      change := change - entry.amount_paid;
    END LOOP;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.record_job_payment() FROM PUBLIC, anon, authenticated;

-- Only for people using the app. An online payment (service_role) already has its own record,
-- and repairs made from the SQL editor are not money received today.
DROP TRIGGER IF EXISTS record_job_payment ON public.jobs;
CREATE TRIGGER record_job_payment AFTER INSERT OR UPDATE OF total_amount, discount, downpayment, paid ON public.jobs
  FOR EACH ROW WHEN (current_user = 'authenticated') EXECUTE FUNCTION public.record_job_payment();

-- Same as in 20260925002920, except paid_at: when ToyyibPay's notice gets lost the app finds
-- the payment days later, so use the time ToyyibPay gives for the payment itself.
CREATE OR REPLACE FUNCTION public.settle_toyyibpay_payment(
  p_payment_id uuid, p_bill_code text, p_amount_sen bigint, p_payload jsonb
) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  payment public.payments%ROWTYPE;
  job public.jobs%ROWTYPE;
  workshop public.workshops%ROWTYPE;
  new_deposit numeric;
  extension interval;
  paid_on timestamptz;
BEGIN
  SELECT * INTO payment FROM public.payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found'; END IF;
  IF payment.provider IS DISTINCT FROM 'toyyibpay'
     OR p_bill_code IS NULL OR p_bill_code = ''
     OR payment.gateway_ref IS DISTINCT FROM p_bill_code
     OR payment.currency IS DISTINCT FROM 'MYR'
     OR p_amount_sen IS NULL OR p_amount_sen <= 0
     OR payment.amount_original * 100 <> p_amount_sen THEN
    RAISE EXCEPTION 'Payment verification mismatch';
  END IF;
  IF payment.status = 'paid' THEN RETURN; END IF;
  IF payment.status IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'Payment is not pending'; END IF;

  IF payment.purpose = 'job' THEN
    SELECT * INTO job FROM public.jobs WHERE id = payment.job_id FOR UPDATE;
    IF NOT FOUND OR job.workshop_id IS DISTINCT FROM payment.workshop_id THEN
      RAISE EXCEPTION 'Payment job mismatch';
    END IF;
    -- Preserve any overpayment so it can be reconciled/refunded, not silently lost.
    new_deposit := coalesce(job.downpayment, 0) + p_amount_sen::numeric / 100;
    UPDATE public.jobs SET downpayment = new_deposit,
      paid = new_deposit >= greatest(coalesce(job.total_amount, 0) - coalesce(job.discount, 0), 0),
      payment_method = 'online'
    WHERE id = job.id;
  ELSIF payment.purpose IN ('subscription_monthly', 'subscription_annual') THEN
    IF payment.job_id IS NOT NULL THEN RAISE EXCEPTION 'Invalid subscription payment'; END IF;
    SELECT * INTO workshop FROM public.workshops WHERE id = payment.workshop_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Workshop not found'; END IF;
    extension := CASE WHEN payment.purpose = 'subscription_annual' THEN interval '12 months' ELSE interval '1 month' END;
    -- Preserve unused trial time and existing prepaid time. PostgreSQL calendar
    -- intervals also clamp month-end dates rather than overflowing into March.
    UPDATE public.workshops SET plan = 'pro',
      paid_until = greatest(now(), workshop.paid_until, workshop.trial_ends_at) + extension
    WHERE id = workshop.id;
  ELSE
    RAISE EXCEPTION 'Unsupported payment purpose';
  END IF;

  -- "02-03-2021 16:24:25", Malaysian time. An unreadable or impossible time must never stop a
  -- payment from being confirmed: then it is the time of confirmation, as before.
  BEGIN
    paid_on := to_timestamp(p_payload->'transaction'->>'billPaymentDate', 'DD-MM-YYYY HH24:MI:SS')::timestamp
      AT TIME ZONE 'Asia/Kuala_Lumpur';
  EXCEPTION WHEN OTHERS THEN paid_on := NULL;
  END;
  IF paid_on IS NULL OR paid_on < payment.created_at - interval '5 minutes' OR paid_on > now() + interval '5 minutes' THEN
    paid_on := now();
  END IF;

  UPDATE public.payments SET status = 'paid', amount_paid = p_amount_sen::numeric / 100,
    gateway_status = 'paid', gateway_payload = p_payload, paid_at = paid_on, updated_at = now()
  WHERE id = payment.id;
END;
$$;
REVOKE ALL ON FUNCTION public.settle_toyyibpay_payment(uuid, text, bigint, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_toyyibpay_payment(uuid, text, bigint, jsonb) TO service_role;
COMMIT;
