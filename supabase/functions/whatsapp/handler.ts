// WhatsApp for every workshop, through Digital Depot's one YCloud partner account.
//   POST ?from=ycloud  YCloud delivering a message or a new connection (checked by its signature)
//   POST { action }    the owner: connect, status, disconnect, send, media (checked by login)
// All numbers sit in the same account, so whose is whose is checked here, never assumed.
// The key never goes back to the browser, and message text never goes into the logs.
import { corsHeaders, corsResponse } from '../_shared/cors.ts'

const API = 'https://api.ycloud.com/v2'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CONNECT = 'https://connect.ycloud.com'
const MESSAGES = ['whatsapp.inbound_message.received', 'whatsapp.smb.message.created', 'whatsapp.smb.message.echoes']
const EVENTS = [...MESSAGES, 'whatsapp.message.updated', 'whatsapp.business_account.updated', 'whatsapp.business_account.deleted', 'whatsapp.phone_number.deleted']
// ponytail: the free partner plan's ceiling. Raise it when we pay for the bigger one.
const MAX_WORKSHOPS = 10
const LINK_HOURS = 3 // YCloud's link works for two
const MEDIA = ['image', 'sticker', 'audio', 'video', 'document']
const STATUSES = ['accepted', 'sent', 'delivered', 'read', 'failed']
const MAX_MEDIA = 16 * 1024 * 1024

type Env = (key: string) => string | undefined
type YCloud = (path: string, method?: string, data?: unknown) => Promise<Response>
const ycloudWith = (env: Env, fetcher: typeof fetch): YCloud => (path, method = 'GET', data) => fetcher(`${API}${path}`, {
  method, headers: { 'X-API-Key': env('YCLOUD_API_KEY') ?? '', ...(data ? { 'Content-Type': 'application/json' } : {}) },
  ...(data ? { body: JSON.stringify(data) } : {}), signal: AbortSignal.timeout(20000),
})
const save = async (query: any) => { const { error } = await query; if (error) throw new Error('database') }
const pending = (askedAt: unknown) => !!askedAt && Date.now() - Date.parse(String(askedAt)) < LINK_HOURS * 3600e3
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

// The numbers in the WhatsApp account this workshop scanned; null when YCloud does not answer.
async function numbersOf(ycloud: YCloud, waba: string) {
  const list = await ycloud(`/whatsapp/phoneNumbers?limit=100&filter.wabaId=${encodeURIComponent(waba)}`).catch(() => null)
  if (!list?.ok) return null
  // Filtered again here: a filter that is ever ignored would hand over another workshop's number.
  return ((await list.json())?.items ?? []).filter((n: any) => n.wabaId === waba)
    .map((n: any) => ({ phone: digits(n.phoneNumber), name: text(n.verifiedName) })).filter((n: any) => n.phone)
}

// False when the number is already connected to another workshop.
async function switchOn(client: any, ws: string, number: { phone: string; name: string | null }) {
  const { error } = await client.from('whatsapp_connections').upsert({ workshop_id: ws, phone: number.phone, name: number.name })
  if (error && error.code !== '23505') throw new Error('database')
  return !error
}

// The workshop scanned the code. Only one that asked for it, and only for the link we gave it.
async function added(client: any, ycloud: YCloud, ws: string, waba: string) {
  if (!UUID.test(ws)) return
  const { data: saved } = await client.from('workshop_secrets').select('ycloud_asked_at').eq('workshop_id', ws).maybeSingle()
  if (!pending(saved?.ycloud_asked_at)) return
  await save(client.from('workshop_secrets').update({ ycloud_waba_id: waba, ycloud_asked_at: null }).eq('workshop_id', ws))
  // Anything but exactly one number is finished by the owner on the page ("status").
  const numbers = await numbersOf(ycloud, waba)
  if (numbers?.length === 1) await switchOn(client, ws, numbers[0])
}

