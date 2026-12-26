import test, { before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { pagesFor, tabsFor } from '../src/lib/pages.js'
import { prettyPhone, replyBlock, sortChats } from '../src/lib/whatsapp.js'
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
    CREATE TABLE workshops (id uuid PRIMARY KEY, owner_id uuid, name text);
    CREATE TABLE workshop_secrets (workshop_id uuid PRIMARY KEY REFERENCES workshops ON DELETE CASCADE, toyyibpay_secret_key text, updated_at timestamptz);
    ALTER TABLE workshop_secrets ENABLE ROW LEVEL SECURITY;
    CREATE TABLE jobs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workshop_id uuid REFERENCES workshops, phone text);
    CREATE TABLE quotations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workshop_id uuid REFERENCES workshops, customer_phone text);
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role, authenticated;
    INSERT INTO workshops VALUES ('${W}', '${OWNER}', 'Bengkel Contoh'), ('${W2}', '${OTHER}', 'Bengkel Lain');
  `)
  await db.exec(await sql('20261227200000_whatsapp_inbox.sql'))
  await db.exec(await sql('20261227200000_whatsapp_inbox.sql')) // safe to run twice
})
beforeEach(async () => {
  await db.exec(`RESET ROLE; SELECT set_config('test.uid', '', false);
    DELETE FROM whatsapp_connections; DELETE FROM workshop_secrets; DELETE FROM jobs; DELETE FROM quotations;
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

test('what a stranger writes is never saved, and private chats from the phone leave no trace', async () => {
  await connect()
  await deliver(incoming('a', { from: `+${STRANGER}`, customerProfile: { name: 'Kawan' }, text: { body: 'rahsia' } }))
  const c = await chat(STRANGER)
  assert.deepEqual([c.name, c.last_text, c.last_kind, c.unread], ['Kawan', null, null, 0])
  await deliver(fromPhone('b', { to: '+60100000098', text: { body: 'rahsia juga' } }))
  assert.equal(await chat('60100000098'), undefined)
  assert.doesNotMatch(JSON.stringify([await rows('SELECT * FROM whatsapp_chats'), await rows('SELECT * FROM whatsapp_messages')]), /rahsia/)
  // Hidden once, hidden for good, name gone too.
  await db.exec(`UPDATE whatsapp_chats SET hidden = true, name = NULL WHERE phone = '${STRANGER}'`)
  await deliver(incoming('c', { from: `+${STRANGER}` }))
  assert.deepEqual([(await chat(STRANGER)).hidden, (await chat(STRANGER)).name], [true, null])
  // Written down as a customer (a quotation is enough): their next message shows.
  await db.exec(`INSERT INTO quotations (workshop_id, customer_phone) VALUES ('${W}', '+60 10-000 0099')`)
  await deliver(incoming('d', { from: `+${STRANGER}` }))
  assert.deepEqual([(await chat(STRANGER)).hidden, (await chat(STRANGER)).last_text], [false, 'Kereta dah siap?'])
})

