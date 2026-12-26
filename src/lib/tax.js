import { csvCell } from './exportJobs.js'

// A workshop's year in the order of LHDN's Form B, Bahagian N (labels from the form for 2025).
// It prepares the figures; an accountant still checks them. `auto` lines are filled in from
// the records, the rest are left blank for the accountant.
export const FORM = [
  { code: 'N3', ms: 'Jualan atau perolehan', en: 'Sales or turnover', auto: true },
  { code: 'N4', ms: 'Inventori awal', en: 'Opening stock' },
  { code: 'N5', ms: 'Belian dan kos pengeluaran', en: 'Purchases and cost of production', auto: true },
  { code: 'N6', ms: 'Inventori akhir', en: 'Closing stock' },
  { code: 'N7', ms: 'Kos jualan', en: 'Cost of sales', auto: true },
  { code: 'N8', ms: 'Untung / rugi kasar', en: 'Gross profit / loss', auto: true, total: true },
  { code: 'N14', ms: 'Jumlah pendapatan lain', en: 'Total other income' },
  { code: 'N15', ms: 'Faedah pinjaman', en: 'Loan interest' },
  { code: 'N16', ms: 'Gaji dan upah', en: 'Salaries and wages', auto: true },
  { code: 'N17', ms: 'Sewa / pajakan', en: 'Rental / lease', auto: true },
  { code: 'N18', ms: 'Kontrak dan subkontrak', en: 'Contracts and subcontracts', auto: true },
  { code: 'N19', ms: 'Komisen', en: 'Commission' },
  { code: 'N20', ms: 'Hutang lapuk', en: 'Bad debts' },
  { code: 'N21', ms: 'Perjalanan dan pengangkutan', en: 'Travelling and transport', auto: true },
  { code: 'N22', ms: 'Pembaikan dan penyelenggaraan', en: 'Repairs and maintenance', auto: true },
  { code: 'N23', ms: 'Promosi dan iklan', en: 'Promotion and advertising', auto: true },
  { code: 'N24', ms: 'Perbelanjaan-perbelanjaan lain', en: 'Other expenses', auto: true },
  { code: 'N25', ms: 'Jumlah perbelanjaan', en: 'Total expenses', auto: true, total: true },
  { code: 'N26', ms: 'Untung / rugi bersih', en: 'Net profit / loss', auto: true, total: true },
  { code: 'N27', ms: 'Perbelanjaan yang tidak dibenarkan', en: 'Disallowed expenses' },
]

export const CATEGORIES = ['alat', 'gaji', 'sewa', 'utiliti', 'petrol', 'kontrak', 'baiki', 'iklan', 'lain', 'mesin', 'ambilan']
const LINE = { alat: 'N5', gaji: 'N16', sewa: 'N17', kontrak: 'N18', petrol: 'N21', baiki: 'N22', iklan: 'N23' }
// Not a cost of the year: equipment is an asset, and what the owner takes is their own money.
const OUTSIDE = ['mesin', 'ambilan']
export const isCost = (e) => !OUTSIDE.includes(e.category)
export const catKey = (e) => `fin_cat_${CATEGORIES.includes(e.category) ? e.category : 'lain'}`
export const lineOf = (e) => isCost(e) ? LINE[e.category] || 'N24' : ''

// "RM 1,250.50" → 1250.5. NaN when it isn't an amount.
export const parseAmount = (text) => {
  const s = String(text).replace(/rm|[,\s]/gi, '')
  return /^\d+(\.\d+)?$/.test(s) ? Math.round(Number(s) * 100) / 100 : NaN
}

const cents = (v) => Math.round((Number(v) || 0) * 100)
const total = (rows, amount) => rows.reduce((s, r) => s + cents(amount(r)), 0) / 100
const minus = (a, ...rest) => rest.reduce((s, v) => s - cents(v), cents(a)) / 100

export const jobNet = (j) => minus(j.total_amount, j.discount)
// The day the car came in; without one, the day the job was made, in the phone's time zone.
export const jobDay = (j) => (j.date_in || '').slice(0, 10) || (j.created_at ? new Date(j.created_at).toLocaleDateString('en-CA') : '')
const monthOf = (day) => Number(day.slice(5, 7))
const months = (rows, day) => [...new Set(rows.map(r => monthOf(day(r))))].sort((a, b) => a - b)

