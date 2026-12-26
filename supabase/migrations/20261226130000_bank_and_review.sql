-- Bank transfer details and a Google review link for each workshop. Safe to run twice.
-- The app shows the new fields only once these columns exist.
-- Customers of a workshop see them on its tracking page, so they are optional.
ALTER TABLE public.workshops
  ADD COLUMN IF NOT EXISTS bank_name    text CHECK (char_length(bank_name) <= 60),
  ADD COLUMN IF NOT EXISTS bank_account text CHECK (bank_account ~ '^[0-9][0-9 -]{4,29}$'),
  ADD COLUMN IF NOT EXISTS bank_holder  text CHECK (char_length(bank_holder) <= 100),
  -- https only: the page turns this into a link.
  ADD COLUMN IF NOT EXISTS review_url   text CHECK (review_url ~ '^https://' AND char_length(review_url) <= 500);

-- Same as 20261002120100_public_lookup_minimisation.sql plus the four new fields.
CREATE OR REPLACE FUNCTION public.workshop_public(p_slug text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'name',      w.name,
    'slug',      w.slug,
    'logo_url',  w.logo_url,
    'phone',     w.phone,
    'address',   w.address,
    'instagram', w.instagram,
    'tiktok',    w.tiktok,
    'stages',    w.stages,
    'bank_name',    w.bank_name,
    'bank_account', w.bank_account,
    'bank_holder',  w.bank_holder,
    'review_url',   w.review_url,
    -- The "Bayar Sekarang" button: live ToyyibPay keys saved. Never the keys themselves.
    'online_payments', coalesce(w.toyyibpay_secret_set, false)
                       AND coalesce(w.toyyibpay_category_code, '') <> ''
                       AND w.toyyibpay_sandbox IS FALSE)
  FROM public.workshops w
  WHERE w.slug = p_slug
$$;
REVOKE ALL ON FUNCTION public.workshop_public(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.workshop_public(text) TO anon, authenticated;