test('a stranger who goes quiet for 14 days is forgotten', async () => {
  await connect()
  await deliver(incoming('a', { from: `+${STRANGER}`, sendTime: hoursAgo(24 * 15) }))
  await deliver(incoming('b', { sendTime: hoursAgo(24 * 15) }))
  await deliver(incoming('c', { from: '+60100000097' }))
  assert.deepEqual((await rows('SELECT phone FROM whatsapp_chats ORDER BY phone')).map(c => c.phone), [CUSTOMER, '60100000097'])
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

test('no reply after 24 hours, to a stranger, or when nothing is connected', async () => {
  assert.equal((await send()).error, 'off')
  await connect()
  assert.equal((await send()).error, 'unknown')
  await deliver(incoming('a', { sendTime: hoursAgo(24) }))
  assert.equal((await send()).error, 'closed')
  await deliver(incoming('b', { from: `+${STRANGER}` }))
  assert.equal((await ask({ action: 'send', phone: STRANGER, text: 'Hai', id: randomUUID() })).error, 'unknown')
  // A clock running ahead must not keep the 24 hours open for longer.
  await deliver(incoming('c', { sendTime: hoursAgo(-48) }))
  assert.ok((await chat()).last_in_at <= new Date())
  assert.equal((await send()).sent, true)
  assert.equal(ycloud.calls.filter(c => c.path.endsWith('sendDirectly')).length, 1)
})

test('reply 1,001 is never sent, even when two people press at once', async () => {
  await connect(); await deliver(incoming('a'))
  const fill = (n, status, via = 'crm') => db.exec(`INSERT INTO whatsapp_messages (workshop_id, id, phone, from_me, via, kind, status, sent_at) SELECT '${W}', '${status}${via}' || g, '${CUSTOMER}', true, '${via}', 'text', '${status}', now() FROM generate_series(1, ${n}) g`)
  await fill(999, 'delivered'); await fill(50, 'failed'); await fill(50, 'sent', 'phone')
  const both = await Promise.all([send(), send()])
  assert.deepEqual(both.map(r => r.error ?? 'sent').sort(), ['limit', 'sent'])
  assert.equal(ycloud.calls.filter(c => c.path.endsWith('sendDirectly')).length, 1)
  // Two months ago does not count.
  await db.exec(`UPDATE whatsapp_messages SET sent_at = now() - interval '62 days' WHERE via = 'crm'`)
  assert.equal((await send()).sent, true)
})

test('the first sign of a charge, or an empty wallet, stops replies from here', async () => {
  await connect(); await deliver(incoming('a'))
  const { id } = await send()
  await deliver(update(id, 'delivered', { pricingType: 'regular' }))
  assert.equal((await send()).error, 'limit')
  await db.exec('UPDATE whatsapp_connections SET charged_at = NULL')
  ycloud.send = () => Response.json({ error: { code: 'BALANCE_INSUFFICIENT', message: 'private detail' } }, { status: 403 })
  const refused = await send()
  assert.deepEqual([refused.error, (await rows(`SELECT status FROM whatsapp_messages WHERE id = '${refused.id}'`))[0].status], ['limit', 'failed'])
  assert.doesNotMatch(JSON.stringify(refused), /private/)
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
  assert.equal((await as('authenticated', OTHER, 'UPDATE whatsapp_chats SET hidden = true RETURNING phone')).length, 0)
  for (const [role, bad] of [['anon', seen], ['anon', 'SELECT * FROM whatsapp_connections'], ['anon', `SELECT whatsapp_used('${W}')`], ['authenticated', 'SELECT media_url FROM whatsapp_messages'],
    ['authenticated', "UPDATE whatsapp_chats SET last_in_at = now()"], ['authenticated', 'DELETE FROM whatsapp_messages'], ['authenticated', `UPDATE whatsapp_connections SET charged_at = NULL`],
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

test('the chat page: who is a customer, whose car, and when a reply must go from their own WhatsApp', () => {
  const jobs = [{ id: 1, phone: '010-000 0001', owner: 'Faiz', archived: true, created_at: '2026-12-01' }, { id: 2, phone: '+60 10-000 0001', owner: 'Faiz', archived: false, created_at: '2026-11-01' }, { id: 3, phone: '', archived: false }]
  const at = (h) => hoursAgo(h)
  const { customers, strangers } = sortChats([
    { phone: CUSTOMER, name: 'F', last_kind: 'text' }, { phone: '60100000002', name: 'Quoted', last_kind: 'text' },
    { phone: STRANGER, name: null, last_kind: null }, { phone: '60100000098', name: 'Kawan', last_kind: null, hidden: true }], jobs)
  assert.deepEqual(customers.map(c => [c.title, c.cars.map(j => j.id)]), [['Faiz', [2, 1]], ['Quoted', []]])
  assert.deepEqual(strangers.map(c => c.title), ['010-000 0099'])
  assert.equal(prettyPhone('6591234567'), '+6591234567')
  assert.equal(replyBlock({ last_in_at: at(1) }, 999), null)
  assert.equal(replyBlock({ last_in_at: at(1) }, 1000), 'limit')
  assert.equal(replyBlock({ last_in_at: at(24) }, 0), 'closed')
  assert.equal(replyBlock({ last_in_at: null }, 0), 'closed')
})

test('the menu shows Chats only once a number is connected, and always five tabs', () => {
  for (const connected of [null, false, undefined]) assert.equal(pagesFor(connected).some(p => p.to === '/chats'), false)
  assert.equal(pagesFor({ phone: SHOP }).some(p => p.to === '/chats'), true)
  assert.deepEqual([tabsFor(null).length, tabsFor({}).length], [5, 5])
  assert.ok(tabsFor(null).some(p => p.to === '/settings') && tabsFor({}).some(p => p.to === '/chats'))
})
