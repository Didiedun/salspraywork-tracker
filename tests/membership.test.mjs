import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

// Workshop A belongs to A and has worker W. X owns workshop X and has nothing to do with A.
const A = '10000000-0000-4000-8000-00000000000a', W = '10000000-0000-4000-8000-0000000000aa', X = '10000000-0000-4000-8000-0000000000ff'
const wsA = '20000000-0000-4000-8000-00000000000a', wsX = '20000000-0000-4000-8000-0000000000ff'

let db
const migration = name => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')
const as = (role, uid = '') => db.exec(`RESET ROLE; SELECT set_config('test.uid', '${uid}', false); SET ROLE ${role};`)
const jobs = async (uid) => { await as('authenticated', uid); return (await db.query('SELECT id FROM public.jobs')).rows.length }

before(async () => {
  db = new PGlite()
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated;
    CREATE TABLE public.workshops (id uuid PRIMARY KEY, owner_id uuid NOT NULL);
    CREATE TABLE public.workshop_members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workshop_id uuid, user_id uuid NOT NULL, role text, name text, UNIQUE (workshop_id, user_id));
    CREATE TABLE public.workshop_invites (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workshop_id uuid, code text UNIQUE, expires_at timestamptz, used_at timestamptz);
    CREATE TABLE public.jobs (id int PRIMARY KEY, workshop_id uuid, stage text);
    CREATE TABLE public.employees (id int PRIMARY KEY, workshop_id uuid, user_id text, name text);
    CREATE FUNCTION public.get_my_workshop_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS $$
      SELECT workshop_id FROM workshop_members WHERE user_id = auth.uid() LIMIT 1 $$;
    ALTER TABLE public.workshops ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.workshop_members ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.jobs ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
    -- The production policies of 27 Dec 2026.
    CREATE POLICY workshops_owner ON public.workshops FOR ALL USING (owner_id = auth.uid());
    CREATE POLICY delete_workshop_members ON public.workshop_members FOR DELETE TO authenticated
      USING (user_id = auth.uid() OR workshop_id IN (SELECT id FROM public.workshops WHERE owner_id = auth.uid()));
    CREATE POLICY members_owner_manage ON public.workshop_members FOR ALL
      USING (workshop_id IN (SELECT id FROM public.workshops WHERE owner_id = auth.uid()));
    CREATE POLICY members_self_read ON public.workshop_members FOR SELECT USING (user_id = auth.uid());
    CREATE POLICY owners_update_member_name ON public.workshop_members FOR UPDATE TO authenticated
      USING (workshop_id = get_my_workshop_id()) WITH CHECK (workshop_id = get_my_workshop_id());
    CREATE POLICY workers_update_own_membership ON public.workshop_members FOR UPDATE TO authenticated
      USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
    CREATE POLICY members_read_jobs ON public.jobs FOR SELECT
      USING (workshop_id IN (SELECT workshop_id FROM public.workshop_members WHERE user_id = auth.uid()));
    CREATE POLICY workers_update_jobs ON public.jobs FOR UPDATE TO authenticated
      USING (workshop_id IN (SELECT workshop_id FROM public.workshop_members WHERE user_id = auth.uid()))
      WITH CHECK (workshop_id IN (SELECT workshop_id FROM public.workshop_members WHERE user_id = auth.uid()));
    CREATE POLICY jobs_owner ON public.jobs FOR ALL
      USING (workshop_id IN (SELECT id FROM public.workshops WHERE owner_id = auth.uid()))
      WITH CHECK (workshop_id IN (SELECT id FROM public.workshops WHERE owner_id = auth.uid()));
    CREATE POLICY owners_manage_employees ON public.employees FOR ALL
      USING (workshop_id IN (SELECT id FROM public.workshops WHERE owner_id = auth.uid()));
    CREATE POLICY workers_read_own_profile ON public.employees FOR SELECT TO authenticated USING (user_id = auth.uid()::text);
    CREATE POLICY workers_update_own_profile ON public.employees FOR UPDATE TO authenticated
      USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon, authenticated;
    INSERT INTO public.workshops VALUES ('${wsA}', '${A}'), ('${wsX}', '${X}');
    INSERT INTO public.workshop_members (workshop_id, user_id, role, name) VALUES ('${wsA}', '${W}', 'worker', 'Pekerja');
    INSERT INTO public.jobs VALUES (1, '${wsA}'), (2, '${wsA}');
    INSERT INTO public.employees VALUES (1, '${wsX}', '${X}', 'Palsu');
    INSERT INTO public.workshop_invites (workshop_id, code, expires_at) VALUES ('${wsA}', 'LAMA', now() - interval '1 day'), ('${wsA}', 'BARU', now() + interval '7 days');`)
})
after(async () => { await db?.close() })

test('before the lock: a stranger could move their own membership into another workshop', async () => {
  assert.equal(await jobs(X), 0)
  await db.query(`INSERT INTO public.workshop_members (workshop_id, user_id, role) VALUES ('${wsX}', '${X}', 'worker')`)
  await db.query(`UPDATE public.workshop_members SET workshop_id = '${wsA}' WHERE user_id = '${X}'`)
  assert.equal(await jobs(X), 2)
  // ...plant a staff record in it, and carry a job off to their own workshop.
  assert.equal((await db.query(`UPDATE public.employees SET workshop_id = '${wsA}' WHERE id = 1 RETURNING id`)).rows.length, 1)
  assert.equal((await db.query(`UPDATE public.jobs SET workshop_id = '${wsX}' WHERE id = 2 RETURNING id`)).rows.length, 1)
  await as('postgres')
  await db.exec(`DELETE FROM public.workshop_members WHERE user_id = '${X}'; UPDATE public.employees SET workshop_id = '${wsX}'; UPDATE public.jobs SET workshop_id = '${wsA}';`)
  const sql = await migration('20261227010000_membership_lock.sql')
  await db.exec(sql); await db.exec(sql)
})
test('after it: no way in, neither by adding a row nor by moving one', async () => {
  await as('authenticated', X)
  for (const ws of [wsX, wsA]) await assert.rejects(db.query(`INSERT INTO public.workshop_members (workshop_id, user_id, role) VALUES ('${ws}', '${X}', 'worker')`), /permission denied/)
  await as('authenticated', W)
  for (const set of [`workshop_id = '${wsX}'`, `role = 'owner'`, `user_id = '${X}'`]) await assert.rejects(db.query(`UPDATE public.workshop_members SET ${set} WHERE user_id = '${W}'`), /permission denied/)
  assert.equal(await jobs(X), 0)
  await assert.rejects(db.query(`UPDATE public.employees SET workshop_id = '${wsA}' WHERE id = 1`), /workshop_id cannot change/)
  // A worker who also owns a workshop still can't take a job with them.
  await as('postgres'); await db.query(`INSERT INTO public.workshop_members (workshop_id, user_id, role) VALUES ('${wsA}', '${X}', 'worker')`)
  await as('authenticated', X)
  await assert.rejects(db.query(`UPDATE public.jobs SET workshop_id = '${wsX}' WHERE id = 2`), /workshop_id cannot change/)
  await as('postgres'); await db.query(`DELETE FROM public.workshop_members WHERE user_id = '${X}'`)
})
test('an invite works once, and only before it expires', async () => {
  const join = async (code) => { await as('authenticated', X); return (await db.query(`SELECT public.join_workshop('${code}') AS r`)).rows[0].r }
  assert.equal((await join('LAMA')).error, 'invalid_code')
  assert.equal((await join(' baru ')).ok, true)
  assert.equal((await join('BARU')).error, 'invalid_code')
  assert.equal(await jobs(X), 2)
})
test('what the app does still works: names, and an owner closing a login', async () => {
  await as('authenticated', W)
  assert.equal((await db.query(`UPDATE public.workshop_members SET name = 'Baru' WHERE user_id = '${W}' RETURNING id`)).rows.length, 1)
  assert.equal(await jobs(W), 2)
  assert.equal((await db.query(`UPDATE public.jobs SET stage = 'cat', workshop_id = '${wsA}' WHERE id = 1 RETURNING id`)).rows.length, 1)
  await as('authenticated', A)
  assert.equal((await db.query(`UPDATE public.workshop_members SET name = 'Lain' WHERE user_id = '${W}' RETURNING id`)).rows.length, 1)
  assert.equal((await db.query(`DELETE FROM public.workshop_members WHERE workshop_id = '${wsA}' AND user_id = '${W}' AND role = 'worker' RETURNING user_id`)).rows.length, 1)
  assert.equal(await jobs(W), 0)
})
