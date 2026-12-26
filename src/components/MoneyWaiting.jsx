import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { HandCoins } from 'lucide-react'
import { useLang } from '../context/LanguageContext'
import { useNotify } from '../context/NotifyContext'
import { useQuotations } from '../hooks/useQuotations'
import { moneyWaiting, owedText } from '../lib/money'
import { followUpText, formatRM, whatsappLink } from '../lib/quotations'
import { bankLine } from '../lib/workshop'
import { WhatsAppIcon } from './icons'
import { Nudge, Sheet } from './ui'

// ponytail: who was asked about a balance is remembered on this device only. One person does
// this at a workshop; give it a table if two ever share the work.
const KEY = 'money_asked'
const readAsked = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {} } catch { return {} } }

function Row({ name, car, note, amount, href, onAsk, onOpen }) {
  const { t } = useLang()
  return (
    <li className="p-4">
      <button type="button" onClick={onOpen} className="flex w-full items-start justify-between gap-3 text-left">
        <span className="min-w-0">
          <span className="block truncate font-semibold text-ink">{name}</span>
          <span className="mt-0.5 block truncate text-sm text-charcoal">{car}</span>
        </span>
        <span className="flex-shrink-0 font-display text-lg font-bold text-ink">{formatRM(amount)}</span>
      </button>
      <div className="mt-2 flex items-center justify-between gap-3">
        <span className="text-xs text-mute">{note}</span>
        <a href={href} target="_blank" rel="noreferrer" onClick={onAsk} className="ui-secondary flex-shrink-0 text-badge-success">
          <WhatsAppIcon className="h-4 w-4" /> {t('mw_ask')}
        </a>
      </div>
    </li>
  )
}

export function MoneyWaiting({ workshop, jobs, lastStage, onOpenJob }) {
  const { t, lang } = useLang()
  const { toast } = useNotify()
  const navigate = useNavigate()
  // If quotations can't be read the list is just the cars; the quotations page shows the error.
  const { quotes, updateQuote } = useQuotations(workshop?.id)
  const [asked, setAsked] = useState(readAsked)
  const [open, setOpen] = useState(false)
  const { owed, unanswered, owedTotal, unansweredTotal, count } = moneyWaiting({ quotes, jobs, lastStage, asked })
  if (!count && !open) return null

  const formatDate = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(lang === 'ms' ? 'ms-MY' : 'en-MY', { day: 'numeric', month: 'short', year: 'numeric' })
  const quiet = (record) => t('mw_quiet', { n: Math.floor((Date.now() - Date.parse(record.updated_at || record.created_at)) / 86400_000) })
  const carOf = (x) => [x.plate, x.car].filter(Boolean).join(' · ')
  const words = { t, workshopName: workshop?.name || '', formatDate, bank: bankLine(workshop) }

  const askedAboutJob = (job) => {
    const next = { ...asked, [job.id]: Date.now() }
    setAsked(next)
    try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* private window: asks again next time */ }
    toast.success(t('qt_asked_toast'))
  }
  // Saving the quotation again starts its three days over (see needsFollowUp).
  const askedAboutQuote = (quote) => updateQuote(quote.id, { status: 'sent' })
    .then(() => toast.success(t('qt_asked_toast')), e => toast.error(e.message))

  const summary = [
    owed.length && t(owed.length === 1 ? 'mw_owed_one' : 'mw_owed_n', { n: owed.length }),
    unanswered.length && t(unanswered.length === 1 ? 'qt_due_one' : 'qt_due_n', { n: unanswered.length }),
  ].filter(Boolean).join(' · ')
  const group = (title, total, rows) => rows.length > 0 && (
    <section aria-label={title}>
      <h3 className="flex items-baseline justify-between gap-3 px-1 pb-2 text-sm font-semibold text-charcoal"><span>{title}</span><span>{formatRM(total)}</span></h3>
      <ul className="card divide-y divide-hairline">{rows}</ul>
    </section>
  )

  return (
    <>
      {count > 0 && <Nudge icon={HandCoins} tone="green" data-tour="money" action={t('qt_due_see')} onClick={() => setOpen(true)}
        title={t('mw_title', { total: formatRM(owedTotal + unansweredTotal) })} sub={summary} />}
      {open && (
        <Sheet title={t('mw_sheet')} onClose={() => setOpen(false)}>
          {!count && <p className="py-10 text-center font-semibold text-charcoal">{t('qt_due_none')}</p>}
          {group(t('mw_owed'), owedTotal, owed.map(({ job, amount }) => (
            <Row key={job.id} name={job.owner} car={carOf(job)} note={quiet(job)} amount={amount}
              href={whatsappLink({ customer_phone: job.phone }, owedText(job, words))}
              onAsk={() => askedAboutJob(job)} onOpen={() => { setOpen(false); onOpenJob(job) }} />
          )))}
          {group(t('mw_unanswered'), unansweredTotal, unanswered.map(({ quote, amount }) => (
            <Row key={quote.id} name={quote.customer_name} car={carOf(quote)} note={quiet(quote)} amount={amount}
              href={whatsappLink(quote, followUpText(quote, words))}
              onAsk={() => askedAboutQuote(quote)} onOpen={() => navigate('/quotations', { state: { due: true } })} />
          )))}
        </Sheet>
      )}
    </>
  )
}
