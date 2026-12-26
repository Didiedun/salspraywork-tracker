import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { addMonths, underWarranty, warrantyEnd } from '../src/lib/warranty.js'
import { uploadEach } from '../src/lib/storage.js'

test('warranty dates: month ends, start day and expiry', () => {
  assert.equal(addMonths('2026-08-31', 6), '2027-02-28')
  assert.equal(addMonths('2026-12-26', 12), '2027-12-26')
  assert.equal(addMonths('2028-02-29', 12), '2029-02-28')
  assert.equal(warrantyEnd(6, '2027-01-10', '2026-12-26'), '2027-07-10')   // counts from handover
  assert.equal(warrantyEnd(6, '2026-01-10', '2026-12-26'), '2027-06-26')   // not from a past date
  assert.equal(warrantyEnd(6, '', '2026-12-26'), '2027-06-26')
  assert.equal(underWarranty({ warranty_until: '2026-12-26' }, '2026-12-26'), true)
  assert.equal(underWarranty({ warranty_until: '2026-12-25' }, '2026-12-26'), false)
  assert.equal(underWarranty({}, '2026-12-26'), false)
})

test('one failed photo does not stop the others', async () => {
  const done = [], progress = []
  const errors = await uploadEach(['a', 'b', 'c'], async f => { if (f === 'b') throw new Error('no'); done.push(f) },
    (n, total) => progress.push(`${n}/${total}`))
  assert.deepEqual(done, ['a', 'c'])
  assert.equal(errors.length, 1)
  assert.deepEqual(progress, ['1/3', '2/3', '3/3'])
})

test('feedback: signed-in users can add a report but nobody in the app can read or forge one', async () => {
  const U = '10000000-0000-4000-8000-00000000000a', V = '10000000-0000-4000-8000-00000000000b'
  const db = new PGlite()
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY);
    INSERT INTO auth.users VALUES ('${U}'), ('${V}');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated;
    CREATE TABLE public.jobs (id int);`)
  const sql = await readFile(new URL('../supabase/migrations/20261226120000_warranty_and_feedback.sql', import.meta.url), 'utf8')
  await db.exec(sql); await db.exec(sql)   // safe to run twice
  await db.query('SELECT warranty_until FROM public.jobs')

  await db.exec(`SELECT set_config('test.uid', '${U}', false); SET ROLE authenticated;`)
  await db.query(`INSERT INTO public.feedback (message, page) VALUES ('Butang tak jalan', '/dashboard')`)
  await assert.rejects(db.query('SELECT * FROM public.feedback'), /permission denied/)
  await assert.rejects(db.query(`INSERT INTO public.feedback (message, user_id) VALUES ('x', '${V}')`), /permission denied/)
  await assert.rejects(db.query(`INSERT INTO public.feedback (message) VALUES ('')`), /check constraint/)
  await db.exec(`RESET ROLE; SET ROLE anon;`)
  await assert.rejects(db.query(`INSERT INTO public.feedback (message) VALUES ('spam')`), /permission denied/)
  await db.exec('RESET ROLE')
  const { rows } = await db.query('SELECT user_id, message FROM public.feedback')
  assert.deepEqual(rows, [{ user_id: U, message: 'Butang tak jalan' }])
})
