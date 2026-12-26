-- Customer page: a phone number that staff have typed for more than one customer no longer
-- finds any car, so one customer can never see another's. Those customers search by plate.
-- Only that rule changes; the rest is as in 20261002120100_public_lookup_minimisation.sql.
-- Run in the SQL Editor. Safe to run twice.

CREATE OR REPLACE FUNCTION public.track_jobs(p_slug text, p_plate text DEFAULT NULL, p_phone text DEFAULT NULL)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH q AS (
    SELECT nullif(upper(regexp_replace(coalesce(p_plate, ''), '\s', '', 'g')), '') AS plate,
           nullif(regexp_replace(regexp_replace(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '^60', ''), '^0+', ''), '') AS phone
  ),
  all_jobs AS (
    SELECT j.*,
           regexp_replace(regexp_replace(regexp_replace(coalesce(j.phone, ''), '\D', '', 'g'), '^60', ''), '^0+', '') AS phone_key,
           lower(regexp_replace(btrim(j.owner), '\s+', ' ', 'g')) AS customer
    FROM public.jobs j
    JOIN public.workshops w ON w.id = j.workshop_id
    WHERE w.slug = p_slug
  ),
  hits AS (
    SELECT j.*
    FROM all_jobs j
    CROSS JOIN q
    WHERE j.archived = false
      AND CASE
            WHEN q.plate IS NOT NULL THEN upper(regexp_replace(j.plate, '\s', '', 'g')) = q.plate
            WHEN length(q.phone) >= 8 THEN
              j.phone_key = q.phone
              -- One number typed for two customers: we cannot tell who is asking, so show neither.
              AND (SELECT count(DISTINCT a.customer) FROM all_jobs a WHERE a.phone_key = q.phone) = 1
            ELSE false
          END
    ORDER BY j.created_at DESC
    LIMIT CASE WHEN regexp_replace(coalesce(p_plate, ''), '\s', '', 'g') <> '' THEN 1 ELSE 20 END
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',             h.id,
    'plate',          h.plate,
    'car',            h.car,
    'owner',          public.mask_person_name(h.owner),
    'phone',          CASE WHEN length(regexp_replace(coalesce(h.phone, ''), '\D', '', 'g')) >= 4
                           THEN '•••• ' || right(regexp_replace(h.phone, '\D', '', 'g'), 4) END,
    'type',           h.type,
    'stage',          h.stage,
    'date_in',        h.date_in,
    'est_completion', h.est_completion,
    'created_at',     h.created_at,
    'updated_at',     h.updated_at,
    'total_amount',   h.total_amount,
    'discount',       h.discount,
    'downpayment',    h.downpayment,
    'paid',           h.paid,
    'notes',          h.notes,
    'services', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
               'description',   s.item -> 'description',
               'category_name', s.item -> 'category_name',
               'qty',           s.item -> 'qty',
               'unit_price',    s.item -> 'unit_price',
               'amount',        s.item -> 'amount') ORDER BY s.n), '[]'::jsonb)
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(h.services) = 'array' THEN h.services ELSE '[]'::jsonb END)
           WITH ORDINALITY AS s(item, n)),
    'job_attachments', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
               'id', a.id, 'type', a.type, 'url', a.url, 'stage', a.stage, 'caption', a.caption, 'created_at', a.created_at)
               ORDER BY a.created_at), '[]'::jsonb)
      FROM public.job_attachments a
      WHERE a.job_id = h.id AND a.type = 'photo')
  ) ORDER BY h.created_at DESC), '[]'::jsonb)
  FROM hits h
$$;

NOTIFY pgrst, 'reload schema';