async function receive(req: Request, client: any, ycloud: YCloud) {
  const refuse = () => new Response('Unauthorized', { status: 401 })
  const again = () => new Response('Try again', { status: 503 }) // YCloud delivers it once more
  if (Number(req.headers.get('content-length')) > 1024 * 1024) return new Response('Too large', { status: 413 })
  const raw = new Uint8Array(await req.arrayBuffer())
  const { data: account, error } = await client.from('whatsapp_account').select('webhook_secret').eq('id', true).maybeSingle()
  if (error) return again()
  if (!account?.webhook_secret || !await signedByYCloud(raw, req.headers.get('YCloud-Signature'), account.webhook_secret)) return refuse()

  let event: any
  try { event = JSON.parse(new TextDecoder().decode(raw)) } catch { return new Response('Bad request', { status: 400 }) }
  const done = () => new Response(null, { status: 204 })
  // Whose number is it? None of ours: nothing is kept.
  const workshopOf = async (number: unknown) => {
    const { data, error: missing } = await client.from('whatsapp_connections').select('workshop_id').eq('phone', digits(number)).maybeSingle()
    if (missing) throw new Error('database')
    return data?.workshop_id
  }
  // Older than the connection = about an earlier one, delivered late.
  const switchOff = (column: string, value: string) =>
    save(client.from('whatsapp_connections').delete().eq(column, value).lt('connected_at', event.createTime ?? new Date().toISOString()))

  try {
    let result: any = {}
    if (event?.type === 'whatsapp.message.updated') {
      const m = event.whatsappMessage
      const ws = STATUSES.includes(m?.status) && await workshopOf(m.from)
      if (ws) {
        result = await client.rpc('whatsapp_status', {
          p_ws: ws, p_id: text(m.externalId) ?? '', p_status: m.status, p_charged: m.pricingType === 'regular' && m.status !== 'failed',
        })
      }
    } else if (MESSAGES.includes(event?.type)) {
      const fromMe = event.type !== 'whatsapp.inbound_message.received'
      const m = fromMe ? event.whatsappMessage : event.whatsappInboundMessage
      const message = readMessage(m, fromMe)
      const ws = message && await workshopOf(fromMe ? m.from : m.to)
      if (ws) result = await client.rpc('whatsapp_receive', { p_ws: ws, ...message })
    } else if (event?.type === 'whatsapp.phone_number.deleted') {
      await switchOff('phone', digits(event.whatsappPhoneNumber?.phoneNumber))
    } else if (String(event?.type).startsWith('whatsapp.business_account.')) {
      const waba = text(event.whatsappBusinessAccount?.id), what = event.whatsappBusinessAccount?.updateEvent
      if (waba && what === 'PARTNER_ADDED') await added(client, ycloud, String(event.whatsappBusinessAccount.partnerCustomerId), waba)
      else if (waba && (what === 'PARTNER_REMOVED' || event.type.endsWith('.deleted'))) {
        const { data: owners, error: missing } = await client.from('workshop_secrets').select('workshop_id').eq('ycloud_waba_id', waba)
        if (missing) return again()
        for (const { workshop_id } of owners) {
          await switchOff('workshop_id', workshop_id)
          const { data: still } = await client.from('whatsapp_connections').select('phone').eq('workshop_id', workshop_id).maybeSingle()
          // Really gone: coming back needs a new scan.
          if (!still) await save(client.from('workshop_secrets').update({ ycloud_waba_id: null }).eq('workshop_id', workshop_id))
        }
      }
    }
    if (result.error) { console.error('WhatsApp message not saved:', result.error.code); return again() }
  } catch (e) {
    console.error('WhatsApp notice not handled:', (e as Error)?.name); return again()
  }
  return done()
}

