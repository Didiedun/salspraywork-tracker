import { drawSmall } from './storage.js'

// Reads a receipt photo on the phone itself: free, and the picture goes nowhere else.
// It only suggests; the person checks before saving. When it isn't sure of the amount it
// leaves it empty, because a wrong number is worse than none.
const MONTHS = ['jan', 'feb', 'ma[rc]', 'apr', 'ma[yi]', 'ju?n', 'jul', 'aug|ogo|ogs', 'sep', 'o[ck]t', 'nov', 'de[cs]|dis']
const MONEY = /(?<![\d.,])(\d{1,3}(?:[, ]\d{3})+|\d{1,6})\s?[.,]\s?(\d{2})(?![\d%])/g
const NOT_TOTAL = /sub\s*-?\s*total|jumlah kecil|excl|disc|diskaun|saving|jimat|change|baki|tender|tunai|\bcash\b|round(ing)? ?adj|pelarasan|(total|jumlah) (gst|sst|tax|cukai)|point|mata|unit price|\blitre|\bqty\b/i
const TOTAL = [[3, /grand|nett?\b|payable|\bdue\b|incl|rounded|(jumlah|total).*(bayar|besar|paid|rm\b)|perlu dibayar/i], [2, /total|jumlah|t[o0]ta[l1i]/i], [1, /amount|amaun|\bpaid\b|dibayar/i]]
const KINDS = {
  utiliti: /tenaga nasional|\btnb\b|air selangor|syabas|indah water|elektrik|electricity|bekalan air/i,
  petrol: /petronas|\bshell\b|petron\b|caltex|\bbhp|ron ?9[57]|diesel|touch ?.?n ?go|\btol[l]?\b|parking|parkir/i,
  alat: /thinner|clear ?coat|primer|putty|epoxy|hardener|sand ?paper|kertas pasir|\bcat\b|\bpaint|masking|polish|bumper|auto ?parts|alat ganti|spare ?part|hardware/i,
  sewa: /\bsewa\b|\brent(al)?\b/i,
  iklan: /facebook|meta platforms|tiktok|google ads|\biklan|banner|bunting/i,
}
const GENERIC = /receipt|resit|invoice|invois|\bbill?\b|welcome|selamat|transaction|transaksi|history|successful|berjaya|\bdone\b|salinan|\bcopy\b|^(date|tarikh|time|masa|filter|description|amount|total|jumlah|tel|fax|gst|sst|ssm)\b/i

const money = (line) => [...line.matchAll(MONEY)].map(m => Number(`${m[1].replace(/\D/g, '')}.${m[2]}`)).filter(n => n > 0)

function findAmount(lines) {
  let best = [0, 0]
  lines.forEach((line, i) => {
    if (NOT_TOTAL.test(line)) return
    const rank = TOTAL.find(([, words]) => words.test(line))?.[0]
    // The figure is on the line itself, or right below a label that stands alone. A line
    // whose own figure was unreadable must not borrow the next one (the cash handed over).
    const below = /\d/.test(line) || NOT_TOTAL.test(lines[i + 1] || '') ? '' : lines[i + 1] || ''
    const amount = rank && (money(line).at(-1) ?? money(below).at(-1))
    if (amount && (rank > best[0] || (rank === best[0] && amount > best[1]))) best = [rank, amount]
  })
  if (best[0]) return best[1]
  const all = [...new Set(lines.flatMap(money))]
  return all.length === 1 ? all[0] : null
}

function findDate(text, today) {
  const iso = (y, m, d) => {
    const day = new Date(Date.UTC(y, m - 1, d)), s = day.getUTCDate() === d && day.getUTCMonth() === m - 1 ? day.toISOString().slice(0, 10) : ''
    return s && s <= today && y >= Number(today.slice(0, 4)) - 7 ? s : null
  }
  const year = (y) => Number(y) < 100 ? 2000 + Number(y) : Number(y)
  const named = (m) => MONTHS.findIndex(p => new RegExp(`^(${p})`, 'i').test(m)) + 1
  const found = [
    ...[...text.matchAll(/\b(20\d\d)[-/.](\d{1,2})[-/.](\d{1,2})\b/g)].map(m => [m.index, iso(+m[1], +m[2], +m[3])]),
    // Day first, as written here; month first only when it can't be anything else.
    ...[...text.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d\d|\d\d)\b/g)].map(m => [m.index, +m[2] > 12 ? iso(year(m[3]), +m[1], +m[2]) : iso(year(m[3]), +m[2], +m[1])]),
    ...[...text.matchAll(/\b(\d{1,2})[ -]?([a-z]{3,9})[ ,.-]*(20\d\d|\d\d)\b/gi)].map(m => [m.index, named(m[2]) ? iso(year(m[3]), named(m[2]), +m[1]) : null]),
    ...[...text.matchAll(/\b([a-z]{3,9})\.? (\d{1,2}),? (20\d\d)\b/gi)].map(m => [m.index, named(m[1]) ? iso(+m[3], named(m[1]), +m[2]) : null]),
  ].filter(([, date]) => date).sort((a, b) => a[0] - b[0])
  return found[0]?.[1] ?? null
}

