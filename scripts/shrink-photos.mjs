// One-off: shrink the job photos uploaded before the app did it itself, and clear files
// that no job or workshop points to any more.
//
//   npm i --no-save sharp
//   node --env-file=.env.service.local scripts/shrink-photos.mjs             back up + preview
//   node --env-file=.env.service.local scripts/shrink-photos.mjs --replace   change the live files
//
// .env.service.local (git-ignored) holds SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
// The first form changes nothing online. Originals are never overwritten, so either form
// can be run again after an interruption.
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { MAX_SIDE, attachmentPath } from '../src/lib/storage.js'

const FOLDERS = ['photos', 'receipts', 'logos']
const DAY = 86400000
const PAGE = 1000
const mb = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`
const ok = ({ data, error }) => { if (error) throw error; return data }

// ponytail: one page of 1000 per folder/table. Past that it stops instead of guessing.
const onePage = (rows, what) => {
  if (rows.length >= PAGE) throw new Error(`${what}: ${PAGE}+ rows, add paging before running this`)
  return rows
}

export async function listFiles(bucket) {
  const files = []
  const walk = async (prefix) => {
    for (const e of onePage(ok(await bucket.list(prefix, { limit: PAGE })), prefix)) {
      const path = `${prefix}/${e.name}`
      if (e.id) files.push({ path, size: e.metadata.size, created: Date.parse(e.created_at) })
      else await walk(path)
    }
  }
  for (const f of FOLDERS) await walk(f)
  return files
}

// linked: storage paths some job or workshop still uses. A file less than a day old is
// never a leftover: its row may still be on its way.
export function planWork(files, linked, now = Date.now()) {
  if (!linked.size) throw new Error('No linked files found: refusing to treat every file as a leftover')
  return {
    photos: files.filter(f => linked.has(f.path) && f.path.startsWith('photos/')),
    leftovers: files.filter(f => !linked.has(f.path) && now - f.created > DAY),
  }
}

const write = (file, data) => {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(`${file}.part`, data)
  renameSync(`${file}.part`, file)
}

export async function backUp(bucket, files, dir) {
  const one = async (f) => {
    const file = join(dir, 'original', f.path)
    if (existsSync(file)) return
    const data = Buffer.from(await ok(await bucket.download(f.path)).arrayBuffer())
    if (data.length !== f.size) throw new Error(`${f.path}: downloaded ${data.length} of ${f.size} bytes`)
    write(file, data)
  }
  for (let i = 0; i < files.length; i += 6) await Promise.all(files.slice(i, i + 6).map(one))
}

// Only photos that are still the original online and really get smaller.
export async function makeSmall(photos, dir, shrink) {
  const todo = []
  for (const p of photos) {
    const original = join(dir, 'original', p.path), small = join(dir, 'small', p.path)
    if (statSync(original).size !== p.size) continue          // already replaced
    if (!existsSync(small)) write(small, await shrink(readFileSync(original)))
    const size = statSync(small).size
    if (size < p.size) todo.push({ ...p, small, smallSize: size })
  }
  return todo
}

export async function replace(bucket, todo, leftovers, dir) {
  for (const p of todo) {
    ok(await bucket.upload(p.path, readFileSync(p.small), { upsert: true, contentType: 'image/jpeg' }))
  }
  for (const f of leftovers) {
    if (statSync(join(dir, 'original', f.path)).size !== f.size) throw new Error(`${f.path}: no matching backup`)
  }
  if (leftovers.length) ok(await bucket.remove(leftovers.map(f => f.path)))
}

const comparePage = (todo) => `<!doctype html><meta charset="utf-8"><title>Photo comparison</title>
<style>body{font:16px system-ui;margin:24px}div{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:0 0 32px}img{width:100%}</style>
<h1>Original (left) and smaller copy (right)</h1>
${[...todo].sort((a, b) => b.size - a.size).slice(0, 12).map(p => `<p>${mb(p.size)} → ${mb(p.smallSize)}</p>
<div><img src="original/${p.path}"><img src="small/${p.path}"></div>`).join('\n')}`

async function main() {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) throw new Error('Fill in .env.service.local first')
  const [{ createClient }, { default: sharp }] = await Promise.all([import('@supabase/supabase-js'), import('sharp')])
  // Node 20 has no WebSocket and createClient refuses to start without one. Live updates are not used here.
  const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false }, realtime: { transport: class {} } })
  const bucket = db.storage.from('attachments')
  const dir = join(homedir(), 'salspraywork-photo-backup')

  const rows = onePage(ok(await db.from('job_attachments').select('url').limit(PAGE)), 'job_attachments')
  const shops = onePage(ok(await db.from('workshops').select('logo_url').limit(PAGE)), 'workshops')
  const linked = new Set([...rows.map(r => r.url), ...shops.map(w => w.logo_url)].map(u => attachmentPath(u)).filter(Boolean))

  const files = await listFiles(bucket)
  const { photos, leftovers } = planWork(files, linked)
  const sum = (list, key = 'size') => list.reduce((n, f) => n + f[key], 0)
  console.log(`Online now: ${files.length} files, ${mb(sum(files))}`)
  console.log(`Backing up to ${dir} …`)
  await backUp(bucket, [...photos, ...leftovers], dir)
  // rotate() applies the phone's rotation; sharp drops hidden data such as GPS by default.
  const todo = await makeSmall(photos, dir, (data) => sharp(data).rotate()
    .resize(MAX_SIDE, MAX_SIDE, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer())
  console.log(`Photos to shrink: ${todo.length}, ${mb(sum(todo))} → ${mb(sum(todo, 'smallSize'))}`)
  console.log(`Leftover files to delete: ${leftovers.length}, ${mb(sum(leftovers))}`)

  if (!process.argv.includes('--replace')) {
    write(join(dir, 'compare.html'), comparePage(todo))
    return console.log(`Nothing online was changed. Compare the photos: ${join(dir, 'compare.html')}`)
  }
  await replace(bucket, todo, leftovers, dir)
  const after = await listFiles(bucket)
  console.log(`Done. Online now: ${after.length} files, ${mb(sum(after))}`)
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch(e => { console.error(`Stopped: ${e.message}`); process.exitCode = 1 })
}
