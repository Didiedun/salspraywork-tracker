import { jobNet } from './tax.js'

// The daily report: money on the day it came in, read from the payment records the database
// keeps (20261227180000_payment_records.sql). A job only knows its total received so far.
const cents = (v) => Math.round((Number(v) || 0) * 100)

// Calendar day in the user's time zone. toISOString() gives the UTC day, which
// is still "yesterday" in Malaysia until 8am.
export const localDay = (value) => {
  const d = new Date(value)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// What has come in for a job, before refunds. "Paid" can be switched on without typing an
// amount: then the whole price has come in. The database uses the same rule.
export const received = (job, refunded = 0) => {
  const typed = cents(job.downpayment) + cents(refunded)
  return (job.paid ? Math.max(cents(jobNet(job)), typed) : typed) / 100
}

export function dailyReport({ jobs, payments, refunds = [], date }) {
  const jobOf = new Map(jobs.map(j => [j.id, j]))
  const byTime = (at) => (a, b) => Date.parse(a[at]) - Date.parse(b[at])
  // The table also holds the workshop's own plan payments and links nobody has paid.
  const money = payments.filter(p => p.purpose === 'job' && p.status === 'paid' && cents(p.amount_paid) > 0).sort(byTime('paid_at'))
  const last = new Map(money.map(p => [p.job_id, p.id])) // the payment that settled a paid job
  const sums = (rows, amount) => rows.reduce((m, r) => m.set(r.job_id, (m.get(r.job_id) || 0) + cents(r[amount])), new Map())
  const recorded = sums(money, 'amount_paid'), returned = sums(refunds, 'amount')

  const transactions = [
    ...money.filter(p => localDay(p.paid_at) === date).map(p => {
      const job = jobOf.get(p.job_id)
      return { id: p.id, job, method: p.provider === 'toyyibpay' ? 'online' : p.provider, amt: Number(p.amount_paid),
        type: job?.paid && last.get(p.job_id) === p.id ? 'paid' : 'deposit' }
    }),
    ...refunds.filter(r => localDay(r.created_at) === date).sort(byTime('created_at'))
      .map(r => ({ id: r.id, job: jobOf.get(r.job_id), method: r.method, amt: -Number(r.amount), type: 'refund' })),
  ]

  // Money with no record of its day (from before records were kept). It can only have come in
  // between the day the job was made and the last change to it, so other days don't mention it.
  const undated = { n: 0, amount: 0 }
  for (const job of jobs) {
    if (date < localDay(job.created_at) || date > localDay(job.updated_at || job.created_at)) continue
    const missing = cents(received(job, (returned.get(job.id) || 0) / 100)) - (recorded.get(job.id) || 0)
    if (missing > 0) { undated.n++; undated.amount += missing }
  }
  undated.amount /= 100
  return { transactions, total: transactions.reduce((s, x) => s + cents(x.amt), 0) / 100, undated }
}
