// The demo workshop: the real app on made-up data that never leaves the visitor's browser.
// supabase.js sends every request here instead of to the server, so nothing can reach it.
// Real Malaysian plates never use the letters I and O: these belong to nobody.
import { SPRAY_STAGES } from '../constants.js'
import { received } from './daily.js'

const DAY = 86400_000, KEY = 'demo_db'
const USER = 'dddddddd-0000-4000-8000-000000000001', WS = 'dddddddd-0000-4000-8000-000000000002'
const ago = (days) => new Date(Date.now() - days * DAY).toISOString()
const id = () => crypto.randomUUID()

// A drawn car for the photos: base colour, and grey filler where the damage was.
const picture = (color, patch) => 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 400 300"><rect width="400" height="300" fill="#dfe4e8"/><rect y="214" width="400" height="86" fill="#b9c1c7"/><ellipse cx="205" cy="232" rx="172" ry="9" fill="#000" opacity=".18"/><path d="M34 218q-8-44 32-54l54-10q34-46 88-46h26q44 0 76 46l36 8q28 8 26 56z" fill="${color}"/><path d="M134 154q28-34 68-34h4v34zm84-34h16q34 0 58 34h-74z" fill="#2b3640"/>${patch ? `<path d="M226 168q34-10 62 6t24 34h-88q-14-22 2-40z" fill="${patch}"/>` : ''}<path d="M212 158v52M150 178h14M232 178h14" stroke="#000" stroke-opacity=".25" stroke-width="2" fill="none"/><g fill="#22282d"><circle cx="112" cy="216" r="27"/><circle cx="304" cy="216" r="27"/></g><g fill="#c9d0d5"><circle cx="112" cy="216" r="13"/><circle cx="304" cy="216" r="13"/></g></svg>`)

function makeJob([plate, owner, car, stage, days, total, deposit, work, color, photos = 0, more], i) {
  const jobId = id(), at = SPRAY_STAGES.findIndex(s => s.value === stage)
  const patches = ['#8b8f93', '#c9b48a', '#a9adb0', null]
  return {
    id: jobId, workshop_id: WS, plate: plate.replace(/\s/g, ''), owner, car, stage, phone: `010-000 00${String(i + 10).slice(-2)}`,
    customer_email: null, notes: '', type: i % 3 ? 'walk-in' : 'booking', total_amount: total, discount: 0, downpayment: deposit,
    paid: deposit >= total, archived: false, payment_method: deposit ? ['cash', 'duitnow'][i % 2] : null, assigned_to: null,
    date_in: ago(days).slice(0, 10), est_completion: ago(days - 8).slice(0, 10), next_service_date: null, warranty_until: null,
    created_at: ago(days), updated_at: ago(Math.max(days - at * 1.5, .1)), updated_by: null,
    services: [{ description: work, qty: 1, unit_price: total, amount: total }],
    job_attachments: Array.from({ length: photos }, (_, k) => ({
      id: id(), job_id: jobId, type: 'photo', caption: '', created_at: ago(days - k), stage: SPRAY_STAGES[Math.min(k * 2, at)].value,
      url: picture(color, k === photos - 1 && at >= 4 ? null : patches[k]) })),
    ...more,
  }
}

