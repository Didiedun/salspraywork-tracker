import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import * as i18n from '../src/i18n.js'
import { CATEGORIES, FORM, jobDay, lineOf, parseAmount, taxFiles, taxYear } from '../src/lib/tax.js'
import { zip } from '../src/lib/zip.js'

const texts = i18n.translations ?? i18n.default ?? Object.values(i18n).find(v => v?.ms && v?.en)
const now = new Date(2026, 11, 27)
const done = (j) => j.stage === 'siap'
const job = (date_in, total_amount, more) => ({ date_in, total_amount, stage: 'siap', paid: true, plate: 'TST1', car: 'Contoh', owner: 'Nama Rahsia', phone: '0100000000', ...more })
let id = 0
const cost = (date, category, amount, more) => ({ id: `e${++id}`, date, category, amount, receipt_path: 'x', ...more })
const jobs = [
  job('2026-08-03', 1000.10, { discount: 100 }), job('2026-09-01', 500.20), job('2025-12-31', 9999),
  job('2026-08-20', 800, { paid: false, downpayment: 300 }), job('2026-12-20', 2000, { paid: false, stage: 'cat', downpayment: 500 }),
]
const expenses = [
  cost('2026-08-01', 'alat', 200.30), cost('2026-08-02', 'gaji', 300, { receipt_path: null }), cost('2026-08-31', 'gaji', 310, { payroll_run_id: 'r', receipt_path: null }),
  cost('2026-08-05', 'utiliti', 50), cost('2026-08-05', 'other', 1), cost('2026-08-06', 'mesin', 4000), cost('2026-08-07', 'ambilan', 700, { receipt_path: null }), cost('2027-01-01', 'sewa', 1000),
]

