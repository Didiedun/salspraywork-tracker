import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { customerEmail, handleNotify } from '../supabase/functions/notify-customer/handler.ts'

const J = '20000000-0000-4000-8000-000000000001', W = '10000000-0000-4000-8000-000000000001'
const workshop = { name: 'Bengkel Contoh', slug: 'contoh', phone: '010-0000000', stages: [{ value: 'cat', label: 'Cat Spray' }] }
const job = { id: J, plate: 'TST1', stage: 'cat', est_completion: '2026-12-30', archived: false, customer_email: 'pelanggan@contoh.test', workshops: workshop }
const env = key => ({ RESEND_API_KEY: 'test', FROM_DOMAIN: 'status@contoh.test' })[key]

// Just enough of the Supabase client: jobs by id, and job_emails with its one-per-stage rule.
function setup(rows = [job], { status = 200, table = true } = {}) {
  const sent = [], claims = new Set()
  const client = { from: name => name === 'jobs'
    ? { select: () => ({ eq: (_, id) => ({ maybeSingle: async () => ({ data: rows.find(r => r.id === id) ?? null }) }) }) }
    : {
      insert: async r => { const k = `${r.job_id}:${r.stage}`; if (!table) return { error: { code: 'PGRST205' } }; if (claims.has(k)) return { error: { code: '23505' } }; claims.add(k); return { error: null } },
      delete: () => ({ eq: (_, id) => ({ eq: async (_, s) => { claims.delete(`${id}:${s}`) } }) }),
    } }
  const fetcher = async (url, init) => { sent.push({ url, ...JSON.parse(init.body) }); return new Response('{}', { status }) }
  const call = body => handleNotify(new Request('http://x', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }), client, env, fetcher)
  return { sent, claims, call }
}

test('the customer gets one email per stage, however often it is called', async () => {
  const { sent, call } = setup()
  await Promise.all([call({ job_id: J }), call({ job_id: J }), call({ job_id: J })])
  assert.equal(sent.length, 1)
  assert.deepEqual(sent[0].to, ['pelanggan@contoh.test'])
  assert.equal(sent[0].subject, 'TST1: Cat Spray')
  assert.match(sent[0].html, /digitaldepot\.my\/w\/contoh/)
})

test('a stranger cannot choose who is emailed or what it says', async () => {
  const { sent, call } = setup()
  // What the old function obeyed: a made-up record with its own address and text.
  const old = await call({ type: 'UPDATE', table: 'jobs', record: { id: J, workshop_id: W, plate: 'X', stage: 'b', customer_email: 'victim@example.test' }, old_record: { stage: 'a' } })
  assert.equal(old.status, 400)
  await call({ job_id: J, customer_email: 'victim@example.test', plate: 'Click here', stage: 'x' })
  assert.deepEqual(sent.map(m => m.to[0]), ['pelanggan@contoh.test'])
  assert.doesNotMatch(JSON.stringify(sent), /victim|Click here/)
  for (const bad of ['not json', {}, { job_id: 5 }, { job_id: "' or 1=1" }]) assert.equal((await call(bad)).status, 400)
})

test('no email for an unknown, archived or email-less job, and the reply looks the same', async () => {
  for (const change of [{ archived: true }, { customer_email: null }, { customer_email: 'not-an-email' }, { customer_email: 'a@b.test, c@d.test' }, { id: W }]) {
    const { sent, call } = setup([{ ...job, ...change }])
    const r = await call({ job_id: J })
    assert.deepEqual([r.status, await r.text(), sent.length], [200, 'OK', 0])
  }
})

test('a refused email can be tried again; without the table nothing is sent', async () => {
  const refused = setup([job], { status: 500 })
  await refused.call({ job_id: J })
  assert.equal(refused.claims.size, 0)
  const early = setup([job], { table: false })
  assert.equal((await early.call({ job_id: J })).status, 500)
  assert.equal(early.sent.length, 0)
})

test('names and plates are shown as text, never as HTML', () => {
  const mail = customerEmail({ ...job, plate: '<img src=x>' }, { ...workshop, name: 'A <b@evil.test>\r\n"x' }, env)
  assert.doesNotMatch(mail.html, /<img|<b@/)
  assert.equal(mail.from, 'A b@evil.testx <status@contoh.test>')
  assert.equal(customerEmail(job, workshop, () => undefined).from, 'Bengkel Contoh <status@digitaldepot.my>')
})

test('the trigger sends only a job id, only on a real stage change, and never blocks the job', async () => {
  const db = new PGlite()
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE SCHEMA net;
    CREATE TABLE net.calls (url text, body jsonb);
    CREATE FUNCTION net.http_post(url text, body jsonb DEFAULT '{}', params jsonb DEFAULT '{}', headers jsonb DEFAULT '{}', timeout_milliseconds integer DEFAULT 5000)
      RETURNS bigint LANGUAGE sql AS $$ INSERT INTO net.calls VALUES (url, body); SELECT 1::bigint $$;
    CREATE TABLE jobs (id uuid PRIMARY KEY, stage text, customer_email text, notes text);
    CREATE FUNCTION old_hook() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'old trigger still here'; END $$;
    CREATE TRIGGER "job-stage-notify" AFTER UPDATE ON jobs FOR EACH ROW EXECUTE FUNCTION old_hook();
    GRANT ALL ON jobs TO authenticated;
    INSERT INTO jobs VALUES ('${J}', 'a', 'x@y.test', ''), ('${W}', 'a', NULL, '');`)
  const sql = await readFile(new URL('../supabase/migrations/20261226160000_customer_email.sql', import.meta.url), 'utf8')
  assert.doesNotMatch(sql, /eyJ|sb_secret|Bearer/)
  await db.exec(sql); await db.exec(sql)
  await db.exec(`SET ROLE authenticated; UPDATE jobs SET notes = 'x'; UPDATE jobs SET stage = 'a'; UPDATE jobs SET stage = 'b';`)
  await assert.rejects(db.query('SELECT * FROM job_emails'), /permission denied/)
  await db.exec('RESET ROLE')
  assert.deepEqual((await db.query('SELECT body FROM net.calls')).rows, [{ body: { job_id: J } }])
  await db.exec(`DROP TABLE net.calls; UPDATE jobs SET stage = 'c'`)
  assert.equal((await db.query(`SELECT count(*)::int n FROM jobs WHERE stage = 'c'`)).rows[0].n, 2)
})
