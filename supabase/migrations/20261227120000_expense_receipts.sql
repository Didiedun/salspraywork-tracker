-- Photos of expense receipts, in a private bucket that only the workshop's owner can open.
-- Files are receipts/<workshop_id>/<random>.jpg. Changes no existing data. Safe to run twice.
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS receipt_path text;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('receipts', 'receipts', false, 10485760, ARRAY['image/*'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

DROP POLICY IF EXISTS receipts_owner_only ON storage.objects;
CREATE POLICY receipts_owner_only ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'receipts' AND split_part(name, '/', 1) IN
    (SELECT w.id::text FROM public.workshops w WHERE w.owner_id = (SELECT auth.uid())))
  WITH CHECK (bucket_id = 'receipts' AND split_part(name, '/', 1) IN
    (SELECT w.id::text FROM public.workshops w WHERE w.owner_id = (SELECT auth.uid())));

NOTIFY pgrst, 'reload schema';
