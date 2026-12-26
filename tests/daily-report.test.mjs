import test, { before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { translations } from '../src/i18n.js'
import { dailyReport, localDay } from '../src/lib/daily.js'
import { moneyWaiting } from '../src/lib/money.js'
import { taxYear } from '../src/lib/tax.js'

const DAY = 86400_000
const W = '10000000-0000-4000-8000-000000000001', OWNER = '10000000-0000-4000-8000-000000000002'
const NEW_MIGRATION = '20261227180000_payment_records.sql'
const sql = (name) => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')
let db, seq = 0

// The jobs table as it is in the live database, with its own "last changed" trigger.
before(async () => {
  db = new PGlite()
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT '${OWNER}'::uuid $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT current_user::text $$;
    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
    CREATE TABLE workshops (id uuid PRIMARY KEY, owner_id uuid, name text);
    CREATE TABLE jobs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workshop_id uuid REFERENCES workshops, plate text, stage text DEFAULT 'received',
      total_amount numeric DEFAULT 0, discount numeric DEFAULT 0, downpayment numeric DEFAULT 0, paid boolean DEFAULT false, payment_method text,
      archived boolean DEFAULT false, date_in date DEFAULT CURRENT_DATE, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
    CREATE FUNCTION touch() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
    CREATE TRIGGER touch BEFORE UPDATE ON jobs FOR EACH ROW EXECUTE FUNCTION touch();
  `)
  await db.exec(await sql('0005_refunds.sql'))
  await db.exec(await sql('0007_subscriptions.sql'))
  await db.exec('GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role, authenticated;')
  await db.exec(await sql('20260925002920_payment_settlement_integrity.sql'))
  await db.query(`INSERT INTO workshops(id, owner_id, name) VALUES ($1, $2, 'Bengkel Contoh')`, [W, OWNER])
})
beforeEach(async () => {
  await db.exec('RESET ROLE; DELETE FROM payments; DELETE FROM jobs;')
  await db.exec(await sql(NEW_MIGRATION))
  await db.exec('SET ROLE authenticated') // what the app itself is
})
after(async () => { await db?.close() })

const addJob = async (fields) => {
  const row = { plate: `TST${++seq}`, workshop_id: W, ...fields }, keys = Object.keys(row)
  return (await db.query(`INSERT INTO jobs(${keys}) VALUES (${keys.map((_, i) => `$${i + 1}`)}) RETURNING id`, Object.values(row))).rows[0].id
}
const updateJob = (id, fields) => db.query(`UPDATE jobs SET ${Object.keys(fields).map((k, i) => `${k} = $${i + 2}`)} WHERE id = $1`, [id, ...Object.values(fields)])
// Everything recorded so far moves n days into the past.
const daysPass = async (n) => db.exec(`RESET ROLE; SET session_replication_role = replica;
  UPDATE jobs SET created_at = created_at - interval '${n} days', updated_at = updated_at - interval '${n} days';
  UPDATE payments SET created_at = created_at - interval '${n} days', paid_at = paid_at - interval '${n} days';
  UPDATE refunds SET created_at = created_at - interval '${n} days';
  SET session_replication_role = origin; SET ROLE authenticated;`)
const load = async () => {
  const [jobs, payments, refunds] = await Promise.all(['jobs', 'payments', 'refunds'].map(async t => (await db.query(`SELECT * FROM ${t}`)).rows))
  return { jobs, payments, refunds }
}
const report = async (daysAgo = 0) => dailyReport({ ...await load(), date: localDay(Date.now() - daysAgo * DAY) })
const lines = async (daysAgo) => (await report(daysAgo)).transactions.map(x => [x.type, x.method, x.amt])
const payOnline = async (jobId, amount, transaction = {}) => {
  await db.exec('SET ROLE service_role')
  const id = `30000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`
  await db.query(`INSERT INTO payments(id, workshop_id, job_id, amount_original, gateway_ref, created_at) VALUES ($1,$2,$3,$4,$5, now() - interval '9 days')`, [id, W, jobId, amount, `bill${seq}`])
  await db.query('SELECT settle_toyyibpay_payment($1,$2,$3,$4)', [id, `bill${seq}`, amount * 100, { transaction }])
  await db.exec('SET ROLE authenticated')
}

test('a deposit stays on the day it was taken when the car moves to the next stage', async () => {
  const id = await addJob({ total_amount: 800, downpayment: 300, payment_method: 'cash' })
  await daysPass(6)
  await updateJob(id, { stage: 'paint' })
  assert.deepEqual(await lines(6), [['deposit', 'cash', 300]])
  assert.deepEqual([(await report()).total, await lines()], [0, []])
})
test('a payment in two parts shows each part on its own day', async () => {
  const id = await addJob({ total_amount: 850, discount: 50 })
  await updateJob(id, { downpayment: 300, paid: false, payment_method: 'duitnow' })
  await daysPass(4)
  await updateJob(id, { downpayment: 800, paid: true, payment_method: 'cash' })
  assert.deepEqual(await lines(4), [['deposit', 'duitnow', 300]])
  assert.deepEqual(await lines(), [['paid', 'cash', 500]])
})
test('an online payment is counted once', async () => {
  const id = await addJob({ total_amount: 500, downpayment: 100, payment_method: 'cash' })
  await payOnline(id, 400)
  const today = await report()
  assert.deepEqual(today.transactions.map(x => [x.type, x.method, x.amt]), [['deposit', 'cash', 100], ['paid', 'online', 400]])
  assert.equal(today.total, 500)
  // The workshop's own plan payment and a link nobody paid are not takings.
  await db.exec(`RESET ROLE; INSERT INTO payments(workshop_id, purpose, amount_original, amount_paid, status, paid_at) VALUES ('${W}', 'subscription_monthly', 30, 30, 'paid', now());
    INSERT INTO payments(workshop_id, job_id, amount_original) VALUES ('${W}', '${id}', 70); SET ROLE authenticated`)
  assert.equal((await report()).total, 500)
})
test('an online payment counts on the day the customer paid, not the day the app found out', async () => {
  const stamp = (ms) => new Date(ms).toLocaleString('en-GB', { timeZone: 'Asia/Kuala_Lumpur', hour12: false }).replaceAll('/', '-').replace(',', '')
  const paidAt = Date.now() - 3 * DAY
  const settledAt = async (transaction) => {
    const id = await addJob({ total_amount: 400 })
    await payOnline(id, 400, transaction)
    return (await db.query('SELECT paid_at, status FROM payments WHERE job_id = $1', [id])).rows[0]
  }
  assert.equal(Math.floor((await settledAt({ billPaymentDate: stamp(paidAt) })).paid_at / 1000), Math.floor(paidAt / 1000))
  // Missing, unreadable or impossible: still confirmed, on the day the app found out.
  for (const billPaymentDate of [undefined, '', 'soon', '99-99-2026 10:00:00', '2026-12-01 10:00:00', stamp(Date.now() - 40 * DAY), stamp(Date.now() + DAY)]) {
    const row = await settledAt({ billPaymentDate })
    assert.equal(row.status, 'paid')
    assert.ok(Math.abs(row.paid_at - Date.now()) < 60_000, String(billPaymentDate))
  }
})
test('switching "Paid" on records the rest of the price; other edits record nothing', async () => {
  const id = await addJob({ total_amount: 800, downpayment: 300, payment_method: 'cash' })
  await daysPass(2)
  await updateJob(id, { total_amount: 800, downpayment: 300, paid: true, payment_method: 'duitnow' })
  assert.deepEqual(await lines(), [['paid', 'duitnow', 500]])
  await updateJob(id, { archived: true, stage: 'done', payment_method: 'cash' })
  await updateJob(id, { total_amount: 800, discount: 0, downpayment: 300, paid: true })
  assert.deepEqual(await lines(), [['paid', 'duitnow', 500]])
  await addJob({ total_amount: 900 }) // nothing paid yet
  assert.equal((await report()).total, 500)
})
test('fixing a typing mistake fixes the day it was typed, and keeps what was typed', async () => {
  const id = await addJob({ total_amount: 5000, downpayment: 100, payment_method: 'cash' })
  await daysPass(3)
  await updateJob(id, { downpayment: 3100, payment_method: 'duitnow' }) // meant 400
  await daysPass(1)
  await updateJob(id, { downpayment: 400 })
  assert.deepEqual([await lines(4), await lines(1), await lines()], [[['deposit', 'cash', 100]], [['deposit', 'duitnow', 300]], []])
  assert.equal(Number((await load()).payments.find(p => p.provider === 'duitnow').amount_original), 3000)
  await updateJob(id, { downpayment: 50 }) // reaches back into the older record
  assert.deepEqual([(await report(4)).total, (await report(1)).total], [50, 0])
})
test('a refund is money out on its own day and leaves the payment where it was', async () => {
  const id = await addJob({ total_amount: 500 })
  await updateJob(id, { downpayment: 500, paid: true, payment_method: 'cash' })
  await daysPass(2)
  await updateJob(id, { discount: 60 })
  await db.query(`INSERT INTO refunds(workshop_id, job_id, amount, method) VALUES ($1, $2, 60, 'cash')`, [W, id])
  await updateJob(id, { downpayment: 440 })
  assert.deepEqual(await lines(2), [['paid', 'cash', 500]])
  const today = await report()
  assert.deepEqual([today.transactions.map(x => [x.type, x.amt]), today.total, today.undated.n], [[['refund', -60]], -60, 0])
})
test('money from before the records has no day, and the report says so', async () => {
  await db.exec('RESET ROLE; ALTER TABLE jobs DISABLE TRIGGER record_job_payment; SET ROLE authenticated')
  const id = await addJob({ total_amount: 800, downpayment: 300, payment_method: 'cash' })
  await addJob({ total_amount: 1000, discount: 100, paid: true })
  await daysPass(10)
  await db.exec('RESET ROLE'); await db.exec(await sql(NEW_MIGRATION)); await db.exec('SET ROLE authenticated')
  assert.equal((await load()).payments.length, 0) // no made-up dates
  await updateJob(id, { stage: 'paint' })
  const [then, now] = [await report(10), await report()]
  assert.deepEqual([then.total, then.undated], [0, { n: 2, amount: 1200 }])
  assert.deepEqual([now.total, now.undated], [0, { n: 1, amount: 300 }])
  assert.equal((await report(11)).undated.n, 0) // before either job was made
  await updateJob(id, { downpayment: 800, paid: true, payment_method: 'cash' })
  const after = await report()
  assert.deepEqual([after.total, after.undated], [500, { n: 1, amount: 300 }])
  // Fixing a mistake in today's payment does not touch the old deposit.
  await updateJob(id, { downpayment: 700, paid: false })
  assert.deepEqual([(await report()).total, (await report()).undated.amount], [400, 300])
})
test('only people using the app create records, and nobody can edit them', async () => {
  const id = await addJob({ total_amount: 500 })
  await db.exec('RESET ROLE')
  await updateJob(id, { downpayment: 200 }) // a repair from the SQL editor
  await db.exec('SET ROLE authenticated')
  assert.deepEqual([(await report()).total, (await report()).undated], [0, { n: 1, amount: 200 }])
  await updateJob(id, { downpayment: 250, payment_method: 'online' }) // an old copy of the app: how is unknown
  assert.deepEqual(await lines(), [['deposit', 'other', 50]])
  await assert.rejects(db.query('UPDATE payments SET amount_paid = 1'), /permission denied/)
  await assert.rejects(db.query('DELETE FROM payments'), /permission denied/)
})
test('the days add up to the yearly tax summary, and the money list is unchanged', async () => {
  const a = await addJob({ total_amount: 1000, discount: 100, downpayment: 200.10, payment_method: 'cash' })
  const b = await addJob({ total_amount: 700, downpayment: 100, stage: 'done' })
  await daysPass(5)
  await updateJob(a, { downpayment: 900, paid: true, payment_method: 'duitnow' })
  const days = [await report(5), await report()]
  const { jobs } = await load()
  const year = new Date().getFullYear()
  const tax = taxYear(jobs.map(j => ({ ...j, date_in: `${year}-01-01` })), [], year, j => j.stage === 'done')
  assert.deepEqual([tax.paid, tax.owed, tax.debtors], [900, 700, 600])
  assert.equal(days[0].total + days[1].total, tax.paid + tax.owed - tax.debtors)
  const waiting = moneyWaiting({ jobs, lastStage: 'done' })
  assert.deepEqual(waiting.owed.map(x => [x.job.id, x.amount]), [[b, 600]])
})
test('the report explains itself in both languages', () => {
  for (const lang of ['ms', 'en']) for (const key of ['eod_note', 'eod_refund', 'eod_undated', 'eod_load_error', 'form_money_in'])
    assert.ok(translations[lang][key], `${lang} ${key}`)
  for (const key of ['eod_undated', 'form_money_in']) {
    const vars = (s) => (s?.match(/{\w+}/g) || []).sort().join()
    assert.equal(vars(translations.ms[key]), vars(translations.en[key]))
  }
})
