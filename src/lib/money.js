// Money the workshop can go and ask for: finished cars not fully paid, and quotations
// nobody answered. Shared by the dashboard and the tests.
import { DAY, formatRM, needsFollowUp, normalisePlate, quoteTotal } from './quotations'

export const jobBalance = (job) =>
  Math.round(((Number(job.total_amount) || 0) - (Number(job.discount) || 0) - (Number(job.downpayment) || 0)) * 100) / 100

// `asked` is { jobId: time }. It is kept apart from the job on purpose: asking is not a change
// to the job, and `updated_at` would then say the car was worked on.
export function moneyWaiting({ quotes = [], jobs = [], lastStage, asked = {}, now = Date.now() }) {
  const byAmount = (a, b) => b.amount - a.amount
  const owed = jobs
    .filter(job => !job.paid && (job.archived || job.stage === lastStage)
      && now - Math.max(Date.parse(job.updated_at || job.created_at), asked[job.id] || 0) >= 3 * DAY)
    .map(job => ({ job, amount: jobBalance(job) })).filter(x => x.amount > 0).sort(byAmount)
  const unanswered = quotes.filter(quote => needsFollowUp(quote, now))
    .map(quote => ({ quote, amount: quoteTotal(quote) })).sort(byAmount)
  const sum = (list) => list.reduce((total, x) => total + x.amount, 0)
  return { owed, unanswered, owedTotal: sum(owed), unansweredTotal: sum(unanswered), count: owed.length + unanswered.length }
}

// Polite, and true whether or not the car has been collected.
export function owedText(job, { t, workshopName = '', bank = '' }) {
  const name = (job.owner || '').trim()
  const car = [normalisePlate(job.plate), (job.car || '').trim()].filter(Boolean).join(' · ')
  return [
    t('mw_ask_intro', { name: name ? ` ${name}` : '', workshop: workshopName, car: car || t('qt_ask_car') }),
    t('mw_ask_balance', { total: formatRM(jobBalance(job)) }),
    ...(bank ? ['', `${t('bank_transfer_to')}:`, bank] : []),
    '', t('mw_ask_reply'),
  ].join('\n')
}
