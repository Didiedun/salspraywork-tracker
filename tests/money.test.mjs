import test from 'node:test'
import assert from 'node:assert/strict'
import { translations } from '../src/i18n.js'
import { moneyWaiting, owedText } from '../src/lib/money.js'

const now = Date.parse('2026-12-27T04:00:00Z'), ago = (days) => new Date(now - days * 86400_000).toISOString()
const job = { id: 'a', owner: 'Ahmad', plate: 'TST 1', car: 'Myvi', stage: 'done', total_amount: 1000, discount: 50, downpayment: 300, paid: false, archived: false, created_at: ago(20), updated_at: ago(4) }
const quote = { id: 'q', status: 'sent', customer_name: 'Siti', items: [{ description: 'Cat', qty: 1, unit_price: 800 }], created_at: ago(5), updated_at: ago(5) }
const find = (fields, more = {}) => moneyWaiting({ jobs: [{ ...job, ...fields }], lastStage: 'done', now, ...more })

test('money waiting counts finished cars that still owe, and quotations with no answer', () => {
  const both = moneyWaiting({ jobs: [job, { ...job, id: 'b', archived: true, stage: 'paint', total_amount: 5000 }], quotes: [quote], lastStage: 'done', now })
  assert.deepEqual([both.owedTotal, both.unansweredTotal, both.count], [650 + 4650, 800, 3])
  assert.deepEqual(both.owed.map(x => x.job.id), ['b', 'a']) // biggest first
  assert.equal(find({ paid: true }).count, 0)
  assert.equal(find({ stage: 'paint' }).count, 0)       // still being worked on
  assert.equal(find({ downpayment: 950 }).count, 0)     // nothing left to pay
  assert.equal(find({ updated_at: ago(1) }).count, 0)   // only just finished
  assert.equal(find({}, { asked: { a: now - 86400_000 } }).count, 0) // asked yesterday
  assert.equal(find({}, { asked: { a: now - 4 * 86400_000 } }).count, 1)
})

test('the balance message is complete in both languages', () => {
  for (const lang of ['ms', 'en']) {
    const t = (key, vars = {}) => Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, v), translations[lang][key] ?? key)
    const full = owedText(job, { t, workshopName: 'Bengkel Contoh', bank: 'Maybank · 123' })
    assert.match(full, / Ahmad, .*Bengkel Contoh.*TST1 · Myvi[^]*RM\u00a0650\.00[^]*Maybank · 123/)
    const bare = owedText({ ...job, owner: '', plate: '', car: '' }, { t, workshopName: 'X' })
    for (const text of [full, bare]) assert.doesNotMatch(text, /[{}]|mw_|qt_|undefined|null/)
  }
})