export async function handleWhatsApp(req: Request, client: any, env: Env, fetcher: typeof fetch = fetch) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return corsResponse({ error: 'method' }, 405)
  try {
    const ycloud = ycloudWith(env, fetcher)
    if (new URL(req.url).searchParams.has('from')) return await receive(req, client, ycloud)

    const token = req.headers.get('Authorization')?.replace(/^Bearer /i, '')
    const { data: login } = token ? await client.auth.getUser(token) : { data: null }
    if (!login?.user) return corsResponse({ error: 'login' }, 401)
    const { data: workshop } = await client.from('workshops').select('id, trial_ends_at, paid_until').eq('owner_id', login.user.id).maybeSingle()
    if (!workshop) return corsResponse({ error: 'owner' }, 403)
    const body = await req.json().catch(() => ({}))
    return await owner(body ?? {}, workshop, client, ycloud, env, fetcher)
  } catch (error) {
    console.error('WhatsApp request failed:', (error as Error)?.name)
    return corsResponse({ error: 'failed' }, 500)
  }
}

// Which step YCloud refused and its answer, e.g. "link 403 FORBIDDEN". Shown to the owner, so
// a screenshot is enough to find the cause; YCloud's own words stay in the log.
async function refusal(step: string, answer: Response | null) {
  const error = answer && (await answer.json().catch(() => null))?.error
  const why = [step, answer?.status ?? 'timeout', text(error?.code)].filter(Boolean).join(' ')
  console.error('YCloud refused:', why, text(error?.message)?.slice(0, 200) ?? '')
  return why
}

// One address for the whole account. Checked on every connect, so one removed or changed at YCloud comes back.
// Null when it is ready, otherwise why not.
async function listening(client: any, ycloud: YCloud, env: Env) {
  const url = `${env('SUPABASE_URL')}/functions/v1/whatsapp?from=ycloud`
  const { data: account } = await client.from('whatsapp_account').select('webhook_id').eq('id', true).maybeSingle()
  const list = await ycloud('/webhookEndpoints?limit=100').catch(() => null)
  if (!list?.ok) return refusal('webhooks', list)
  const ours = ((await list.json())?.items ?? []).filter((h: any) => h.url === url)
  if (ours.some((h: any) => h.id === account?.webhook_id && h.status === 'active' && EVENTS.every(e => h.enabledEvents?.includes(e)))) return null
  for (const old of ours) await ycloud(`/webhookEndpoints/${encodeURIComponent(old.id)}`, 'DELETE')
  const made = await ycloud('/webhookEndpoints', 'POST', { url, enabledEvents: EVENTS, description: 'Digital Depot', status: 'active' }).catch(() => null)
  const hook = made?.ok ? await made.json() : null
  if (!text(hook?.id) || !text(hook?.secret)) return refusal('webhook', made)
  await save(client.from('whatsapp_account').upsert({ id: true, webhook_id: hook.id, webhook_secret: hook.secret }))
  return null
}