test('the year adds up line by line, and leaves out other years, equipment and the owner\'s own money', () => {
  const s = taxYear(jobs, expenses, 2026, done, now)
  assert.deepEqual([s.lines.N3, s.lines.N5, s.lines.N7, s.lines.N8], [2200.30, 200.30, 200.30, 2000])
  assert.deepEqual([s.lines.N16, s.lines.N17, s.lines.N24, s.lines.N25, s.lines.N26], [610, 0, 51, 661, 1339])
  assert.deepEqual([s.paid, s.owed, s.debtors, s.open], [1400.30, 800, 500, { n: 1, amount: 2000 }])
  assert.deepEqual(s.outside, { mesin: 4000, ambilan: 700 })
  assert.equal(taxYear([], [], 2026, done, now).lines.N26, 0)
})
test('it points out what is missing: no spending, wages twice, no receipt', () => {
  const s = taxYear(jobs, expenses, 2026, done, now)
  assert.deepEqual(s.noSpending, [9]) // December is still running
  assert.deepEqual(taxYear(jobs, expenses, 2026, done, new Date(2027, 0, 2)).noSpending, [9, 12])
  assert.deepEqual(s.wagesTwice, [8])
  assert.deepEqual(s.noReceipt, [[8, 1]]) // payroll has payslips, not receipts
})
test('every kind of spending goes to one line, or to none on purpose', () => {
  assert.deepEqual(CATEGORIES.filter(category => !lineOf({ category })), ['mesin', 'ambilan'])
  for (const category of CATEGORIES) {
    const code = lineOf({ category })
    if (code) assert.ok(FORM.find(l => l.code === code)?.auto, category)
    for (const lang of ['ms', 'en']) assert.ok(texts[lang][`fin_cat_${category}`], `${lang} ${category}`)
  }
})
test('amounts are read the way people type them', () => {
  assert.deepEqual(['1,250.50', 'RM 80', ' 12.345 ', '0'].map(parseAmount), [1250.5, 80, 12.35, 0])
  for (const s of ['', 'abc', '-5', '1.2.3', '12k']) assert.ok(Number.isNaN(parseAmount(s)), s)
})
test('a job without a date in counts on the day it was made, here and not in London', () => {
  const made = new Date(2026, 0, 1, 1, 30)
  assert.equal(jobDay({ created_at: made.toISOString() }), '2026-01-01')
  assert.equal(jobDay({}), '')
})
test('the accountant\'s zip opens, matches the summary and names no customer', async () => {
  for (const lang of ['ms', 'en']) {
    const missing = [], t = (k) => texts[lang][k] ?? (missing.push(k), k)
    const s = taxYear(jobs, expenses, 2026, done, now)
    const files = taxFiles(s, { year: 2026, workshop: { name: 'Bengkel Contoh' }, lang, t, files: { [expenses[0].id]: 'resit/a.jpg' } })
    assert.deepEqual(missing, [], lang)
    const photo = Uint8Array.from({ length: 70000 }, (_, i) => i * 7)
    const dir = mkdtempSync(join(tmpdir(), 'tax-')), path = join(dir, 'a.zip')
    try {
      writeFileSync(path, Buffer.from(await zip([...Object.entries(files), ['resit/a – é.jpg', photo]]).arrayBuffer()))
      assert.match(execFileSync('unzip', ['-t', path], { encoding: 'utf8' }), /No errors detected/)
      const all = Object.values(files).join('\n')
      assert.ok(all.includes('"N26"') && all.includes('"1339.00"') && all.includes('resit/a.jpg'))
      assert.ok(!/Nama Rahsia|0100000000/.test(all))
      assert.ok(Buffer.from(execFileSync('unzip', ['-p', path, 'resit/a*'])).equals(Buffer.from(photo)))
    } finally { rmSync(dir, { recursive: true }) }
  }
})
test('receipts are private: only the owner of the workshop can add, open or delete them', async () => {
  const A = '10000000-0000-4000-8000-00000000000a', B = '10000000-0000-4000-8000-00000000000b', W = '10000000-0000-4000-8000-0000000000aa'
  const wsA = '20000000-0000-4000-8000-00000000000a', wsB = '20000000-0000-4000-8000-00000000000b'
  const db = new PGlite()
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth; CREATE SCHEMA storage;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA public, auth, storage TO anon, authenticated;
    CREATE TABLE public.workshops (id uuid PRIMARY KEY, owner_id uuid, name text); CREATE TABLE public.workshop_members (workshop_id uuid, user_id uuid);
    CREATE TABLE public.expenses (id int);
    INSERT INTO public.workshops VALUES ('${wsA}', '${A}', 'A'), ('${wsB}', '${B}', 'B'); INSERT INTO public.workshop_members VALUES ('${wsA}', '${W}');
    CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    CREATE TABLE storage.objects (id serial, bucket_id text, name text); ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT SELECT ON public.workshops TO anon, authenticated; GRANT ALL ON storage.objects TO anon, authenticated; GRANT USAGE ON ALL SEQUENCES IN SCHEMA storage TO anon, authenticated;`)
  const sql = await readFile(new URL('../supabase/migrations/20261227120000_expense_receipts.sql', import.meta.url), 'utf8')
  await db.exec(sql); await db.exec(sql)
  assert.deepEqual((await db.query(`SELECT public FROM storage.buckets`)).rows, [{ public: false }])
  const as = (role, uid = '') => db.exec(`RESET ROLE; SELECT set_config('test.uid', '${uid}', false); SET ROLE ${role};`)
  const add = (ws) => db.query(`INSERT INTO storage.objects (bucket_id, name) VALUES ('receipts', '${ws}/a.jpg')`)
  const seen = async () => (await db.query(`SELECT id FROM storage.objects`)).rows.length
  await as('authenticated', A); await add(wsA); assert.equal(await seen(), 1)
  await assert.rejects(add(wsB), /row-level security/)
  for (const [role, uid] of [['authenticated', B], ['authenticated', W], ['anon', '']]) {
    await as(role, uid); assert.equal(await seen(), 0); await assert.rejects(add(wsA), /row-level security/)
    assert.equal((await db.query(`DELETE FROM storage.objects RETURNING id`)).rows.length, 0)
  }
  await as('authenticated', A); assert.equal((await db.query(`DELETE FROM storage.objects RETURNING id`)).rows.length, 1)
  await db.close()
})
