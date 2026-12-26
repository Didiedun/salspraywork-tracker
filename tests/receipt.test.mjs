import test from 'node:test'
import assert from 'node:assert/strict'
import { parseReceipt } from '../src/lib/receipt.js'

const read = (text) => parseReceipt(text, '2026-12-27')
const amount = (...lines) => read(lines.join('\n')).amount

test('a shop receipt: the total after discount, not the cash handed over', () => {
  assert.deepEqual(read('KEDAI CAT CONTOH\nNo 12, Jalan Contoh 3\nTel: 05-000 0000\nResit: A00124 12/12/2026 10:21\nCat Asas 4L x2 340.00\nThinner 5L 135.00\nSUBTOTAL 475.00\nDiskaun 25.00\nJUMLAH RM 450.00\nTUNAI 500.00\nBAKI 50.00\nTERIMA KASIH'),
    { amount: '450.00', date: '2026-12-12', description: 'KEDAI CAT CONTOH', category: 'alat' })
})
test('a screenshot from an app: labels above their values', () => {
  assert.deepEqual(read('4:22\nDone\nTransaction History\nFilter by Time Period\nDATE AMOUNT\n12/12/2026 RM 339.00\nDESCRIPTION\nPermainan Contoh VI\nTYPE\nProduct purchase\nTotal (1 item) RM 339.00\nRequest Refund'),
    { amount: '339.00', date: '2026-12-12', description: 'Permainan Contoh VI', category: null })
})
test('which total counts', () => {
  assert.equal(amount('Total Excl. SST 128.33', 'SST 6% 7.70', 'Total Incl. SST 136.03', 'Rounding Adj 0.02', 'TOTAL ROUNDED 136.05', 'CASH 150.00'), '136.05')
  assert.equal(amount('Bumper 1,250.00', 'GRAND TOTAL 1,960.00'), '1960.00')
  assert.equal(amount('Jumlah Perlu Dibayar', 'RM 210.35'), '210.35')
  assert.equal(amount('Nota pembayaran', 'RM 80.00'), '80.00') // the only amount there is
})
test('when the total is unreadable it says nothing instead of guessing', () => {
  assert.equal(amount('Nasi 24.00', 'Teh 7.50', 'TOTAL ROUNDED 136705!', 'CASH 150.00', 'CHANGE 13.95'), null)
  assert.equal(amount('Nasi 24.00', 'Teh 7.50', 'Total', 'Cash 50.00'), null)
  assert.deepEqual(read(''), { amount: null, date: null, description: null, category: null })
})
test('dates as they are written here, never in the future', () => {
  const date = (s) => read(s).date
  for (const s of ['03/11/26', '3-11-2026', '03.11.2026', '2026-11-03', '3 Nov 2026', '03 NOVEMBER 26', 'Nov 3, 2026']) assert.equal(date(s), '2026-11-03', s)
  assert.equal(date('18 Dis 2026'), '2026-12-18')
  assert.equal(date('11/23/2026'), '2026-11-23') // can only be month first
  for (const s of ['31/02/2026', '28/12/2026', '12/12/2009', '45/45/2026', '012-345 6789']) assert.equal(date(s), null, s)
  assert.equal(date('Sah sehingga 31/12/2027\nTarikh 05/12/2026'), '2026-12-05')
})
test('smudges around the shop name are dropped', () => {
  assert.equal(read('| J KEDAI CONTOH i\nJumlah 5.00').description, 'KEDAI CONTOH')
})
test('the category only when one fits', () => {
  assert.equal(read('PETRONAS CONTOH\nPRIMAX 95').category, 'petrol')
  assert.equal(read('TENAGA NASIONAL BERHAD').category, 'utiliti')
  assert.equal(read('SHELL\nSpray paint').category, null)
  assert.equal(read('RESTORAN CONTOH').category, null)
})