function makeData() {
  const active = [
    ['VOI 318', 'Mei Ling', 'Proton Saga', 'painting', 5, 1450, 500, 'Cat pintu kiri', '#c0392b', 3],
    ['WIO 1234', 'Faiz', 'Perodua Myvi', 'siap', 11, 850, 300, 'Cat bumper depan', '#2e6fb7', 3, { updated_at: ago(5) }],
    ['JOI 7721', 'Kumar', 'Honda City', 'dempul', 3, 2300, 1000, 'Ketuk dan cat bonet', '#e8eaec', 2],
    ['BOI 5190', 'Aida', 'Toyota Vios', 'polish', 7, 650, 0, 'Cat fender kanan', '#7d858c', 3],
    ['PIO 62', 'Hafiz', 'Proton X50', 'ketuk', 2, 1800, 800, 'Kemik pintu belakang', '#1f2a33', 1],
    ['KIO 4417', 'Priya', 'Honda Civic', 'ready', 0, 420, 0, 'Calar bumper belakang', '#b03a2e', 1],
    ['NIO 903', 'Zul', 'Toyota Hilux', 'painting', 9, 3200, 1500, 'Cat satu kereta', '#d5d8da', 3],
    ['BIO 1150', 'Jason', 'Perodua Axia', 'siap', 4, 540, 540, 'Polish penuh', '#d98324', 3, { updated_at: ago(.2) }],
  ].map(makeJob)
  const names = ['Ravi', 'Nadia', 'Azman', 'Siew Yan', 'Farah', 'Hakim'], cars = ['Perodua Bezza', 'Proton Persona', 'Honda Jazz', 'Perodua Myvi', 'Mazda 3']
  const work = ['Cat bumper depan', 'Polish penuh', 'Cat pintu kanan', 'Ketuk dan cat fender', 'Cat bonet']
  const done = Array.from({ length: 26 }, (_, i) => {
    const total = 380 + (i * 173) % 1500, days = 14 + i * 5
    return makeJob([`TIO ${1201 + i * 37}`, names[i % 6], cars[i % 5], 'siap', days, total, i === 3 ? total - 400 : total, work[i % 5], '#5b7083', 0,
      { archived: true, updated_at: ago(days - 7) }], i + 20)
  })
  const jobs = [...active, ...done]
  const quote = (name, car, plate, price, days, status, more) => ({ id: id(), workshop_id: WS, status, customer_name: name, customer_phone: '010-000 0000', plate, car,
    items: [{ description: 'Cat dan ketuk', qty: 1, unit_price: price, amount: price }], discount: 0, notes: '', valid_until: ago(days - 14).slice(0, 10), job_id: null, created_at: ago(days), updated_at: ago(days), ...more })
  const spent = (days, category, amount, description) => ({ id: id(), workshop_id: WS, date: ago(days).slice(0, 10), category, amount, description, created_at: ago(days), payroll_run_id: null, receipt_path: null })
  const worker = (i, name, position, basic_salary) => ({ id: id(), workshop_id: WS, user_id: null, name, position, basic_salary, employment_type: 'full_time', employment_status: 'permanent', status: 'active', staff_no: String(101 + i),
    ic_number: null, phone: null, epf_number: null, socso_number: null, bank_name: null, bank_account: null, is_epf: true, is_socso: true, is_eis: true, start_date: ago(400 + i * 90).slice(0, 10), contract_end: null, last_date: null, photo: null, created_at: ago(400) })
  const workshop = { id: WS, owner_id: USER, name: 'Bengkel Contoh', slug: 'contoh-demo', stages: SPRAY_STAGES, phone: '010-000 0000', address: 'Alamat contoh', early_bird: true, plan: 'pro',
    trial_ends_at: ago(200), paid_until: ago(-300), logo_url: null, instagram: null, tiktok: null, bank_name: 'Bank Contoh', bank_account: '0000 0000 0000', bank_holder: 'Bengkel Contoh', review_url: null, created_at: ago(300) }
  return {
    workshops: [workshop], jobs, workshop_members: [], workshop_invites: [], legal_acceptances: [], refunds: [], payroll_runs: [], payroll_entries: [], employee_changes: [],
    service_categories: [], service_items: [], service_variants: [], job_attachments: [],
    payments: jobs.filter(j => received(j) > 0).map(j => payment(j, received(j), j.archived ? j.updated_at : j.created_at)),
    quotations: [quote('Siti', 'Toyota Vios', 'SIO 288', 2800, 5, 'sent'), quote('Daniel', 'Honda HR-V', 'WOI 8805', 1600, 9, 'sent'),
      quote('Lina', 'Perodua Alza', 'JIO 6034', 950, 1, 'draft'), quote('Kumar', 'Honda City', 'JOI 7721', 2300, 4, 'accepted', { job_id: active[2].id })],
    inventory: [['Cat merah metalik', 4, 2, 95], ['Clear coat', 2, 3, 120], ['Thinner', 9, 4, 38], ['Dempul', 6, 3, 28], ['Kertas pasir', 40, 20, 2]]
      .map(([name, quantity, reorder_level, cost]) => ({ id: id(), workshop_id: WS, name, category: 'Cat', unit: 'unit', quantity, reorder_level, cost, created_at: ago(60) })),
    employees: [worker(0, 'Azlan', 'Tukang cat', 2600), worker(1, 'Vinod', 'Ketuk badan', 2400)],
    expenses: [0, 30, 60, 90].flatMap(m => [spent(m + 1, 'sewa', 1200, 'Sewa bengkel'), spent(m + 2, 'alat', 640 + m * 2, 'Cat dan thinner'), spent(m + 4, 'utiliti', 210, 'Elektrik')]),
  }
}