function findShop(lines) {
  // A lone letter at either end is a smudge or the edge of the paper.
  const tidy = (s) => s.replace(/^[^\p{L}\d]+|[^\p{L}\d).]+$/gu, '').replace(/^\p{L} | \p{L}$/gu, '').replace(/\s+/g, ' ').slice(0, 60)
  const wordy = (s) => (s.match(/\p{L}/gu) || []).length >= Math.max(4, s.replace(/\s/g, '').length * 0.65)
  const at = lines.findIndex(l => /^(description|merchant|paid to|pay to|recipient|penerima|kepada|perihal)\b/i.test(l))
  if (at >= 0) {
    const value = [lines[at].replace(/^[a-z]+( to)?\b[\s:]*/i, ''), lines[at + 1] || ''].map(tidy).find(wordy)
    if (value) return value
  }
  // The shop's name is at the top; further down it's items and addresses.
  return lines.slice(0, 6).map(tidy).find(l => wordy(l) && !GENERIC.test(l)) || null
}

export function parseReceipt(text, today = new Date().toLocaleDateString('en-CA')) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
  const kinds = Object.keys(KINDS).filter(k => KINDS[k].test(text))
  const amount = findAmount(lines)
  return { amount: amount ? amount.toFixed(2) : null, date: findDate(text, today), description: findShop(lines), category: kinds.length === 1 ? kinds[0] : null }
}

// The reader (about 4.5 MB) is fetched the first time a receipt is added, then kept by the
// browser. One worker serves a pile of receipts; closeReader() gives the memory back.
let reader = null
const start = async () => {
  const [{ createWorker, OEM }, ...files] = await Promise.all([
    import('tesseract.js'), import('tesseract.js/dist/worker.min.js?url'), import('tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'),
    import('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url'),
  ])
  const [workerPath, corePath, language] = files.map(f => f.default)
  // It adds "/eng.traineddata.gz" to langPath itself; after a "?" that part is ignored.
  // Without errorHandler a failed start would wait for ever.
  return new Promise((ok, fail) => {
    createWorker('eng', OEM.LSTM_ONLY, { workerPath, corePath, langPath: `${language}?`, workerBlobURL: false, cacheMethod: 'none', errorHandler: e => fail(new Error(e)) }).then(ok, fail)
  })
}

// Evens out the light: each dot is compared with the average of the paper around it, which
// removes shadows and darkens faded ink. On 12 faded or badly lit made-up receipts the
// amount was right on 10 with this and 5 without; the rest were left empty.
const BLOCK = 40
function evenLight(canvas) {
  const { width: W, height: H } = canvas, w = Math.ceil(W / BLOCK), h = Math.ceil(H / BLOCK)
  const ctx = canvas.getContext('2d'), image = ctx.getImageData(0, 0, W, H), d = image.data
  const sum = new Float32Array(w * h), n = new Uint32Array(w * h)
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const k = Math.floor(p / W / BLOCK) * w + Math.floor((p % W) / BLOCK)
    d[i] = d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11
    sum[k] += d[i]; n[k]++
  }
  // The averages as a tiny picture, stretched back over the full size to blend them.
  const tiny = document.createElement('canvas'), paper = document.createElement('canvas')
  ;[tiny.width, tiny.height, paper.width, paper.height] = [w, h, W, H]
  tiny.getContext('2d').putImageData(new ImageData(Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => i % 4 === 3 ? 255 : sum[i >> 2] / n[i >> 2]), w, h), 0, 0)
  paper.getContext('2d').drawImage(tiny, 0, 0, W, H)
  const light = paper.getContext('2d').getImageData(0, 0, W, H).data
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 255 - (light[i] * 1.02 - d[i]) * 410 / (light[i] + 1)
  ctx.putImageData(image, 0, 0)
  return canvas
}

export async function readReceipt(file) {
  const mine = reader ??= start().catch(e => { reader = null; throw e })
  const read = async () => {
    const [worker, canvas] = await Promise.all([mine, drawSmall(file).then(evenLight)])
    if (reader !== mine) throw new Error('closed meanwhile')
    const { data } = await worker.recognize(canvas, { rotateAuto: true })
    return parseReceipt(data.text)
  }
  // A phone that can't run the reader gives no error, only silence.
  let timer
  const late = new Promise((_, fail) => { timer = setTimeout(() => fail(new Error('no answer')), 60000) })
  return Promise.race([read(), late]).finally(() => clearTimeout(timer))
}
export async function closeReader() {
  const open = reader
  reader = null
  try { await (await open)?.terminate() } catch { /* it never started */ }
}
