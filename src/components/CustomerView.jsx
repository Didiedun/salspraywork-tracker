import { useState, useEffect, useRef } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { PaymentBadge, TypeBadge } from './StatusBadge'
import { AppIcon } from './ui'
import { ReceiptModal } from './ReceiptModal'
import { paymentStatus, SPRAY_STAGES } from '../constants'
import { useLang } from '../context/LanguageContext'
import { WhatsAppIcon } from './icons'
import { Lightbox } from './Lightbox'
import { ArrowLeft, CalendarCheck, CalendarClock, Car, Check, ChevronDown, ChevronRight, Clock, FileText, Globe, Hammer, Image, Layers, MessagesSquare, PaintBucket, Phone, Printer, RefreshCw, Search, Shield, Sparkles, SprayCan, Star, UserRound, Wallet, Wrench } from 'lucide-react'

function timeAgo(dateStr, lang) {
  if (!dateStr) return null
  const diff = Math.floor((Date.now() - new Date(dateStr)) / 1000)
  if (diff < 120)  return lang === 'ms' ? 'baru sahaja' : 'just now'
  if (diff < 3600) { const m = Math.floor(diff / 60);   return lang === 'ms' ? `${m} minit lalu`  : `${m} min ago` }
  if (diff < 86400){ const h = Math.floor(diff / 3600); return lang === 'ms' ? `${h} jam lalu`    : `${h}h ago` }
  const d = Math.floor(diff / 86400)
  return lang === 'ms' ? `${d} hari lalu` : `${d}d ago`
}

function InstagramIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5"/>
      <circle cx="12" cy="12" r="4"/>
      <circle cx="17.5" cy="6.5" r="0.5" fill="currentColor" stroke="none"/>
    </svg>
  )
}

function TikTokIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor">
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.27 6.27 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.18 8.18 0 0 0 4.78 1.52V6.75a4.85 4.85 0 0 1-1.01-.06Z"/>
    </svg>
  )
}

const SERVICES = [
  ['Ketuk & Tarik', 'Baiki kemek & kerosakan panel', Hammer, 'gray'],
  ['Dempul',        'Haluskan badan kereta sebelum cat', Layers, 'orange'],
  ['Cat Spray',     'Semburan cat penuh atau bahagian', SprayCan, 'blue'],
  ['Polish & Wax',  'Gilap semula badan kereta', Sparkles, 'purple'],
  ['Ceramic Coat',  'Salutan pelindung badan kereta', Shield, 'teal'],
  ['Full Duco',     'Cat semula keseluruhan kereta', PaintBucket, 'indigo'],
]

export function Logo({ workshop, className }) {
  return workshop.logo_url
    ? <img src={workshop.logo_url} alt="" className={`flex-shrink-0 rounded-[27%] bg-surface-card object-cover shadow-card ${className}`} />
    : <span className={`app-icon tone-blue ${className}`}><Wrench className="h-1/2 w-1/2" aria-hidden="true" /></span>
}

// How far the car has come. Drawn once, not animated: this opens on every kind of phone.
function Ring({ step, total, done }) {
  const r = 42, length = 2 * Math.PI * r
  return (
    <div className="relative h-24 w-24 flex-shrink-0" aria-hidden="true">
      <svg viewBox="0 0 96 96" className="h-full w-full -rotate-90" fill="none" strokeWidth="9" strokeLinecap="round">
        <circle cx="48" cy="48" r={r} className="stroke-hairline" />
        <circle cx="48" cy="48" r={r} className={done ? 'stroke-badge-success' : 'stroke-primary'}
          strokeDasharray={`${length * step / total} ${length}`} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-display text-xl font-bold text-ink">
        {done ? <Check className="h-9 w-9 text-badge-success" strokeWidth={3} /> : <>{step}<span className="text-sm font-semibold text-mute">/{total}</span></>}
      </span>
    </div>
  )
}

function Fact({ icon, tone, label, children }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <AppIcon icon={icon} tone={tone} size="sm" />
      <dt className="flex-shrink-0 text-sm text-charcoal">{label}</dt>
      <dd className="min-w-0 flex-1 text-right text-sm font-semibold text-ink">{children}</dd>
    </div>
  )
}