export function taxYear(allJobs, allExpenses, year, isDone, today = new Date()) {
  const jobs = allJobs.filter(j => jobDay(j).startsWith(`${year}-`))
  const spent = allExpenses.filter(e => e.date.startsWith(`${year}-`))
  // Work that is finished counts as a sale even while the customer still owes for it.
  const paid = jobs.filter(j => j.paid)
  const owed = jobs.filter(j => !j.paid && isDone(j))
  const open = jobs.filter(j => !j.paid && !isDone(j))
  const costs = spent.filter(isCost)

  const lines = Object.fromEntries(FORM.filter(l => l.auto).map(l => [l.code, total(costs.filter(e => lineOf(e) === l.code), e => e.amount)]))
  lines.N3 = total([...paid, ...owed], jobNet)
  lines.N7 = lines.N5
  lines.N8 = minus(lines.N3, lines.N7)
  lines.N25 = total(['N16', 'N17', 'N18', 'N21', 'N22', 'N23', 'N24'], c => lines[c])
  lines.N26 = minus(lines.N8, lines.N25)

  // This month is still running, so it is not reported as missing yet.
  const over = (m) => year < today.getFullYear() || m < today.getMonth() + 1
  const wages = spent.filter(e => e.category === 'gaji')
  const typed = months(wages.filter(e => !e.payroll_run_id), e => e.date)
  // Payroll has its payslips, and money the owner takes has no receipt.
  const bare = spent.filter(e => !e.receipt_path && !e.payroll_run_id && e.category !== 'ambilan')
  return {
    lines, jobs: [...paid, ...owed], expenses: spent,
    paid: total(paid, jobNet), owed: total(owed, jobNet), open: { n: open.length, amount: total(open, jobNet) },
    debtors: total(owed, j => Math.max(0, minus(jobNet(j), j.downpayment))),
    outside: Object.fromEntries(OUTSIDE.map(c => [c, total(spent.filter(e => e.category === c), e => e.amount)])),
    noSpending: months(jobs, jobDay).filter(m => over(m) && !costs.some(e => monthOf(e.date) === m)),
    wagesTwice: months(wages.filter(e => e.payroll_run_id), e => e.date).filter(m => typed.includes(m)),
    noReceipt: months(bare, e => e.date).map(m => [m, bare.filter(e => monthOf(e.date) === m).length]),
  }
}

const csv = (rows) => '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n')
const rm = (v) => v.toFixed(2)
const day = (s) => s.slice(0, 10)

// The accountant's three lists. No customer names or phone numbers: they don't need them.
// `files` maps an expense id to its picture's name in the zip, or null if it couldn't be fetched.
export function taxFiles(sum, { year, workshop, lang, t, files = {} }) {
  const label = (l) => l[lang === 'en' ? 'en' : 'ms']
  const note = (key, v) => ['', t(key), v === undefined ? '' : rm(v)]
  return {
    [`${t('tax_f_summary')}.csv`]: csv([
      [workshop.name, `${t('tax_f_year')} ${year}`, ''], [t('tax_f_line'), t('tax_f_item'), 'RM'],
      ...FORM.map(l => [l.code, label(l), l.auto ? rm(sum.lines[l.code]) : '']),
      ['', '', ''], note('tax_paid', sum.paid), note('tax_owed', sum.owed), ['N35', t('tax_debtors'), rm(sum.debtors)],
      note('tax_open', sum.open.amount), note('fin_cat_mesin', sum.outside.mesin), note('fin_cat_ambilan', sum.outside.ambilan),
      ['', '', ''], note('tax_n_stock'), note('tax_n_basis'), note('tax_n_check'),
    ]),
    [`${t('tax_f_sales')}.csv`]: csv([
      [t('fin_expense_date'), t('tax_f_plate'), t('tax_f_car'), t('tax_f_total'), t('tax_f_discount'), t('tax_f_net'), t('tax_f_paid')],
      ...[...sum.jobs].sort((a, b) => jobDay(a).localeCompare(jobDay(b)))
        .map(j => [jobDay(j), j.plate, j.car, rm(Number(j.total_amount) || 0), rm(Number(j.discount) || 0), rm(jobNet(j)), t(j.paid ? 'tax_yes' : 'tax_no')]),
    ]),
    [`${t('tax_f_spending')}.csv`]: csv([
      [t('fin_expense_date'), t('fin_expense_cat'), t('tax_f_line'), t('fin_expense_desc'), 'RM', t('tax_f_receipt')],
      ...[...sum.expenses].sort((a, b) => a.date.localeCompare(b.date))
        .map(e => [day(e.date), t(catKey(e)), lineOf(e), e.description, rm(Number(e.amount) || 0),
          files[e.id] || (e.receipt_path ? t('tax_f_failed') : '')]),
    ]),
  }
}