function payment(job, amount, at = new Date().toISOString()) {
  return { id: id(), workshop_id: WS, job_id: job.id, purpose: 'job', status: 'paid', amount_original: amount, amount_paid: amount, currency: 'MYR',
    provider: job.payment_method || 'other', gateway_ref: null, paid_at: at, created_at: at }
}

// Kept in this browser so the customer page, opened in a second tab, shows the same cars.
// A day later it starts afresh: every date above counts back from today.
let db, startedAt, lastText
function load() {
  try {
    const text = localStorage.getItem(KEY)
    if (db && text === lastText) return // still ours, with any photos added in this tab
    const saved = JSON.parse(text)
    if (saved && Date.now() - saved.at < DAY) { ({ db, at: startedAt } = saved); lastText = text; return }
  } catch { /* private window or damaged copy */ }
  if (!db) { db = makeData(); startedAt = Date.now(); save() }
}
function save() {
  // Photos the visitor added live only as long as this tab.
  const text = JSON.stringify({ at: startedAt, db }, (_, v) => Array.isArray(v) ? v.filter(x => !x?.url?.startsWith?.('blob:')) : v)
  try { localStorage.setItem(KEY, text); lastText = text } catch { /* full or private: this tab only */ }
}

const reply = (status, data, headers) => new Response(data === undefined ? null : JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...headers } })
const NOT_HERE = { message: 'Tidak tersedia dalam bengkel contoh. / Not available in the demo.', error: 'Tidak tersedia dalam bengkel contoh. / Not available in the demo.' }
const uploads = new Map()

const TEST = {
  eq: (v, x) => String(v) === x, neq: (v, x) => String(v) !== x, is: (v, x) => String(v ?? null) === x, gte: (v, x) => v >= x, lte: (v, x) => v <= x,
  in: (v, x) => x.slice(1, -1).split(',').map(s => s.replace(/^"|"$/g, '')).includes(String(v)), ilike: (v, x) => String(v).toLowerCase() === x.toLowerCase(),
}
function matches(row, params) {
  return [...params].every(([key, value]) => {
    if (['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'].includes(key)) return true
    const not = value.startsWith('not.'), [, op, x] = /^(\w+)\.([^]*)$/.exec(not ? value.slice(4) : value) || []
    return !TEST[op] || TEST[op](row[key], x) !== not
  })
}

function rpc(name, args) {
  if (name === 'workshop_public') return args.p_slug === db.workshops[0].slug ? { ...db.workshops[0], online_payments: false } : null
  if (name === 'get_workshop_members') return []
  if (name !== 'track_jobs') return undefined
  const bare = (s) => (s || '').toUpperCase().replace(/\s/g, ''), digits = (s) => (s || '').replace(/\D/g, '')
  return db.jobs.filter(j => args.p_plate ? bare(j.plate) === bare(args.p_plate) : digits(j.phone) === digits(args.p_phone)).slice(0, args.p_plate ? 1 : 10)
}