export function CustomerView() {
  const { slug } = useParams()
  const { t, lang, setLang } = useLang()
  const [workshop, setWorkshop]   = useState(null)
  const [wsLoading, setWsLoading] = useState(true)

  const [mode, setMode]             = useState('plate')
  const [query, setQuery]           = useState('')
  const [jobs, setJobs]             = useState([])
  const [activeJob, setActiveJob]   = useState(null)
  const [searched, setSearched]     = useState(false)
  const [loading, setLoading]       = useState(false)
  const [searchError, setSearchError] = useState('')
  const [lightbox, setLightbox]     = useState(null)
  const [beforeAfter, setBeforeAfter] = useState(false)
  const [showReceipt, setShowReceipt] = useState(false)
  const [payLoading, setPayLoading]   = useState(false)
  const [payError, setPayError]       = useState('')
  const [copied, setCopied] = useState(false)
  const result = useRef(null)

  const payOnline = async (jobId) => {
    setPayLoading(true); setPayError('')
    try {
      const { data, error } = await supabase.functions.invoke('create-bill-public', {
        body: { job_id: jobId, return_url: window.location.href },
      })
      if (error || !data?.payment_url) {
        let msg = t('cv_pay_err')
        try { const body = await error?.context?.json?.(); msg = body?.error || msg } catch { /* keep default */ }
        throw new Error(data?.error || msg)
      }
      window.location.href = data.payment_url
    } catch (e) {
      setPayError(e.message)
      setPayLoading(false)
    }
  }

  useEffect(() => {
    if (!slug) { setWsLoading(false); return }
    // Workshops are not readable when logged out; workshop_public returns only what this
    // page and its invoice show. Until 20261002120100 is applied the function doesn't
    // exist, so fall back to the old direct read (remove once every database has it).
    const fallback = () => supabase.from('workshops')
      .select('name, slug, logo_url, phone, address, instagram, tiktok, stages, toyyibpay_secret_set, toyyibpay_category_code, toyyibpay_sandbox')
      .eq('slug', slug).maybeSingle()
      .then(({ data: w }) => w && {
        ...w, online_payments: !!w.toyyibpay_secret_set && !!w.toyyibpay_category_code && w.toyyibpay_sandbox === false,
      })
    supabase.rpc('workshop_public', { p_slug: slug })
      .then(({ data, error }) => (error ? fallback() : data))
      .then((w) => { setWorkshop(w || null); setWsLoading(false) }, () => setWsLoading(false))
  }, [slug])

  const copyAccount = async () => {
    try { await navigator.clipboard.writeText(workshop.bank_account.replace(/\D/g, '')) } catch { return }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const search = async (e) => {
    e.preventDefault()
    if (!workshop) return
    const q = query.trim().toUpperCase().replace(/\s+/g, '')
    if (!q) return
    setLoading(true); setSearched(false); setActiveJob(null); setJobs([]); setSearchError('')
    // Jobs are not readable when logged out; track_jobs returns exact matches only
    // (full plate, or the full phone number), with the customer's number masked.
    const { data, error } = await supabase.rpc('track_jobs',
      mode === 'plate' ? { p_slug: slug, p_plate: q } : { p_slug: slug, p_phone: query })
    const list = Array.isArray(data) ? data : []
    if (error) setSearchError(t('cv_search_error'))
    if (mode === 'plate') setActiveJob(list[0] || null)
    else {
      setJobs(list)
      if (list.length === 1) setActiveJob(list[0])
    }
    setSearched(true); setLoading(false)
  }

  const job          = activeJob
  // The answer replaces the search form, so take the reader (and screen readers) to it.
  useEffect(() => {
    if (!activeJob) return
    window.scrollTo(0, 0)
    result.current?.focus({ preventScroll: true })
  }, [activeJob])
  // Back to the list when a phone number has several cars, otherwise back to the search.
  const back = () => {
    setActiveJob(null); setBeforeAfter(false); setPayError('')
    if (jobs.length < 2) { setQuery(''); setSearched(false); setJobs([]) }
  }
  const photos         = job?.job_attachments?.filter(a => a.type === 'photo') || []
  const firstPhoto     = photos[0]
  const lastPhoto      = photos[photos.length - 1]
  const hasPhotos      = photos.length > 0
  const hasBeforeAfter = photos.length >= 2

  const wsWaNum = workshop?.phone ? (() => { const d = workshop.phone.replace(/\D/g,''); return d.startsWith('60') ? d : '60'+d.replace(/^0/,'') })() : null
  const formatDate   = (d) => d ? new Date(d).toLocaleDateString(lang === 'en' ? 'en-MY' : 'ms-MY', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'
  const formatMoney  = (v) => v != null ? `RM ${Number(v).toFixed(2)}` : '-'
  const balance      = job ? (Number(job.total_amount) || 0) - (Number(job.discount) || 0) - (Number(job.downpayment) || 0) : 0
  const pStatus      = job ? paymentStatus(job) : null
  const stageList    = Array.isArray(workshop?.stages) && workshop.stages.length > 0 ? workshop.stages : SPRAY_STAGES
  const stageIdx     = job ? Math.max(stageList.findIndex(s => s.value === job.stage), 0) : 0
  const isDone       = job ? stageIdx === stageList.length - 1 : false

  if (wsLoading) return (
    <div className="min-h-dvh bg-canvas flex items-center justify-center">
      <RefreshCw className="w-6 h-6 text-mute animate-spin" />
    </div>
  )

  if (!workshop) return (
    <div className="min-h-dvh bg-canvas flex flex-col items-center justify-center p-4 text-center">
      <AppIcon icon={Wrench} tone="gray" size="lg" />
      <p className="mt-4 font-display font-bold text-ink text-lg">{t('cv_ws_missing')}</p>
      <p className="text-mute text-sm mt-1">{t('cv_ws_gone')}</p>
    </div>
  )

  return (
    <div className="min-h-dvh bg-canvas flex flex-col">
      <header className="mx-auto flex w-full max-w-xl items-center gap-3 px-4 pt-3">
        {job ? (
          <button type="button" onClick={back} className="-ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-full px-1 text-sm font-semibold text-primary">
            <ArrowLeft className="h-5 w-5" aria-hidden="true" /> {jobs.length > 1 ? t('cv_back_list') : t('cv_search_other')}
          </button>
        ) : null}
        <button type="button" onClick={() => setLang(lang === 'ms' ? 'en' : 'ms')}
          className="ml-auto inline-flex min-h-11 flex-shrink-0 items-center gap-1.5 rounded-full px-1 text-sm font-semibold text-primary">
          <Globe className="h-4 w-4" aria-hidden="true" /> {t('lang_other')}
        </button>
      </header>

      <main className="mx-auto w-full max-w-xl flex-1 space-y-4 px-4 pb-10 pt-2">
        {job ? (
          <div className="flex items-center gap-3 pb-1">
            <Logo workshop={workshop} className="h-10 w-10" />
            <h1 className="min-w-0 truncate font-display text-xl font-bold text-ink">{workshop.name}</h1>
          </div>
        ) : (
          <div className="flex flex-col items-center pb-2 pt-4 text-center sm:pt-8">
            <Logo workshop={workshop} className="h-20 w-20" />
            <h1 className="mt-4 font-display text-[1.75rem] font-bold leading-tight text-ink sm:text-[2.125rem]">{workshop.name}</h1>
            <p className="mt-1 text-charcoal">{t('cv_subtitle')}</p>
          </div>
        )}

        {!job && (
          <form onSubmit={search} className="card space-y-3 p-4">
            <div className="segmented flex w-full">
              {[['plate', t('cv_plate_tab')], ['phone', t('cv_phone_tab')]].map(([m, label]) => (
                <button key={m} type="button" aria-pressed={mode === m}
                  onClick={() => { setMode(m); setQuery(''); setSearched(false); setJobs([]) }}
                  className={`segmented-item ${mode === m ? 'segmented-item-on' : ''}`}>{label}</button>
              ))}
            </div>
            <div className="relative">
              {mode === 'plate'
                ? <Car   className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" aria-hidden="true" />
                : <Phone className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" aria-hidden="true" />}
              <input aria-label={mode === 'plate' ? t('cv_plate_tab') : t('cv_phone_tab')} value={query}
                type={mode === 'plate' ? 'text' : 'tel'} autoComplete={mode === 'plate' ? 'off' : 'tel'}
                onChange={e => setQuery(mode === 'plate' ? e.target.value.toUpperCase() : e.target.value)}
                placeholder={mode === 'plate' ? t('cv_plate_ph') : t('cv_phone_ph')} className="search min-h-12" />
            </div>
            <button type="submit" disabled={loading} className="ui-primary min-h-12 w-full text-base">
              {loading ? <RefreshCw className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Search className="h-5 w-5" aria-hidden="true" />}
              {t('cv_search')}
            </button>
          </form>
        )}

        {/* Several cars under one phone number */}
        {searched && mode === 'phone' && jobs.length > 1 && !job && (
          <section className="space-y-2">
            <h2 className="px-1 text-sm font-semibold text-charcoal">{jobs.length} {t('cv_multiple')}</h2>
            <ul className="card divide-y divide-hairline overflow-hidden">
              {jobs.map(j => (
                <li key={j.id}>
                  <button type="button" onClick={() => setActiveJob(j)} className="flex w-full items-center gap-3 p-4 text-left transition-colors hover:bg-canvas">
                    <span className="min-w-0 flex-1">
                      <span className="plate text-base">{j.plate}</span>
                      <span className="mt-1.5 block text-sm font-semibold text-ink">{stageList.find(s => s.value === j.stage)?.label || j.stage}</span>
                      <span className="mt-0.5 block text-xs text-mute">{j.car} · {formatDate(j.date_in || j.created_at)}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 flex-shrink-0 text-ash" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* The search itself failed (connection), which is not the same as "not found" */}
        {searched && searchError && (
          <p role="alert" className="rounded-2xl bg-red-50 p-4 text-center text-sm font-medium text-red-700">{searchError}</p>
        )}

        {searched && !searchError && !job && jobs.length === 0 && (
          <div role="status" className="card flex flex-col items-center p-8 text-center">
            <AppIcon icon={Search} tone="gray" />
            <p className="mt-3 font-semibold text-ink">{t('cv_not_found')}</p>
            <p className="mt-1 text-sm text-mute">{mode === 'plate' ? t('cv_check_plate') : t('cv_check_phone')}</p>
          </div>
        )}

        {!searched && !job && (
          <Link to="tanya" className="card flex items-center gap-3 p-4 transition-colors hover:bg-surface-bone">
            <AppIcon icon={MessagesSquare} tone="pink" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-ink">{t('cv_ask')}</span>
              <span className="block text-sm text-charcoal">{t('cv_ask_sub')}</span>
            </span>
            <ChevronRight className="h-4 w-4 flex-shrink-0 text-ash" aria-hidden="true" />
          </Link>
        )}

        {!searched && !job && (
          <section className="space-y-2 pt-2">
            <h2 className="px-1 font-display text-lg font-bold text-ink">{t('cv_services')}</h2>
            <ul className="card divide-y divide-hairline sm:grid sm:grid-cols-2 sm:divide-y-0">
              {SERVICES.map(([name, desc, icon, tone]) => (
                <li key={name} className="flex items-center gap-3 px-4 py-3">
                  <AppIcon icon={icon} tone={tone} />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink">{name}</span>
                    <span className="block text-xs text-mute">{desc}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {job && (
          <>
            {/* The answer to "where is my car?", in one glance */}
            <section ref={result} tabIndex={-1} aria-label={t('cv_stage_lbl')} className="card p-5 focus:outline-none">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="plate text-2xl">{job.plate}</p>
                  <p className="mt-1.5 text-sm text-charcoal">{job.car}</p>
                </div>
                <TypeBadge type={job.type} />
              </div>
              <div className="mt-5 flex items-center gap-5">
                <Ring step={stageIdx + 1} total={stageList.length} done={isDone} />
                <div className="min-w-0">
                  <p className="text-sm text-mute">{t('cv_stage_lbl')}<span className="sr-only">, {t('cv_step_of', { n: stageIdx + 1, total: stageList.length })}</span></p>
                  <p className={`mt-0.5 break-words font-display text-2xl font-bold leading-tight ${isDone ? 'text-badge-success' : 'text-ink'}`}>
                    {isDone ? t('cv_ready_title') : stageList[stageIdx]?.label}
                  </p>
                  <p className="mt-1 text-sm text-charcoal">{isDone ? t('cv_ready_sub') : t('cv_next', { stage: stageList[stageIdx + 1]?.label })}</p>
                </div>
              </div>
              {job.updated_at && (
                <p className="mt-4 flex items-center gap-1.5 text-xs text-mute">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {t('cv_updated')} {timeAgo(job.updated_at, lang)}
                </p>
              )}
              <details className="group mt-3 border-t border-hairline">
                <summary className="-mb-3 flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 pt-1 text-sm font-semibold text-primary [&::-webkit-details-marker]:hidden">
                  {t('cv_all_stages')} <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <ol className="pb-1 pt-5">
                  {stageList.map((s, i) => {
                    const past = i < stageIdx || isDone, now = i === stageIdx && !isDone
                    return (
                      <li key={s.value} aria-current={now ? 'step' : undefined} className="relative flex gap-3 pb-4 last:pb-0">
                        {i < stageList.length - 1 && <span className={`absolute bottom-0 left-[11px] top-6 w-0.5 ${past ? 'bg-primary' : 'bg-hairline'}`} aria-hidden="true" />}
                        <span className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full ${past ? 'bg-primary text-white' : now ? 'border-2 border-primary' : 'border-2 border-hairline'}`} aria-hidden="true">
                          {past ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : now && <span className="h-2 w-2 rounded-full bg-primary" />}
                        </span>
                        <span className={`pt-0.5 text-sm ${now ? 'font-bold text-primary' : past ? 'text-ink' : 'text-mute'}`}>{s.label}</span>
                      </li>
                    )
                  })}
                </ol>
              </details>
            </section>

            <dl className="card divide-y divide-hairline">
              {job.est_completion && !isDone && <Fact icon={CalendarClock} tone="orange" label={t('cv_est')}>{formatDate(job.est_completion)}</Fact>}
              <Fact icon={CalendarCheck} tone="blue" label={t('cv_date_in')}>{formatDate(job.date_in || job.created_at)}</Fact>
              <Fact icon={UserRound} tone="gray" label={t('cv_owner')}>{job.owner}</Fact>
              {job.notes && (
                <div className="flex gap-3 px-4 py-3">
                  <AppIcon icon={FileText} tone="indigo" size="sm" />
                  <div className="min-w-0 pt-1">
                    <dt className="text-sm text-charcoal">{t('cv_notes_lbl')}</dt>
                    <dd className="mt-0.5 whitespace-pre-line break-words text-sm text-ink">{job.notes}</dd>
                  </div>
                </div>
              )}
            </dl>

            <section className="card p-5" aria-label={t('pay_info')}>
              <div className="flex items-center gap-3">
                <AppIcon icon={Wallet} tone="green" size="sm" />
                <h2 className="flex-1 text-sm font-semibold text-ink">{t('pay_info')}</h2>
                <PaymentBadge job={job} />
              </div>
              {!job.paid && balance > 0 && (
                <div className="mt-4">
                  <p className="text-sm text-mute">{t('pay_balance')}</p>
                  <p className="mt-1 font-display text-[2.125rem] font-bold leading-none text-ink">{formatMoney(balance)}</p>
                </div>
              )}
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-charcoal">{t('pay_total')}</dt><dd className="font-semibold text-ink">{formatMoney(job.total_amount)}</dd></div>
                {Number(job.discount) > 0 && (
                  <div className="flex justify-between gap-3"><dt className="text-charcoal">{t('rc_discount')}</dt><dd className="font-semibold text-badge-success">− {formatMoney(job.discount)}</dd></div>
                )}
                {job.downpayment > 0 && (
                  <div className="flex justify-between gap-3"><dt className="text-charcoal">{t('pay_deposit_paid')}</dt><dd className="font-semibold text-ink">− {formatMoney(job.downpayment)}</dd></div>
                )}
              </dl>
              {/* Live gateways only (the server refuses test mode too); online payments start at RM1 */}
              {!job.paid && workshop.online_payments && balance >= 1 && (
                <>
                  <button type="button" onClick={() => payOnline(job.id)} disabled={payLoading} className="ui-primary mt-4 min-h-12 w-full text-base">
                    {payLoading && <RefreshCw className="h-5 w-5 animate-spin" aria-hidden="true" />}
                    {t('cv_pay_now')}
                  </button>
                  {payError && <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{payError}</p>}
                </>
              )}
              {!job.paid && balance > 0 && workshop.bank_account && (
                <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-canvas py-3 pl-4 pr-3">
                  <div className="min-w-0">
                    <p className="text-xs text-mute">{t('bank_transfer_to')}</p>
                    <p className="mt-0.5 break-words font-bold text-ink">{workshop.bank_account}</p>
                    <p className="text-xs text-charcoal">{[workshop.bank_name, workshop.bank_holder].filter(Boolean).join(' · ')}</p>
                  </div>
                  <button type="button" onClick={copyAccount} className="min-h-11 flex-shrink-0 rounded-full bg-surface-card px-4 text-sm font-semibold text-primary shadow-thumb">
                    {copied ? t('copied') : t('copy')}
                  </button>
                </div>
              )}
            </section>

            {hasPhotos && (
              <section className="card p-5" aria-label={t('cv_photos_lbl')}>
                <div className="flex items-center gap-3">
                  <AppIcon icon={Image} tone="purple" size="sm" />
                  <h2 className="flex-1 text-sm font-semibold text-ink">{t('cv_photos_lbl')}</h2>
                  <span className="text-sm text-mute">{photos.length}</span>
                </div>
                {hasBeforeAfter && (
                  <div className="segmented mt-4 flex w-full">
                    {[[false, t('cv_photos_all')], [true, t('cv_ba_toggle')]].map(([on, label]) => (
                      <button key={label} type="button" aria-pressed={beforeAfter === on} onClick={() => setBeforeAfter(on)}
                        className={`segmented-item ${beforeAfter === on ? 'segmented-item-on' : ''}`}>{label}</button>
                    ))}
                  </div>
                )}
                <div className={`mt-4 grid gap-2 ${beforeAfter || photos.length === 1 ? 'grid-cols-2' : 'grid-cols-3'}`}>
                  {(beforeAfter
                    ? [[firstPhoto, t('cv_before')], [lastPhoto, t('cv_after')]]
                    : photos.map(p => [p, stageList.find(s => s.value === p.stage)?.label || p.stage])
                  ).map(([p, label], i) => (
                    <button key={`${p.id}-${i}`} type="button" onClick={() => setLightbox(p.url)} className="relative block overflow-hidden rounded-xl bg-surface-bone">
                      <img src={p.url} alt={label || t('cv_photos_lbl')} loading="lazy" decoding="async" className="aspect-square w-full object-cover" />
                      {label && <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/80 to-ink/0 px-2 pb-1.5 pt-6 text-left text-xs font-medium leading-tight text-white" aria-hidden="true"><span className="line-clamp-2">{label}</span></span>}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {isDone && workshop.review_url && (
              <a href={workshop.review_url} target="_blank" rel="noreferrer" className="card flex min-h-12 items-center gap-3 px-4 py-3 text-sm font-semibold text-ink">
                <AppIcon icon={Star} tone="orange" size="sm" /> <span className="flex-1">{t('review_give')}</span>
                <ChevronRight className="h-4 w-4 text-ash" aria-hidden="true" />
              </a>
            )}

            <div className={`grid gap-3 ${wsWaNum ? 'grid-cols-2' : ''}`}>
              {wsWaNum && (
                <a href={`https://wa.me/${wsWaNum}?text=${encodeURIComponent(t('wa_msg') + ' ' + job.plate)}`} target="_blank" rel="noreferrer"
                  className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-badge-success px-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-700">
                  <WhatsAppIcon className="h-5 w-5" /> {t('cv_wa')}
                </a>
              )}
              <button type="button" onClick={() => setShowReceipt(true)}
                className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-surface-card px-3 text-sm font-semibold text-ink shadow-card transition-colors hover:bg-surface-bone">
                <Printer className="h-4 w-4" aria-hidden="true" /> {t('cv_receipt')}
              </button>
            </div>
          </>
        )}
      </main>

      <footer className="mx-auto flex w-full max-w-xl flex-col items-center gap-1 px-4 text-center text-xs text-mute" style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom))' }}>
        <div className="flex items-center gap-1">
          {workshop.phone && <a href={`tel:${workshop.phone.replace(/[^\d+]/g, '')}`} className="inline-flex min-h-11 items-center gap-1.5 px-2 text-sm font-semibold text-primary"><Phone className="h-4 w-4" aria-hidden="true" /> {workshop.phone}</a>}
          {workshop.instagram && (
            <a href={`https://instagram.com/${workshop.instagram}`} target="_blank" rel="noreferrer" className="flex h-11 w-11 items-center justify-center text-charcoal" aria-label="Instagram"><InstagramIcon className="h-5 w-5" /></a>
          )}
          {workshop.tiktok && (
            <a href={`https://www.tiktok.com/@${workshop.tiktok}`} target="_blank" rel="noreferrer" className="flex h-11 w-11 items-center justify-center text-charcoal" aria-label="TikTok"><TikTokIcon className="h-5 w-5" /></a>
          )}
        </div>
        {workshop.address && <p className="max-w-sm">{workshop.address}</p>}
        <p>
          <Link to="/" className="inline-flex min-h-11 items-center px-1 underline underline-offset-2">{t('cv_powered')}</Link> · <Link to="/privasi" className="inline-flex min-h-11 items-center px-1 underline underline-offset-2">{t('legal_privacy')}</Link>
        </p>
      </footer>

      {lightbox && <Lightbox src={lightbox} onClose={() => setLightbox(null)} />}

      {showReceipt && job && (
        <ReceiptModal job={job} workshop={workshop} onClose={() => setShowReceipt(false)} />
      )}
    </div>
  )
}
