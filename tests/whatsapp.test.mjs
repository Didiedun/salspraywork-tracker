import test, { before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { pagesFor, tabsFor } from '../src/lib/pages.js'
import { listChats, prettyPhone, replyBlock } from '../src/lib/whatsapp.js'
import { handleWhatsApp, readMessage, signedByYCloud } from '../supabase/functions/whatsapp/handler.ts'

// The real function against the real SQL; only YCloud itself is made up.
const W = '10000000-0000-4000-8000-000000000001', OWNER = '10000000-0000-4000-8000-000000000002'
const W2 = '10000000-0000-4000-8000-000000000003', OTHER = '10000000-0000-4000-8000-000000000004'
const KEY = 'test_key_0000000000000000', SECRET = 'whsec_test', SHOP = '60100000000', CUSTOMER = '60100000001', STRANGER = '60100000099'
const sql = (name) => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')
const hoursAgo = (h) => new Date(Date.now() - h * 3600e3).toISOString()
let db, ycloud

before(async () => {
  db = new PGlite()
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
    CREATE TABLE workshops (id uuid PRIMARY KEY, owner_id uuid, name text, trial_ends_at timestamptz, paid_until timestamptz);
    CREATE TABLE workshop_secrets (workshop_id uuid PRIMARY KEY REFERENCES workshops ON DELETE CASCADE, toyyibpay_secret_key text, updated_at timestamptz);
    ALTER TABLE workshop_secrets ENABLE ROW LEVEL SECURITY;
    CREATE TABLE jobs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workshop_id uuid REFERENCES workshops, phone text);
    CREATE TABLE quotations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workshop_id uuid REFERENCES workshops, customer_phone text);
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role, authenticated;
    INSERT INTO workshops (id, owner_id, name) VALUES ('${W}', '${OWNER}', 'Bengkel Contoh'), ('${W2}', '${OTHER}', 'Bengkel Lain');
  `)
  await db.exec(await sql('20261227200000_whatsapp_inbox.sql'))
  await db.exec(await sql('20261227200000_whatsapp_inbox.sql')) // safe to run twice
})
beforeEach(async () => {
  await db.exec(`RESET ROLE; SELECT set_config('test.uid', '', false);
    DELETE FROM whatsapp_connections; DELETE FROM whatsapp_replies; UPDATE workshops SET trial_ends_at = NULL, paid_until = NULL; DELETE FROM workshop_secrets; DELETE FROM jobs; DELETE FROM quotations;
    INSERT INTO workshop_secrets (workshop_id, toyyibpay_secret_key) VALUES ('${W}', 'keep-me');
    INSERT INTO jobs (workshop_id, phone) VALUES ('${W}', '010-000 0001');`)
  ycloud = { calls: [], hooks: [], numbers: [{ phoneNumber: `+${SHOP}`, verifiedName: 'Bengkel Contoh' }], send: () => Response.json({ id: 'yc1', status: 'accepted' }) }
})
after(() => db.close())

// Just enough of supabase-js, running as the function's own role.
const q = (v) => v === null || v === undefined ? 'NULL' : `'${String(v).replaceAll("'", "''")}'`
async function run(statement) {
  await db.exec('SET ROLE service_role')
  try { return { data: (await db.query(statement)).rows, error: null } } catch (e) { return { data: null, error: { code: e.code, message: e.message } } } finally { await db.exec('RESET ROLE') }
}
const client = {
  auth: { getUser: async (token) => ({ data: { user: { owner: { id: OWNER }, other: { id: OTHER }, worker: { id: randomUUID() } }[token] ?? null } }) },
  rpc: async (fn, args) => { const r = await run(`SELECT ${fn}(${Object.entries(args).map(([k, v]) => `${k} => ${q(v)}`).join(', ')}) AS out`); return { data: r.data?.[0].out, error: r.error } },
  from: (table) => {
    const where = []; let head
    const go = () => run(`${head}${where.length ? ` WHERE ${where.join(' AND ')}` : ''}`)
    const chain = { eq: (c, v) => { where.push(`${c} = ${q(v)}`); return chain }, neq: (c, v) => { where.push(`${c} <> ${q(v)}`); return chain },
      maybeSingle: async () => { const r = await go(); return { data: r.data?.[0] ?? null, error: r.error } }, then: (ok, no) => go().then(ok, no) }
    return {
      select: (c) => { head = `SELECT ${c} FROM ${table}`; return chain }, delete: () => { head = `DELETE FROM ${table}`; return chain },
      update: (row) => { head = `UPDATE ${table} SET ${Object.entries(row).map(([k, v]) => `${k} = ${q(v)}`)}`; return chain },
      upsert: (row) => run(`INSERT INTO ${table} (${Object.keys(row)}) VALUES (${Object.values(row).map(q)}) ON CONFLICT (workshop_id) DO UPDATE SET ${Object.keys(row).map(k => `${k} = EXCLUDED.${k}`)}`),
    }
  },
}
const fetcher = async (url, init = {}) => {
  const path = url.replace('https://api.ycloud.com/v2', ''), method = init.method ?? 'GET', body = init.body && JSON.parse(init.body)
  ycloud.calls.push({ path, method, body, key: init.headers?.['X-API-Key'] })
  if (path.startsWith('/whatsapp/media')) return ycloud.media?.(url) ?? new Response('picture')
  if (url.startsWith('https://cdn.')) return new Response('moved picture')
  if (init.headers['X-API-Key'] !== KEY) return Response.json({ error: { code: 'UNAUTHORIZED' } }, { status: 401 })
  if (path.startsWith('/whatsapp/phoneNumbers')) return Response.json({ items: ycloud.numbers })
  if (path === '/whatsapp/messages/sendDirectly') return ycloud.send(body)
  if (method === 'DELETE') { ycloud.hooks = ycloud.hooks.filter(h => !path.endsWith(h.id)); return new Response(null, { status: 200 }) }
  if (method === 'POST') { const h = { id: `hook${ycloud.calls.length}`, url: body.url }; ycloud.hooks.push(h); return Response.json({ ...h, secret: SECRET }) }
  return Response.json({ items: ycloud.hooks })
}
const env = (k) => ({ SUPABASE_URL: 'https://project.test' })[k]
const handle = (req) => handleWhatsApp(req, client, env, fetcher)
const ask = async (body, who = 'owner') => { const r = await handle(new Request('https://project.test/functions/v1/whatsapp', { method: 'POST', headers: { Authorization: `Bearer ${who}` }, body: JSON.stringify(body) })); return { status: r.status, ...await r.json() } }
const sign = (raw, t = Math.floor(Date.now() / 1000), secret = SECRET) => `t=${t},s=${createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`
const deliver = (event, { header, ws = W } = {}) => { const raw = JSON.stringify(event); return handle(new Request(`https://project.test/functions/v1/whatsapp?w=${ws}`, { method: 'POST', headers: { 'YCloud-Signature': header ?? sign(raw) }, body: raw })).then(r => r.status) }
const incoming = (id, over = {}) => ({ id: `evt_${id}`, type: 'whatsapp.inbound_message.received', whatsappInboundMessage: { id, wamid: `wamid.${id}`, from: `+${CUSTOMER}`, to: `+${SHOP}`, customerProfile: { name: 'Faiz' }, sendTime: new Date().toISOString(), type: 'text', text: { body: 'Kereta dah siap?' }, ...over } })
const fromPhone = (id, over = {}) => ({ id: `evt_${id}`, type: 'whatsapp.smb.message.echoes', whatsappMessage: { id, wamid: `wamid.${id}`, from: `+${SHOP}`, to: `+${CUSTOMER}`, sendTime: new Date().toISOString(), type: 'text', text: { body: 'Dah siap.' }, status: 'sent', ...over } })
const update = (id, status, over = {}) => ({ id: `evt_${id}_${status}`, type: 'whatsapp.message.updated', whatsappMessage: { id: 'yc1', from: `+${SHOP}`, to: `+${CUSTOMER}`, externalId: id, status, pricingType: 'free_customer_service', ...over } })
const rows = async (statement) => (await db.query(statement)).rows
const chat = async (phone = CUSTOMER) => (await rows(`SELECT * FROM whatsapp_chats WHERE phone = '${phone}'`))[0]
const connect = async () => { assert.equal((await ask({ action: 'connect', key: KEY })).connected, true); ycloud.calls = [] }
const fill = (n, phone = SHOP) => db.exec(`INSERT INTO whatsapp_replies (id, phone, sent_at) SELECT 'f${phone}' || g, '${phone}', now() FROM generate_series(1, ${n}) g`)
const send = (body = 'Dah siap, boleh ambil.', id = randomUUID()) => ask({ action: 'send', phone: CUSTOMER, text: body, id }).then(r => ({ ...r, id }))

test('only YCloud can put a message in', async () => {
  await connect()
  const raw = JSON.stringify(incoming('a'))
  const now = Math.floor(Date.now() / 1000)
  for (const header of ['', 'nonsense', sign(raw, now, 'wrong'), sign(raw, now - 900), sign(raw + ' '), sign(raw).replace('t=', 't=1'), `t=${now},s=`]) assert.equal(await deliver(incoming('a'), { header }), 401, header)
  assert.equal(await deliver(incoming('a'), { ws: W2 }), 401)
  assert.equal(await deliver(incoming('a'), { ws: "' or 1=1" }), 401)
  assert.equal((await rows('SELECT * FROM whatsapp_messages')).length, 0)
  assert.equal(await deliver(incoming('a')), 204)
  assert.equal((await rows('SELECT * FROM whatsapp_messages')).length, 1)
  assert.equal(await signedByYCloud(new TextEncoder().encode(raw), sign(raw), SECRET), true)
})

test('a customer\'s message is kept once, however often it is delivered', async () => {
  await connect()
  await deliver(incoming('a')); await deliver(incoming('a')); await deliver(incoming('b', { text: { body: 'Bila siap?' } }))
  const c = await chat()
  assert.deepEqual([c.name, c.unread, c.last_text], ['Faiz', 2, 'Bila siap?'])
  // Answered on the phone: shown here too, and no longer unread.
  await deliver(fromPhone('c')); await deliver({ ...fromPhone('c'), type: 'whatsapp.smb.message.created' })
  assert.deepEqual([(await chat()).unread, (await chat()).last_text], [0, 'Dah siap.'])
  assert.deepEqual((await rows('SELECT via FROM whatsapp_messages ORDER BY sent_at, id')).map(m => m.via), ['customer', 'customer', 'phone'])
})

test('everyone who writes is shown and can be answered; "not a customer" removes our copy for good', async () => {
  await connect()
  const from = `+${STRANGER}`, hide = async (uid) => { await db.exec(`SELECT set_config('test.uid', '${uid}', false); SET ROLE authenticated`); try { return (await db.query(`SELECT whatsapp_hide('${W}', '${STRANGER}') AS ok`)).rows[0].ok } finally { await db.exec('RESET ROLE') } }
  await deliver(incoming('a', { from, customerProfile: { name: 'Kawan' }, text: { body: 'berapa cat bumper?' } }))
  assert.deepEqual([(await chat(STRANGER)).name, (await chat(STRANGER)).last_text, (await chat(STRANGER)).unread], ['Kawan', 'berapa cat bumper?', 1])
  assert.equal((await ask({ action: 'send', phone: STRANGER, text: 'RM 250', id: randomUUID() })).sent, true)
  await deliver(fromPhone('b', { to: '+60100000098' })) // started from the phone: shown too
  assert.equal((await chat('60100000098')).last_text, 'Dah siap.')

  assert.equal(await hide(OTHER), false)
  assert.equal((await chat(STRANGER)).hidden, false)
  assert.equal(await hide(OWNER), true)
  await deliver(incoming('c', { from, text: { body: 'berapa lagi?' } })); await deliver(fromPhone('d', { to: from, text: { body: 'berapa apa?' } }))
  const c = await chat(STRANGER)
  assert.deepEqual([c.hidden, c.name, c.last_text, c.unread], [true, null, null, 0])
  assert.doesNotMatch(JSON.stringify([await rows('SELECT * FROM whatsapp_chats'), await rows('SELECT * FROM whatsapp_messages')]), /berapa|RM 250|Kawan/)
  assert.equal((await rows(`SELECT whatsapp_used('${W}') AS n`))[0].n, 1, 'the reply still counts')
  assert.equal((await ask({ action: 'send', phone: STRANGER, text: 'Hai', id: randomUUID() })).error, 'unknown')
  // Written down as a customer later (a quotation is enough): their next message shows again.
  await db.exec(`INSERT INTO quotations (workshop_id, customer_phone) VALUES ('${W}', '+60 10-000 0099')`)
  await deliver(incoming('e', { from }))
  assert.deepEqual([(await chat(STRANGER)).hidden, (await chat(STRANGER)).last_text], [false, 'Kereta dah siap?'])
})

test('someone who never became a customer is forgotten after 35 quiet days', async () => {
  await connect()
  await db.exec(`INSERT INTO quotations (workshop_id, customer_phone) VALUES ('${W}', '010-000 0096'), ('${W2}', '010-000 0099')`)
  for (const [id, phone, days] of [['a', STRANGER, 36], ['b', CUSTOMER, 36], ['c', '60100000096', 36], ['d', '60100000095', 34]]) await deliver(incoming(id, { from: `+${phone}`, sendTime: hoursAgo(24 * days) }))
  await deliver(incoming('e', { from: '+60100000097' }))
  assert.deepEqual((await rows('SELECT phone FROM whatsapp_chats ORDER BY phone')).map(c => c.phone), [CUSTOMER, '60100000095', '60100000096', '60100000097'])
  assert.equal((await rows(`SELECT * FROM whatsapp_messages WHERE phone = '${STRANGER}'`)).length, 0)
})

test('a reply goes out once and its ticks only move forward', async () => {
  await connect(); await deliver(incoming('a'))
  const id = randomUUID()
  await Promise.all([send('Dah siap', id), send('Dah siap', id)])
  const sent = ycloud.calls.filter(c => c.path.endsWith('sendDirectly'))
  assert.equal(sent.length, 1)
  assert.deepEqual(sent[0].body, { from: `+${SHOP}`, to: `+${CUSTOMER}`, type: 'text', text: { body: 'Dah siap' }, externalId: id })
  const status = async () => (await rows(`SELECT status FROM whatsapp_messages WHERE id = '${id}'`))[0].status
  assert.equal(await status(), 'accepted')
  for (const [s, now] of [['delivered', 'delivered'], ['sent', 'delivered'], ['read', 'read'], ['failed', 'read']]) { assert.equal(await deliver(update(id, s)), 204); assert.equal(await status(), now) }
  assert.equal((await chat()).unread, 0)
})

test('no reply after 24 hours, to someone who never wrote, or when nothing is connected', async () => {
  assert.equal((await send()).error, 'off')
  await connect()
  assert.equal((await send()).error, 'unknown')
  await deliver(incoming('a', { sendTime: hoursAgo(24) }))
  assert.equal((await send()).error, 'closed')
  await deliver(fromPhone('b', { to: `+${STRANGER}` })) // only we wrote
  assert.equal((await ask({ action: 'send', phone: STRANGER, text: 'Hai', id: randomUUID() })).error, 'closed')
  // A clock running ahead must not keep the 24 hours open for longer.
  await deliver(incoming('c', { sendTime: hoursAgo(-48) }))
  assert.ok((await chat()).last_in_at <= new Date())
  assert.equal((await send()).sent, true)
  assert.equal(ycloud.calls.filter(c => c.path.endsWith('sendDirectly')).length, 1)
})

test('reply 1,001 is never sent, even when two people press at once', async () => {
  await connect(); await deliver(incoming('a'))
  await fill(999)
  await deliver(fromPhone('p')) // typed on the phone: free, not counted
  const both = await Promise.all([send(), send()])
  assert.deepEqual(both.map(r => r.error ?? 'sent').sort(), ['limit', 'sent'])
  assert.equal(ycloud.calls.filter(c => c.path.endsWith('sendDirectly')).length, 1)
  // Two months ago does not count.
  await db.exec(`UPDATE whatsapp_replies SET sent_at = now() - interval '62 days'`)
  assert.equal((await send()).sent, true)
})

test('disconnecting and connecting again does not bring the free replies back; another number has its own', async () => {
  await connect(); await deliver(incoming('a')); await fill(999)
  const { id, sent } = await send()
  assert.equal(sent, true)
  for (let i = 0; i < 2; i++) { await ask({ action: 'disconnect' }); await connect(); await deliver(incoming(`b${i}`)) }
  assert.equal((await rows(`SELECT whatsapp_used('${W}') AS n`))[0].n, 1000)
  assert.equal((await send()).error, 'limit')
  // Nor does sending with an old id, or a charge seen before disconnecting.
  await db.exec(`DELETE FROM whatsapp_replies WHERE id <> '${id}'`)
  await send('Lagi sekali', id)
  assert.equal(ycloud.calls.filter(c => c.path.endsWith('sendDirectly')).length, 0)
  await deliver(update(id, 'delivered', { pricingType: 'regular' })); await ask({ action: 'disconnect' }); await connect(); await deliver(incoming('c'))
  assert.equal((await send()).error, 'limit')
  ycloud.numbers = [{ phoneNumber: '+60100000050', verifiedName: 'B' }]
  await connect(); await deliver(incoming('d', { to: '+60100000050' }))
  assert.equal((await send()).sent, true)
})

test('when the plan has ended chats can still be read, but not answered from here', async () => {
  await connect(); await deliver(incoming('a'))
  const plan = (trial, paid) => db.exec(`UPDATE workshops SET trial_ends_at = ${trial}, paid_until = ${paid} WHERE id = '${W}'`)
  const past = "now() - interval '1 day'", later = "now() + interval '1 day'"
  await plan(past, past)
  assert.equal((await send()).error, 'plan')
  await deliver(incoming('b', { text: { body: 'Masih boleh baca' } }))
  assert.equal((await chat()).last_text, 'Masih boleh baca')
  for (const [trial, paid] of [[later, 'NULL'], [past, later], ['NULL', 'NULL']]) { await plan(trial, paid); assert.equal((await send()).sent, true, `${trial} ${paid}`) }
})

test('the first sign of a charge, or an empty wallet, stops replies from here', async () => {
  await connect(); await deliver(incoming('a'))
  const { id } = await send()
  await deliver(update(id, 'delivered', { pricingType: 'regular' }))
  assert.equal((await send()).error, 'limit')
  assert.equal((await rows(`SELECT whatsapp_used('${W}') AS n`))[0].n, 1000)
  await db.exec('DELETE FROM whatsapp_replies')
  ycloud.send = () => Response.json({ error: { code: 'BALANCE_INSUFFICIENT', message: 'private detail' } }, { status: 403 })
  const refused = await send()
  assert.deepEqual([refused.error, (await rows(`SELECT status FROM whatsapp_messages WHERE id = '${refused.id}'`))[0].status], ['limit', 'failed'])
  assert.doesNotMatch(JSON.stringify(refused), /private/)
  assert.equal((await rows(`SELECT whatsapp_used('${W}') AS n`))[0].n, 0, 'a refused reply does not count')
  // No answer at all: it may have been sent, so it is not called a failure or sent again.
  ycloud.send = () => { throw new Error('timeout') }
  const unsure = await send()
  assert.deepEqual([unsure.sent, (await rows(`SELECT status FROM whatsapp_messages WHERE id = '${unsure.id}'`))[0].status], [true, 'sending'])
})

test('connecting checks the key, picks the number and keeps one address at YCloud', async () => {
  assert.equal((await ask({ action: 'connect', key: 'short' })).error, 'key')
  assert.equal((await ask({ action: 'connect', key: 'wrong_key_00000000000000' })).error, 'key')
  assert.equal(JSON.stringify(ycloud.calls).includes('short'), false)
  ycloud.numbers = []
  assert.equal((await ask({ action: 'connect', key: KEY })).error, 'no_number')
  ycloud.numbers = [{ phoneNumber: `+${SHOP}`, verifiedName: 'A' }, { phoneNumber: '+60100000050', verifiedName: 'B' }]
  assert.deepEqual((await ask({ action: 'connect', key: KEY })).numbers, [{ phone: SHOP, name: 'A' }, { phone: '60100000050', name: 'B' }])
  assert.equal((await rows('SELECT * FROM whatsapp_connections')).length, 0)
  ycloud.hooks = [{ id: 'someone-else', url: 'https://other.test/hook' }]
  for (let i = 0; i < 2; i++) assert.equal((await ask({ action: 'connect', key: KEY, phone: SHOP })).connected, true)
  assert.deepEqual(ycloud.hooks.map(h => h.url).sort(), ['https://other.test/hook', `https://project.test/functions/v1/whatsapp?w=${W}`])
  // The second number in the same account is not ours to show.
  await deliver(incoming('a', { to: '+60100000050' }))
  assert.equal(await chat(), undefined)
})

test('disconnecting stops messages, removes the key and our copy, and leaves ToyyibPay alone', async () => {
  await connect(); await deliver(incoming('a'))
  assert.equal((await ask({ action: 'disconnect' })).connected, false)
  assert.deepEqual([ycloud.hooks.length, (await rows('SELECT * FROM whatsapp_chats')).length, (await rows('SELECT * FROM whatsapp_messages')).length], [0, 0, 0])
  assert.deepEqual(await rows(`SELECT toyyibpay_secret_key, ycloud_api_key, ycloud_webhook_secret FROM workshop_secrets WHERE workshop_id = '${W}'`), [{ toyyibpay_secret_key: 'keep-me', ycloud_api_key: null, ycloud_webhook_secret: null }])
  assert.equal(await deliver(incoming('b')), 401)
})

test('pictures come through us with the key, and the key goes nowhere else', async () => {
  await connect()
  const link = 'https://api.ycloud.com/v2/whatsapp/media/download/1?sig=x'
  await deliver(incoming('a', { type: 'image', image: { link, caption: 'Kemik sini', mime_type: 'image/jpeg' } }))
  await deliver(incoming('b', { type: 'image', image: { link: 'https://api.ycloud.com.evil.test/x', mime_type: 'image/jpeg' } }))
  const open = (id, who = 'owner') => handle(new Request('https://project.test/functions/v1/whatsapp', { method: 'POST', headers: { Authorization: `Bearer ${who}` }, body: JSON.stringify({ action: 'media', id }) }))
  assert.equal((await chat()).last_kind, 'image')
  assert.equal(await (await open('wamid.a')).text(), 'picture')
  ycloud.media = () => new Response(null, { status: 302, headers: { location: 'https://cdn.example.test/p' } })
  assert.equal(await (await open('wamid.a')).text(), 'moved picture')
  assert.equal(ycloud.calls.at(-1).key, undefined)
  ycloud.calls = []
  assert.deepEqual(await (await open('wamid.b')).json(), { error: 'gone' })
  assert.deepEqual(await (await open('wamid.a', 'other')).json(), { error: 'off' })
  assert.equal(ycloud.calls.length, 0)
})

test('only the owner, and only their own workshop', async () => {
  await connect(); await deliver(incoming('a'))
  assert.equal((await ask({ action: 'send' }, 'nobody')).status, 401)
  assert.equal((await ask({ action: 'disconnect' }, 'worker')).status, 403)
  const as = async (role, uid, statement) => { await db.exec(`SELECT set_config('test.uid', '${uid}', false); SET ROLE ${role}`); try { return (await db.query(statement)).rows } finally { await db.exec('RESET ROLE') } }
  const seen = 'SELECT phone, body FROM whatsapp_messages'
  assert.equal((await as('authenticated', OWNER, seen)).length, 1)
  assert.equal((await as('authenticated', OTHER, seen)).length, 0)
  assert.equal((await as('authenticated', randomUUID(), 'SELECT * FROM whatsapp_chats')).length, 0)
  assert.equal((await as('authenticated', OWNER, `SELECT whatsapp_used('${W}') AS n`))[0].n, 0)
  assert.equal((await as('authenticated', OTHER, `SELECT whatsapp_used('${W}') AS n`))[0].n, null)
  assert.equal((await as('authenticated', OWNER, 'UPDATE whatsapp_chats SET unread = 0 RETURNING unread')).length, 1)
  assert.equal((await as('authenticated', OTHER, 'UPDATE whatsapp_chats SET unread = 5 RETURNING phone')).length, 0)
  for (const [role, bad] of [['anon', seen], ['anon', 'SELECT * FROM whatsapp_connections'], ['anon', `SELECT whatsapp_used('${W}')`], ['authenticated', 'SELECT media_url FROM whatsapp_messages'],
    ['authenticated', "UPDATE whatsapp_chats SET last_in_at = now()"], ['authenticated', 'UPDATE whatsapp_chats SET hidden = true'], ['anon', `SELECT whatsapp_hide('${W}', '${CUSTOMER}')`], ['authenticated', 'DELETE FROM whatsapp_messages'], ['authenticated', 'DELETE FROM whatsapp_replies'], ['authenticated', 'SELECT * FROM whatsapp_replies'],
    ['authenticated', `SELECT whatsapp_book('${W}', 'x', '${CUSTOMER}', 'x')`], ['authenticated', `SELECT whatsapp_known('${W}', '${CUSTOMER}')`]]) {
    await assert.rejects(as(role, OWNER, bad), /permission denied/, bad)
  }
  assert.deepEqual(await as('authenticated', OWNER, 'SELECT ycloud_api_key FROM workshop_secrets'), [])
})

test('every kind of message has something sensible to show', () => {
  const base = { id: '1', from: '+60100000001', to: '+60100000000', sendTime: new Date().toISOString() }
  const kind = (m) => { const r = readMessage({ ...base, ...m }, false); return r && [r.p_kind, r.p_body] }
  assert.deepEqual(kind({ type: 'button', button: { text: 'Ya' } }), ['text', 'Ya'])
  assert.deepEqual(kind({ type: 'interactive', interactive: { list_reply: { title: 'Cat penuh' } } }), ['text', 'Cat penuh'])
  assert.deepEqual(kind({ type: 'location', location: { name: 'Bengkel', address: 'Tanjung Malim' } }), ['location', 'Bengkel, Tanjung Malim'])
  assert.deepEqual(kind({ type: 'document', document: { filename: 'resit.pdf', link: 'x' } }), ['document', 'resit.pdf'])
  assert.deepEqual(kind({ type: 'audio', audio: { link: 'x' } }), ['audio', null])
  assert.deepEqual(kind({ type: 'unsupported' }), ['other', null])
  for (const skip of [{ type: 'reaction' }, { type: 'system' }, { type: 'text', groupId: 'g' }, { type: 'text', from: undefined }]) assert.equal(kind(skip), null)
})

test('the chat page: everyone in one list, whose car, who waits, and when a reply must go from their own WhatsApp', () => {
  const jobs = [{ id: 1, phone: '010-000 0001', owner: 'Faiz', archived: true, created_at: '2026-12-01' }, { id: 2, phone: '+60 10-000 0001', owner: 'Faiz', archived: false, created_at: '2026-11-01' }, { id: 3, phone: '', archived: false }]
  const now = Date.now(), at = (h) => new Date(now - h * 3600e3).toISOString()
  const list = listChats([
    { phone: CUSTOMER, name: 'F', last_at: at(1), last_in_at: at(1) }, { phone: '60100000002', name: 'Kawan', last_at: at(1), last_in_at: at(2) },
    { phone: STRANGER, name: null, last_at: at(3), last_in_at: null }, { phone: '60100000098', name: null, last_at: at(4), hidden: true }], jobs)
  assert.deepEqual(list.map(c => [c.title, c.cars.map(j => j.id), c.waiting]), [['Faiz', [2, 1], true], ['Kawan', [], false], ['010-000 0099', [], false]])
  assert.equal(prettyPhone('6591234567'), '+6591234567')
  assert.equal(replyBlock({ last_in_at: at(1) }, 999), null)
  assert.equal(replyBlock({ last_in_at: at(1) }, 1000), 'limit')
  assert.equal(replyBlock({ last_in_at: at(24) }, 0), 'closed')
  assert.equal(replyBlock({ last_in_at: null }, 0), 'closed')
  assert.equal(replyBlock({ last_in_at: at(1) }, 0, true), 'plan')
})

test('the menu shows Chats only once a number is connected, and always five tabs', () => {
  for (const connected of [null, false, undefined]) assert.equal(pagesFor(connected).some(p => p.to === '/chats'), false)
  assert.equal(pagesFor({ phone: SHOP }).some(p => p.to === '/chats'), true)
  assert.deepEqual([tabsFor(null).length, tabsFor({}).length], [5, 5])
  assert.ok(tabsFor(null).some(p => p.to === '/settings') && tabsFor({}).some(p => p.to === '/chats'))
})
