// WhatsApp for one workshop, through that workshop's own YCloud account.
//   POST ?w=<workshop id>  YCloud delivering a message (checked by its signature)
//   POST { action }        the owner: connect, disconnect, send, media (checked by login)
// The key never goes back to the browser, and message text never goes into the logs.
import { corsHeaders, corsResponse } from '../_shared/cors.ts'

const API = 'https://api.ycloud.com/v2'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EVENTS = ['whatsapp.inbound_message.received', 'whatsapp.message.updated', 'whatsapp.smb.message.created', 'whatsapp.smb.message.echoes']
const MEDIA = ['image', 'sticker', 'audio', 'video', 'document']
const STATUSES = ['accepted', 'sent', 'delivered', 'read', 'failed']
const MAX_MEDIA = 16 * 1024 * 1024

type Env = (key: string) => string | undefined
const digits = (value: unknown) => String(value ?? '').replace(/\D/g, '')
const text = (value: unknown) => typeof value === 'string' && value.trim() ? value : null

// "t=<seconds>,s=<hex>" over "<t>.<raw body>". crypto.subtle.verify compares in constant time.
export async function signedByYCloud(raw: Uint8Array, header: string | null, secret: string, now = Date.now()) {
  const part = (key: string) => (header ?? '').split(',').map(p => p.trim().split('=')).filter(([k]) => k === key).map(([, v]) => v ?? '')
  const [t, ...more] = part('t')
  if (more.length || !/^\d{1,12}$/.test(t ?? '') || Math.abs(now / 1000 - Number(t)) > 300) return false
  const bytes = new TextEncoder()
  const prefix = bytes.encode(`${t}.`)
  const signed = new Uint8Array(prefix.length + raw.length)
  signed.set(prefix); signed.set(raw, prefix.length)
  const key = await crypto.subtle.importKey('raw', bytes.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  for (const s of part('s')) {
    if (/^[0-9a-f]{64}$/i.test(s) && await crypto.subtle.verify('HMAC', key, Uint8Array.from(s.match(/../g)!, h => parseInt(h, 16)), signed)) return true
  }
  return false
}

// What to keep of a message; null = nothing to show (reactions, group chats, hidden numbers).
export function readMessage(m: any, fromMe: boolean) {
  const phone = digits(fromMe ? m?.to : m?.from)
  const id = text(m?.wamid) ?? text(m?.id)
  if (!m || !id || !phone || m.groupId || ['reaction', 'system'].includes(m.type)) return null
  const media = MEDIA.includes(m.type) ? m[m.type] : null
  const place = m.location
  const body = media ? text(media.caption) ?? (m.type === 'document' ? text(media.filename) : null)
    : text(m.text?.body) ?? text(m.button?.text) ?? text(m.interactive?.button_reply?.title) ?? text(m.interactive?.list_reply?.title)
      ?? (place ? text([place.name, place.address].filter(Boolean).join(', ')) : null)
  const sent = Date.parse(m.sendTime ?? m.createTime)
  return {
    p_id: id, p_phone: phone, p_name: fromMe ? null : text(m.customerProfile?.name)?.slice(0, 80) ?? null, p_from_me: fromMe,
    p_kind: media || place ? m.type : body ? 'text' : 'other', p_body: body,
    p_media_url: text(media?.link), p_media_type: text(media?.mime_type)?.split(';')[0] ?? null,
    // A wrong clock must not keep the 24-hour window open.
    p_sent_at: new Date(Math.min(Number.isNaN(sent) ? Date.now() : sent, Date.now())).toISOString(),
  }
}

async function receive(req: Request, client: any, workshopId: string) {
  const refuse = () => new Response('Unauthorized', { status: 401 })
  if (!UUID.test(workshopId)) return refuse()
  if (Number(req.headers.get('content-length')) > 1024 * 1024) return new Response('Too large', { status: 413 })
  const raw = new Uint8Array(await req.arrayBuffer())
  const { data: saved, error } = await client.from('workshop_secrets').select('ycloud_webhook_secret').eq('workshop_id', workshopId).maybeSingle()
  if (error) return new Response('Try again', { status: 503 })
  if (!saved?.ycloud_webhook_secret || !await signedByYCloud(raw, req.headers.get('YCloud-Signature'), saved.ycloud_webhook_secret)) return refuse()

  let event: any
  try { event = JSON.parse(new TextDecoder().decode(raw)) } catch { return new Response('Bad request', { status: 400 }) }
  const done = () => new Response(null, { status: 204 })
  const { data: connection, error: missing } = await client.from('whatsapp_connections').select('phone').eq('workshop_id', workshopId).maybeSingle()
  if (missing) return new Response('Try again', { status: 503 })
  // The account can hold a second number; only the connected one belongs here.
  const ours = (number: unknown) => !!connection && digits(number) === connection.phone

  let result: any = {}
  if (event?.type === 'whatsapp.message.updated') {
    const m = event.whatsappMessage
    if (ours(m?.from) && STATUSES.includes(m.status)) {
      result = await client.rpc('whatsapp_status', {
        p_ws: workshopId, p_id: text(m.externalId) ?? '', p_status: m.status, p_charged: m.pricingType === 'regular' && m.status !== 'failed',
      })
    }
  } else if (EVENTS.includes(event?.type)) {
    const fromMe = event.type !== 'whatsapp.inbound_message.received'
    const m = fromMe ? event.whatsappMessage : event.whatsappInboundMessage
    const message = ours(fromMe ? m?.from : m?.to) ? readMessage(m, fromMe) : null
    if (message) result = await client.rpc('whatsapp_receive', { p_ws: workshopId, ...message })
  }
  // Not saved: a 503 makes YCloud deliver it again.
  if (result.error) { console.error('WhatsApp message not saved:', result.error.code); return new Response('Try again', { status: 503 }) }
  return done()
}

export async function handleWhatsApp(req: Request, client: any, env: Env, fetcher: typeof fetch = fetch) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return corsResponse({ error: 'method' }, 405)
  try {
    const w = new URL(req.url).searchParams.get('w')
    if (w !== null) return await receive(req, client, w)

    const token = req.headers.get('Authorization')?.replace(/^Bearer /i, '')
    const { data: login } = token ? await client.auth.getUser(token) : { data: null }
    if (!login?.user) return corsResponse({ error: 'login' }, 401)
    const { data: workshop } = await client.from('workshops').select('id').eq('owner_id', login.user.id).maybeSingle()
    if (!workshop) return corsResponse({ error: 'owner' }, 403)
    const body = await req.json().catch(() => ({}))
    return await owner(body ?? {}, workshop.id, client, env, fetcher)
  } catch (error) {
    console.error('WhatsApp request failed:', (error as Error)?.name)
    return corsResponse({ error: 'failed' }, 500)
  }
}

