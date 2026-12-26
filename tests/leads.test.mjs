import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { enquiryUrl, leadIsDue, leadIsLate, leadState, pastJobs } from '../src/lib/leads.js'
import { waNumber } from '../src/lib/quotations.js'

test('a lead follows its quotation, and says when it is time to act', () => {
  const lead = { status: 'contacted', created_at: '2026-12-26T00:00:00Z', contacted_at: '2026-12-26T01:00:00Z' }
  assert.equal(leadState({ status: 'new' }), 'new')
  assert.equal(leadState(lead, { status: 'sent' }), 'quoted')
  assert.equal(leadState(lead, { status: 'accepted' }), 'won')
  assert.equal(leadState(lead, { status: 'rejected' }), 'lost')
  assert.equal(leadState({ status: 'lost' }, { status: 'sent' }), 'lost')
  assert.equal(leadIsLate(lead, 'new', Date.parse('2026-12-26T00:59:00Z')), false)
  assert.equal(leadIsLate(lead, 'new', Date.parse('2026-12-26T01:00:00Z')), true)
  assert.equal(leadIsLate(lead, 'quoted', Date.parse('2026-12-28T00:59:00Z')), false)
  assert.equal(leadIsLate(lead, 'quoted', Date.parse('2026-12-28T01:00:00Z')), true)
  assert.deepEqual([['new', '2026-12-26T00:01:00Z'], ['contacted', '2026-12-28T00:59:00Z'], ['contacted', '2026-12-28T01:00:00Z'], ['won', '2027-01-28T01:00:00Z']]
    .map(([state, now]) => leadIsDue(lead, state, Date.parse(now))), [true, false, true, false])
  assert.equal(leadIsLate(lead, 'won', Date.parse('2027-12-28T01:00:00Z')), false)
})

test('phone numbers: any way of typing one finds the same customer; other countries are kept', () => {
  assert.equal(waNumber('+65 9000 0000'), '6590000000')
  assert.equal(waNumber('+60 10-000 0000'), '60100000000')
  assert.equal(waNumber('010-000 0000'), '60100000000')
  assert.deepEqual(pastJobs({ phone: '+60100000000' }, [{ id: 1, phone: '010-000 0000' }, { id: 2, phone: '010-000 0001' }, { id: 3, phone: null }]).map(j => j.id), [1])
  assert.equal(enquiryUrl('https://x.test', 'contoh', 'tiktok'), 'https://x.test/w/contoh/tanya?dari=tiktok')
})

test('enquiry form: checked, limited, and readable only by that workshop\'s owner', async () => {
  const A = '10000000-0000-4000-8000-00000000000a', B = '10000000-0000-4000-8000-00000000000b'
  const WA = '20000000-0000-4000-8000-00000000000a', WB = '20000000-0000-4000-8000-00000000000b'
  const db = new PGlite()
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated;
    CREATE TABLE public.workshops (id uuid PRIMARY KEY, slug text UNIQUE, owner_id uuid);
    CREATE TABLE public.quotations (id uuid PRIMARY KEY);
    GRANT SELECT ON public.workshops TO authenticated;
    INSERT INTO public.workshops VALUES ('${WA}', 'a', '${A}'), ('${WB}', 'b', '${B}');`)
  const sql = await readFile(new URL('../supabase/migrations/20261226180000_leads.sql', import.meta.url), 'utf8')
  await db.exec(sql); await db.exec(sql)   // safe to run twice

  const as = (role, uid = '') => db.exec(`RESET ROLE; SELECT set_config('test.uid', '${uid}', false); SET ROLE ${role};`)
  const send = async (...args) => (await db.query(`SELECT public.submit_lead(${args.map((_, i) => `$${i + 1}`).join(', ')}) AS r`, args)).rows[0].r

  await as('anon')
  assert.equal(await send('a', '  Faiz   Contoh ', '010-000 0000', 'Myvi', 'Cat penuh', 'tiktok'), 'ok')
  assert.equal(await send('a', 'Faiz', '010-000 0000', '', '', '<script>'), 'ok')           // unknown source is not stored
  for (const bad of [['a', ' ', '0100000000'], ['a', 'X', '123'], ['tiada', 'X', '0100000000'], ['a', 'X'.repeat(81), '0100000000'],
    ['a', 'X', '0100000000', 'c'.repeat(81)], ['a', 'X', '0100000000', '', 'm'.repeat(1001)], ['a', 'X', '0'.repeat(16)], [null, null, null]])
    assert.equal(await send(...bad), 'invalid', JSON.stringify(bad).slice(0, 60))
  assert.equal(await send('a', 'Faiz', '+60 10 000 0000'), 'ok')
  assert.equal(await send('a', 'Faiz', '0100000000'), 'busy')                               // same number, fourth time today
  assert.equal(await send('b', 'Faiz', '0100000000'), 'ok')                                 // another workshop is not affected
  await assert.rejects(db.query('SELECT * FROM public.leads'), /permission denied/)
  await assert.rejects(db.query(`INSERT INTO public.leads (workshop_id, name, phone) VALUES ('${WA}', 'x', '0100000000')`), /permission denied/)

  await as('authenticated', A)
  const mine = (await db.query('SELECT name, source, status FROM public.leads ORDER BY created_at')).rows
  assert.deepEqual(mine[0], { name: 'Faiz Contoh', source: 'tiktok', status: 'new' })
  assert.deepEqual(mine.map(r => r.source), ['tiktok', 'page', 'page'])
  await assert.rejects(db.query(`INSERT INTO public.leads (workshop_id, name, phone) VALUES ('${WB}', 'x', '0100000000')`), /row-level security/)
  await db.query(`UPDATE public.leads SET status = 'contacted'`)
  await as('authenticated', B)
  assert.deepEqual((await db.query('SELECT status FROM public.leads')).rows, [{ status: 'new' }])  // A could not touch B's
  await as('authenticated', '30000000-0000-4000-8000-00000000000c')                              // a worker, or anyone else
  assert.equal((await db.query('SELECT 1 FROM public.leads')).rows.length, 0)

  await as('anon')
  let last
  for (let i = 0; i < 30; i++) last = await send('a', 'X', `0110000${String(1000 + i)}`)
  assert.equal(last, 'busy')                                                                  // 30 an hour for one workshop
  await db.exec('RESET ROLE')
  assert.equal((await db.query(`SELECT count(*)::int AS n FROM public.leads WHERE workshop_id = '${WA}'`)).rows[0].n, 30)
})