// Answers the app can explain are 200 with { error }: supabase-js hides the body of anything else.
async function owner(body: any, workshop: any, client: any, ycloud: YCloud, env: Env, fetcher: typeof fetch) {
  const ws = workshop.id
  const { data: connection } = await client.from('whatsapp_connections').select('phone').eq('workshop_id', ws).maybeSingle()

  if (body.action === 'connect') {
    if (connection) return corsResponse({ connected: true })
    if (body.agreed !== true) return corsResponse({ error: 'invalid' })
    // Same rule as planStatus in src/lib/plan.js.
    const past = (at: string | null) => !at || Date.parse(at) <= Date.now()
    if (workshop.trial_ends_at && past(workshop.trial_ends_at) && past(workshop.paid_until)) return corsResponse({ error: 'plan' })
    const why = env('YCLOUD_API_KEY') ? await listening(client, ycloud, env) : 'no key'
    if (why) return corsResponse({ error: 'ycloud', why })
    const { data: saved } = await client.from('workshop_secrets').select('ycloud_waba_id').eq('workshop_id', ws).maybeSingle()
    if (!saved?.ycloud_waba_id) {
      const all = await ycloud('/whatsapp/businessAccounts?limit=1&includeTotal=true')
      if (all.ok && (await all.json())?.total >= MAX_WORKSHOPS) { console.error('YCloud plan is full'); return corsResponse({ error: 'full' }) }
    }
    const made = await ycloud('/partner/embeddedSignup/links', 'POST', { partnerCustomerId: ws, onboardingType: 'WHATSAPP_BUSINESS_APP', locale: 'en_US' }).catch(() => null)
    const url = made?.ok ? (await made.json())?.onboardingUrl : null
    if (!URL.canParse(url) || new URL(url).origin !== CONNECT) return corsResponse({ error: 'ycloud', why: await refusal('link', made) })
    await save(client.from('workshop_secrets').upsert({ workshop_id: ws, ycloud_asked_at: new Date().toISOString() }))
    return corsResponse({ url })
  }

  // Asked by the page while the owner scans, and to finish by hand what the notice could not.
  if (body.action === 'status') {
    if (connection) return corsResponse({ connected: true })
    const { data: saved } = await client.from('workshop_secrets').select('ycloud_waba_id, ycloud_asked_at').eq('workshop_id', ws).maybeSingle()
    const numbers = saved?.ycloud_waba_id ? await numbersOf(ycloud, saved.ycloud_waba_id) : []
    if (!numbers) return corsResponse({ error: 'ycloud' })
    const chosen = body.phone && numbers.find((n: any) => n.phone === digits(body.phone))
    if (chosen) return corsResponse(await switchOn(client, ws, chosen) ? { connected: true } : { error: 'taken' })
    return corsResponse({ waiting: pending(saved?.ycloud_asked_at), numbers })
  }

  if (body.action === 'disconnect') {
    // Our copy goes, and whatever YCloud still delivers for this number is no longer anyone's here.
    await save(client.from('workshop_secrets').update({ ycloud_asked_at: null }).eq('workshop_id', ws))
    await save(client.from('whatsapp_connections').delete().eq('workshop_id', ws))
    return corsResponse({ connected: false })
  }

  if (!connection) return corsResponse({ error: 'off' })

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
      answer = await ycloud('/whatsapp/messages/sendDirectly', 'POST',
        { from: `+${connection.phone}`, to: `+${to}`, type: 'text', text: { body: message }, externalId: body.id })
    } catch {
      // No answer: it may still have gone out, so leave it "sending". YCloud's update settles it.
      return corsResponse({ sent: true, unsure: true })
    }
    if (answer.ok) { await mark('accepted'); return corsResponse({ sent: true }) }
    await mark('failed')
    const code = (await answer.json().catch(() => null))?.error?.code
    console.error('YCloud refused a reply:', answer.status, code)
    // YCloud wants money for a reply that should be free: our account to look at, not the workshop's limit.
    return corsResponse({ error: code === 'BALANCE_INSUFFICIENT' ? 'paused' : 'refused' })
  }

  if (body.action === 'media') {
    const { data: m } = await client.from('whatsapp_messages').select('media_url').eq('workshop_id', ws).eq('id', String(body.id ?? '')).maybeSingle()
    // The key is sent along, so only ever to YCloud itself, not to wherever it forwards us.
    if (!m?.media_url || new URL(m.media_url).origin !== new URL(API).origin) return corsResponse({ error: 'gone' })
    const signal = AbortSignal.timeout(20000)
    let file = await fetcher(m.media_url, { headers: { 'X-API-Key': env('YCLOUD_API_KEY') ?? '' }, redirect: 'manual', signal }).catch(() => null)
    const moved = file && file.status >= 300 && file.status < 400 && file.headers.get('location')
    if (moved) file = await fetcher(new URL(moved, API).href, { signal }).catch(() => null)
    if (!file?.ok || Number(file.headers.get('content-length')) > MAX_MEDIA) return corsResponse({ error: 'gone' })
    return new Response(file.body, { headers: { ...corsHeaders, 'Content-Type': 'application/octet-stream' } })
  }
  return corsResponse({ error: 'invalid' }, 400)
}