// Answers the app can explain are 200 with { error }: supabase-js hides the body of anything else.
async function owner(body: any, ws: string, client: any, env: Env, fetcher: typeof fetch) {
  const ycloud = (key: string, path: string, method = 'GET', data?: unknown) => fetcher(`${API}${path}`, {
    method, headers: { 'X-API-Key': key, ...(data ? { 'Content-Type': 'application/json' } : {}) },
    ...(data ? { body: JSON.stringify(data) } : {}), signal: AbortSignal.timeout(20000),
  })
  const save = async (query: any) => { const { error } = await query; if (error) throw new Error('database') }
  const { data: saved } = await client.from('workshop_secrets').select('ycloud_api_key, ycloud_webhook_id').eq('workshop_id', ws).maybeSingle()

  if (body.action === 'connect') {
    const key = text(body.key)?.trim()
    if (!key || !/^[\w.-]{16,200}$/.test(key)) return corsResponse({ error: 'key' })
    const list = await ycloud(key, '/whatsapp/phoneNumbers?limit=100').catch(() => null)
    if (!list) return corsResponse({ error: 'ycloud' })
    if (!list.ok) return corsResponse({ error: [401, 403].includes(list.status) ? 'key' : 'ycloud' })
    const numbers = ((await list.json())?.items ?? []).map((n: any) => ({ phone: digits(n.phoneNumber), name: text(n.verifiedName) })).filter((n: any) => n.phone)
    if (!numbers.length) return corsResponse({ error: 'no_number' })
    const chosen = numbers.length === 1 ? numbers[0] : numbers.find((n: any) => n.phone === digits(body.phone))
    if (!chosen) return corsResponse({ numbers })

    // Our address at YCloud, once: an earlier one would deliver everything twice.
    const url = `${env('SUPABASE_URL')}/functions/v1/whatsapp?w=${ws}`
    const existing = await ycloud(key, '/webhookEndpoints?limit=100')
    for (const old of existing.ok ? (await existing.json())?.items ?? [] : []) {
      if (old.url === url) await ycloud(key, `/webhookEndpoints/${encodeURIComponent(old.id)}`, 'DELETE')
    }
    const made = await ycloud(key, '/webhookEndpoints', 'POST', { url, enabledEvents: EVENTS, description: 'Digital Depot', status: 'active' })
    const hook = made.ok ? await made.json() : null
    if (!text(hook?.id) || !text(hook?.secret)) return corsResponse({ error: 'webhook' })

    // A different number starts empty: its chats belong to other people.
    await save(client.from('whatsapp_connections').delete().eq('workshop_id', ws).neq('phone', chosen.phone))
    await save(client.from('workshop_secrets').upsert({ workshop_id: ws, ycloud_api_key: key, ycloud_webhook_id: hook.id, ycloud_webhook_secret: hook.secret, updated_at: new Date().toISOString() }))
    await save(client.from('whatsapp_connections').upsert({ workshop_id: ws, phone: chosen.phone, name: chosen.name }))
    return corsResponse({ connected: true })
  }

  if (body.action === 'disconnect') {
    // Our side stops whatever YCloud answers: without the secret nothing more is accepted.
    if (saved?.ycloud_api_key && saved.ycloud_webhook_id) await ycloud(saved.ycloud_api_key, `/webhookEndpoints/${encodeURIComponent(saved.ycloud_webhook_id)}`, 'DELETE').catch(() => null)
    await save(client.from('workshop_secrets').update({ ycloud_api_key: null, ycloud_webhook_id: null, ycloud_webhook_secret: null }).eq('workshop_id', ws))
    await save(client.from('whatsapp_connections').delete().eq('workshop_id', ws))
    return corsResponse({ connected: false })
  }

  const { data: connection } = await client.from('whatsapp_connections').select('phone').eq('workshop_id', ws).maybeSingle()
  if (!connection || !saved?.ycloud_api_key) return corsResponse({ error: 'off' })

  if (body.action === 'send') {
    const message = text(body.text)?.trim(), to = digits(body.phone)
    if (!message || message.length > 4096 || !to || !UUID.test(body.id ?? '')) return corsResponse({ error: 'invalid' })
    const { data: booked, error } = await client.rpc('whatsapp_book', { p_ws: ws, p_id: body.id, p_phone: to, p_body: message })
    if (error) throw new Error('database')
    if (booked === 'duplicate') return corsResponse({ sent: true })
    if (booked !== 'ok') return corsResponse({ error: booked })
    const mark = (status: string) => client.rpc('whatsapp_status', { p_ws: ws, p_id: body.id, p_status: status, p_charged: false })
    let answer: Response
    try {
      answer = await ycloud(saved.ycloud_api_key, '/whatsapp/messages/sendDirectly', 'POST',
        { from: `+${connection.phone}`, to: `+${to}`, type: 'text', text: { body: message }, externalId: body.id })
    } catch {
      // No answer: it may still have gone out, so leave it "sending". YCloud's update settles it.
      return corsResponse({ sent: true, unsure: true })
    }
    if (answer.ok) { await mark('accepted'); return corsResponse({ sent: true }) }
    await mark('failed')
    const code = (await answer.json().catch(() => null))?.error?.code
    console.error('YCloud refused a reply:', answer.status, code)
    // An empty wallet means YCloud no longer sees the reply as free.
    return corsResponse({ error: code === 'BALANCE_INSUFFICIENT' ? 'limit' : 'refused' })
  }

  if (body.action === 'media') {
    const { data: m } = await client.from('whatsapp_messages').select('media_url').eq('workshop_id', ws).eq('id', String(body.id ?? '')).maybeSingle()
    // The key is sent along, so only ever to YCloud itself, not to wherever it forwards us.
    if (!m?.media_url || new URL(m.media_url).origin !== new URL(API).origin) return corsResponse({ error: 'gone' })
    const signal = AbortSignal.timeout(20000)
    let file = await fetcher(m.media_url, { headers: { 'X-API-Key': saved.ycloud_api_key }, redirect: 'manual', signal }).catch(() => null)
    const moved = file && file.status >= 300 && file.status < 400 && file.headers.get('location')
    if (moved) file = await fetcher(new URL(moved, API).href, { signal }).catch(() => null)
    if (!file?.ok || Number(file.headers.get('content-length')) > MAX_MEDIA) return corsResponse({ error: 'gone' })
    return new Response(file.body, { headers: { ...corsHeaders, 'Content-Type': 'application/octet-stream' } })
  }
  return corsResponse({ error: 'invalid' }, 400)
}