export async function demoFetch(input, init) {
  load() // another tab may have changed it since
  const request = new Request(input, init), url = new URL(request.url), method = request.method
  const [, area, ...path] = url.pathname.match(/^\/([a-z]+)\/v1\/(.*)$/) || []
  const name = (path[0] || '').split('/')
  if (area === 'storage') {
    if (method === 'POST' || method === 'PUT') {
      const file = [...(await request.formData().catch(() => new FormData())).values()].find(v => v instanceof Blob)
      if (file) uploads.set(name.slice(2).join('/'), URL.createObjectURL(file))
    }
    return name[1] === 'sign' ? reply(400, NOT_HERE) : reply(200, { Key: path[0], Id: 'demo', path: path[0] })
  }
  if (area === 'auth') return reply(200, {})
  if (area !== 'rest') return reply(400, NOT_HERE)
  const body = method === 'POST' || method === 'PATCH' ? JSON.parse(await request.text() || '{}') : null
  if (name[0] === 'rpc') { const data = rpc(name[1], body || {}); return data === undefined ? reply(400, NOT_HERE) : reply(200, data) }
  const table = name[0]
  if (table === 'legal_acceptances') return reply(200, [{ id: 'demo' }])
  if (!db[table]) return reply(400, NOT_HERE) // problem reports too: nobody would read them here

  const now = new Date().toISOString()
  let rows
  if (method === 'POST') {
    rows = [body].flat().map(row => ({ id: id(), workshop_id: WS, created_at: now, updated_at: now, ...(table === 'jobs' && { job_attachments: [] }), ...row }))
    if (table === 'job_attachments') rows.forEach(a => {
      a.url = uploads.get(decodeURIComponent(a.url.split('/attachments/')[1] || '')) || a.url
      db.jobs.find(j => j.id === a.job_id)?.job_attachments.push(a)
    })
    if (table === 'jobs') rows.forEach(j => received(j) > 0 && db.payments.push(payment(j, received(j))))
    db[table].unshift(...rows)
  } else {
    rows = db[table].filter(row => matches(row, url.searchParams))
    // ponytail: money taken back off a job is not taken off the demo's daily report.
    if (method === 'PATCH') rows.forEach(row => {
      const before = table === 'jobs' ? received(row) : 0
      Object.assign(row, { updated_at: now }, body)
      if (table === 'jobs' && received(row) > before) db.payments.push(payment(row, received(row) - before))
    })
    if (method === 'DELETE') {
      db[table] = db[table].filter(row => !rows.includes(row))
      if (table === 'job_attachments') db.jobs.forEach(j => { j.job_attachments = j.job_attachments.filter(a => !rows.some(r => r.id === a.id)) })
    }
  }
  if (method !== 'GET' && method !== 'HEAD') save()

  if (table === 'payroll_entries') rows = rows.map(row => ({ ...row, employee: db.employees.find(e => e.id === row.employee_id) || null }))
  const [by, way] = (url.searchParams.get('order') || '').split(',')[0].split('.')
  if (by) rows = [...rows].sort((a, b) => (a[by] > b[by] ? 1 : a[by] < b[by] ? -1 : 0) * (way === 'desc' ? -1 : 1))
  const total = rows.length, from = Number(url.searchParams.get('offset')) || 0
  rows = rows.slice(from, from + (Number(url.searchParams.get('limit')) || total))
  const headers = { 'content-range': `${from}-${from + rows.length}/${total}` }
  if (method === 'HEAD') return reply(200, undefined, headers)
  if ((request.headers.get('accept') || '').includes('vnd.pgrst.object')) return rows[0] ? reply(200, rows[0], headers) : reply(406, { code: 'PGRST116', message: '0 rows' })
  return reply(200, rows, headers)
}

export const demoSession = JSON.stringify({ access_token: 'demo.demo.demo', refresh_token: 'demo', token_type: 'bearer', expires_in: 86400 * 365, expires_at: Math.floor(Date.now() / 1000) + 86400 * 365,
  user: { id: USER, email: 'contoh@example.test', aud: 'authenticated', user_metadata: {}, app_metadata: {} } })
