import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, ChevronLeft, Download, Loader, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useLang } from '../context/LanguageContext'
import { useNotify } from '../context/NotifyContext'
import { useStages } from '../hooks/useStages'
import { fetchAllRows } from '../lib/exportJobs'
import { supabase } from '../lib/supabase'
import { catKey, FORM, taxFiles, taxYear } from '../lib/tax'
import { zip } from '../lib/zip'
import { PageHeader } from './PageHeader'
import { Stat, Stepper } from './ui'

const rm = (v) => `${v < 0 ? '−' : ''}RM ${Math.abs(v).toLocaleString('ms-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

// The year for LHDN: what is still missing, the figures in Form B's order, and one file
// with everything for the accountant.
export function TaxYear({ year, months, onYear, onMonth }) {
  const { workshop } = useApp()
  const { t, lang } = useLang()
  const { toast } = useNotify()
  const { isComplete } = useStages()
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

  useEffect(() => {
    if (!workshop?.id) return
    let here = true
    Promise.all(['jobs', 'expenses'].map(table => fetchAllRows(supabase, table, workshop.id)))
      .then(([jobs, expenses]) => { if (here) setRows({ jobs, expenses }) }, e => { if (here) setError(e.message) })
    return () => { here = false }
  }, [workshop?.id])

  const sum = rows && taxYear(rows.jobs, rows.expenses, year, isComplete)

  const download = async () => {
    const list = sum.expenses.filter(e => e.receipt_path).sort((a, b) => a.date.localeCompare(b.date))
    const names = {}, photos = []
    try {
      setBusy(t('saving'))
      for (let i = 0; i < list.length; i += 5) {
        setBusy(t('tax_photo_n', { n: Math.min(i + 5, list.length), total: list.length }))
        await Promise.all(list.slice(i, i + 5).map(async (e, k) => {
          const { data } = await supabase.storage.from('receipts').download(e.receipt_path)
          if (!data) return
          const name = `${t('tax_f_folder')}/${String(i + k + 1).padStart(3, '0')}_${e.date}_${t(catKey(e)).replace(/[^\w]+/g, '-')}.${e.receipt_path.split('.').pop()}`
          photos.push([name, new Uint8Array(await data.arrayBuffer())]); names[e.id] = name
        }))
      }
      const url = URL.createObjectURL(zip([...Object.entries(taxFiles(sum, { year, workshop, lang, t, files: names })), ...photos.sort((a, b) => a[0].localeCompare(b[0]))]))
      Object.assign(document.createElement('a'), { href: url, download: `${t('tax_f_zip')}-${year}.zip` }).click()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
      if (photos.length < list.length) toast.error(t('tax_failed_n', { n: list.length - photos.length }))
    } catch (e) { toast.error(e.message) }
    setBusy('')
  }

  const chips = (list) => (
    <span className="mt-2 flex flex-wrap gap-2">
      {list.map(([m, n]) => (
        <button key={m} type="button" onClick={() => onMonth(m)} className="min-h-11 rounded-full bg-surface-bone px-4 text-sm font-semibold text-primary hover:bg-hairline">
          {months[m - 1]}{n ? ` · ${n}` : ''}
        </button>
      ))}
    </span>
  )
  const checks = sum && [
    sum.noSpending.length > 0 && [t('tax_no_spending'), sum.noSpending.map(m => [m])],
    sum.wagesTwice.length > 0 && [t('tax_wages_twice'), sum.wagesTwice.map(m => [m])],
    sum.noReceipt.length > 0 && [t('tax_no_receipt'), sum.noReceipt],
  ].filter(Boolean)
  const line = (code, text, value, total) => (
    <div key={text} className={`flex items-baseline gap-3 px-4 py-3 text-sm sm:px-5 ${total ? 'bg-surface-bone font-bold text-ink' : 'text-body'}`}>
      <dt className="flex min-w-0 flex-1 gap-3"><span className="w-8 flex-shrink-0 text-xs leading-5 text-mute">{code || '\u00a0'}</span><span>{text}</span></dt>
      <dd className="whitespace-nowrap font-semibold tabular-nums text-ink">{rm(value)}</dd>
    </div>
  )

  return (
    <div className="app-page">
      <Link to="/finance" className="inline-flex min-h-11 items-center gap-1 pr-3 text-sm font-semibold text-primary"><ChevronLeft className="h-4 w-4" aria-hidden="true" /> {t('nav_finance')}</Link>
      <PageHeader title={t('tax_title', { year })} description={t('tax_sub')} actions={
        <Stepper label={t('tax_year')} onPrev={() => onYear(year - 1)} onNext={() => onYear(year + 1)} last={year >= new Date().getFullYear()}>{year}</Stepper>
      } />
      {error ? <p role="alert" className="rounded-2xl bg-red-50 p-4 text-sm text-red-700">{error}</p>
        : !sum ? <p className="py-10 text-center text-sm text-mute">{t('loading')}</p>
        : !sum.jobs.length && !sum.expenses.length && !sum.open.n ? <p className="ui-empty text-sm text-charcoal">{t('tax_empty', { year })}</p>
        : <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4" aria-label={t('tax_title', { year })}>
            <Stat icon={TrendingUp} tone="green" label={t('tax_sales')} value={rm(sum.lines.N3)} className="fin-stat" />
            <Stat icon={TrendingDown} tone="red" label={t('tax_costs')} value={rm(sum.lines.N7 + sum.lines.N25)} className="fin-stat" />
            <Stat icon={Wallet} tone={sum.lines.N26 < 0 ? 'red' : 'blue'} label={t(sum.lines.N26 < 0 ? 'fin_loss' : 'fin_profit')} className="fin-stat col-span-2 sm:col-span-1"
              value={<span className={sum.lines.N26 < 0 ? 'text-red-700' : 'text-badge-success'}>{rm(sum.lines.N26)}</span>} />
          </section>

          <section className="card p-4 sm:p-5" aria-labelledby="tax-check">
            <h2 id="tax-check" className="flex items-center gap-2 font-display text-base font-bold text-ink">
              {checks.length ? <AlertTriangle className="h-5 w-5 text-amber-600" aria-hidden="true" /> : <CheckCircle2 className="h-5 w-5 text-badge-success" aria-hidden="true" />}
              {t(checks.length ? 'tax_check' : 'tax_ok')}
            </h2>
            {checks.map(([text, list]) => <div key={text} className="mt-4 text-sm text-body">{text}{chips(list)}</div>)}
          </section>

          <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
            <section className="card overflow-hidden" aria-labelledby="tax-form">
              <div className="p-4 sm:px-5"><h2 id="tax-form" className="font-display text-base font-bold text-ink">{t('tax_form')}</h2><p className="mt-0.5 text-xs text-mute">{t('tax_form_sub')}</p></div>
              <dl className="divide-y divide-hairline border-t border-hairline">
                {FORM.filter(l => l.auto).map(l => line(l.code, l[lang === 'en' ? 'en' : 'ms'], sum.lines[l.code], l.total))}
              </dl>
            </section>
            <div className="space-y-4">
              <section className="card p-4 sm:p-5">
                <button type="button" onClick={download} disabled={!!busy} className="ui-primary w-full">
                  {busy ? <Loader className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />} {busy || t('tax_download')}
                </button>
                <p className="mt-3 text-xs leading-relaxed text-mute">{t('tax_download_sub')}</p>
              </section>
              <section className="card overflow-hidden" aria-labelledby="tax-more">
                <h2 id="tax-more" className="p-4 font-display text-base font-bold text-ink sm:px-5">{t('tax_more')}</h2>
                <dl className="divide-y divide-hairline border-t border-hairline">
                  {line('N35', t('tax_debtors'), sum.debtors)}
                  {line('', t('tax_open'), sum.open.amount)}
                  {line('', t('fin_cat_mesin'), sum.outside.mesin)}
                  {line('', t('fin_cat_ambilan'), sum.outside.ambilan)}
                </dl>
              </section>
              <ul className="space-y-2 px-1 text-xs leading-relaxed text-mute">
                {['tax_n_basis', 'tax_n_stock', 'tax_n_keep', 'tax_n_check'].map(k => <li key={k}>{t(k, { year, next: year + 1 })}</li>)}
              </ul>
            </div>
          </div>
        </>}
    </div>
  )
}
