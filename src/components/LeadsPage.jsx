import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Car, Check, Copy, FileText, Flag, Link2, MapPin, MessagesSquare, Phone, Plus, RotateCcw, Search, Trash2, Wrench, X } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useLang } from '../context/LanguageContext'
import { useNotify } from '../context/NotifyContext'
import { useJobs } from '../hooks/useJobs'
import { useLeads } from '../hooks/useLeads'
import { useQuotations } from '../hooks/useQuotations'
import { LEAD_GROUPS, LEAD_SOURCES, enquiryUrl, leadIsDue, leadIsLate, leadState, pastJobs } from '../lib/leads'
import { formatRM, quoteNumber, quoteTotal, waNumber } from '../lib/quotations'
import { PageHeader } from './PageHeader'
import { WhatsAppIcon } from './icons'
import { AppIcon, Sheet } from './ui'

const TONES = ['blue', 'green', 'purple', 'teal', 'orange', 'pink', 'indigo']
const PILL = { new: 'blue', contacted: 'blue', quoted: 'purple', won: 'green', lost: 'gray' }
const field = 'w-full min-h-11 rounded-xl border-0 bg-surface-card px-4 py-2.5 text-sm text-ink placeholder-mute focus:outline-none focus:ring-2 focus:ring-primary/40'

function Avatar({ lead }) {
  const tone = TONES[[...lead.name].reduce((n, c) => n + c.codePointAt(0), 0) % TONES.length]
  return <span className={`app-icon tone-${tone} h-11 w-11 !rounded-full font-display font-bold`} aria-hidden="true">{[...lead.name][0].toUpperCase()}</span>
}

function StatePill({ lead, state }) {
  const { t } = useLang()
  const late = leadIsLate(lead, state)
  const minutes = Math.max(1, Math.floor((Date.now() - Date.parse(lead.created_at)) / 60000))
  const wait = minutes < 60 ? t('lead_min', { n: minutes }) : minutes < 1440 ? t('lead_hour', { n: Math.floor(minutes / 60) }) : t('lead_day', { n: Math.floor(minutes / 1440) })
  const text = state === 'new' ? t('lead_waiting', { time: wait }) : late ? t('lead_follow_up') : t(`lead_state_${state}`)
  return <span className={`pill pill-${late ? (state === 'new' ? 'red' : 'amber') : PILL[state]}`}>{text}</span>
}

function Row({ icon, tone, label, children }) {
  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <AppIcon icon={icon} tone={tone} size="sm" />
      <dt className="flex-shrink-0 text-sm text-charcoal">{label}</dt>
      <dd className="min-w-0 flex-1 break-words text-right text-sm font-semibold text-ink">{children}</dd>
    </div>
  )
}

// Keyed by lead id, so the message box starts fresh for each person.
function Detail({ lead, state, quote, jobs, workshop, locale, onBack, onUpdate, onDelete }) {
  const { t } = useLang()
  const navigate = useNavigate()
  // Added with a number only: no name to greet or to put on a quotation.
  const name = /\p{L}/u.test(lead.name) ? lead.name : ''
  const words = { name: name && ` ${name.split(' ')[0]}`, workshop: workshop?.name || '', car: lead.car || t('lead_car_word') }
  const texts = ['hello', 'date', 'follow'].map(key => [key, t(`lead_msg_${key}`, words)])
  const [draft, setDraft] = useState(texts[state === 'new' ? 0 : 2][1])
  const past = pastJobs(lead, jobs)
  const time = (d) => new Date(d).toLocaleString(locale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
  const closed = state === 'won' || state === 'lost'
  const person = { id: lead.id, name, phone: lead.phone, car: lead.car, message: lead.message }

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[17.5rem_minmax(0,1fr)]">
      <section aria-label={t('lead_chat')} className="card flex flex-col overflow-hidden xl:order-2">
        <div className="flex items-center gap-3 border-b border-hairline p-3 sm:px-5">
          <button type="button" onClick={onBack} aria-label={t('lead_back')} className="-mr-2 flex h-11 w-9 flex-shrink-0 items-center justify-center text-primary lg:hidden"><ArrowLeft className="h-5 w-5" /></button>
          <Avatar lead={lead} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-display text-lg font-bold leading-tight text-ink">{lead.name}</h2>
            <p className="hidden truncate text-xs text-mute sm:block">{lead.phone}</p>
          </div>
          <StatePill lead={lead} state={state} />
        </div>

        <ol className="space-y-3 bg-canvas p-4 sm:p-5 xl:min-h-[15rem]">
          <li data-tour="lead-message" className="max-w-md rounded-2xl rounded-bl-md bg-surface-card p-4 shadow-card">
            <p className="text-xs font-semibold text-primary">{t('lead_from', { source: t(`lead_src_${lead.source}`) })}</p>
            <p className="mt-1 whitespace-pre-line break-words text-ink">{lead.message || t('lead_no_message')}</p>
            <p className="mt-1.5 text-right text-xs text-mute">{time(lead.created_at)}</p>
          </li>
          {quote && (
            <li className="ml-auto max-w-sm rounded-2xl rounded-br-md bg-primary/10 p-4">
              <Link to="/quotations" className="block">
                <span className="text-xs font-semibold text-primary">{quoteNumber(quote)} · {t(`qt_status_${quote.status}`)}</span>
                <span className="mt-0.5 block font-display text-xl font-bold text-ink">{formatRM(quoteTotal(quote))}</span>
              </Link>
            </li>
          )}
          {lead.contacted_at && <li className="text-center text-xs text-mute">{t('lead_contacted_at', { time: time(lead.contacted_at) })}</li>}
        </ol>

        {closed ? (
          <div className="flex items-center justify-between gap-3 border-t border-hairline p-4 sm:px-5">
            <p className="text-sm text-charcoal">{t(`lead_closed_${state}`)}</p>
            {(lead.status === 'lost' || lead.status === 'won') && (
              <button type="button" onClick={() => onUpdate({ status: 'contacted' })} className="ui-secondary flex-shrink-0"><RotateCcw className="h-4 w-4" aria-hidden="true" /> {t('lead_reopen')}</button>
            )}
          </div>
        ) : (
          <div data-tour="lead-reply" className="space-y-3 border-t border-hairline p-4 sm:p-5">
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('lead_templates')}>
              {texts.map(([key, text]) => (
                <button key={key} type="button" aria-pressed={draft === text} onClick={() => setDraft(text)}
                  className={`min-h-11 rounded-full px-4 text-sm font-semibold transition-colors ${draft === text ? 'bg-primary/10 text-primary' : 'bg-surface-bone text-charcoal hover:bg-hairline'}`}>{t(`lead_tpl_${key}`)}</button>
              ))}
            </div>
            <textarea aria-label={t('lead_message')} rows={4} value={draft} onChange={e => setDraft(e.target.value)}
              className="w-full rounded-xl border-0 bg-surface-bone px-4 py-3 text-ink focus:outline-none focus:ring-2 focus:ring-primary/40 sm:text-sm" />
            <a href={`https://wa.me/${waNumber(lead.phone)}?text=${encodeURIComponent(draft)}`} target="_blank" rel="noreferrer"
              onClick={() => onUpdate({ status: 'contacted', contacted_at: new Date().toISOString() })}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-badge-success px-5 font-semibold text-white transition-colors hover:bg-emerald-700">
              <WhatsAppIcon className="h-5 w-5" /> {t('lead_open_wa')}
            </a>
            <p className="text-center text-xs text-mute">{t('lead_wa_note')}</p>
          </div>
        )}
      </section>

      <div className="space-y-4 xl:order-1">
        <dl className="card divide-y divide-hairline py-1">
          <Row icon={Flag} tone="blue" label={t('lead_status')}>{t(`lead_state_${state}`)}</Row>
          <Row icon={MapPin} tone="purple" label={t('lead_source')}>{t(`lead_src_${lead.source}`)}</Row>
          <Row icon={Car} tone="orange" label={t('lead_car')}>{lead.car || '-'}</Row>
          <Row icon={Phone} tone="green" label={t('lead_phone')}><a href={`tel:${lead.phone.replace(/[^\d+]/g, '')}`} className="-my-2.5 inline-flex min-h-11 items-center text-primary">{lead.phone}</a></Row>
        </dl>
        {past.length > 0 && (
          <section className="card p-4">
            <h3 className="text-sm font-semibold text-ink">{t('lead_past', { n: past.length })}</h3>
            <ul className="mt-3 space-y-2">
              {past.slice(0, 3).map(j => (
                <li key={j.id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="plate text-[13px]">{j.plate}</span>
                  <span className="text-mute">{new Date(j.date_in || j.created_at).toLocaleDateString(locale, { month: 'short', year: 'numeric' })}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {!closed && (
          <div data-tour="lead-next" className="card grid gap-2 p-4">
            {!quote && <button type="button" onClick={() => navigate('/quotations', { state: { lead: person } })} className="ui-primary"><FileText className="h-4 w-4" aria-hidden="true" /> {t('lead_make_quote')}</button>}
            {!quote && <button type="button" onClick={() => navigate('/dashboard', { state: { lead: person } })} className="ui-secondary"><Wrench className="h-4 w-4" aria-hidden="true" /> {t('lead_make_job')}</button>}
            {quote && <Link to="/quotations" className="ui-primary"><FileText className="h-4 w-4" aria-hidden="true" /> {t('lead_see_quote')}</Link>}
            <button type="button" onClick={() => onUpdate({ status: 'lost' })} className="ui-secondary"><X className="h-4 w-4" aria-hidden="true" /> {t('lead_mark_lost')}</button>
          </div>
        )}
        <button type="button" onClick={onDelete} className="inline-flex min-h-11 items-center gap-2 px-4 text-sm font-semibold text-red-700"><Trash2 className="h-4 w-4" aria-hidden="true" /> {t('lead_delete')}</button>
      </div>
    </div>
  )
}

// Staff usually have only the number from the chat. A returning customer's name and car come from their last job.
function AddSheet({ jobs, onSave, onClose }) {
  const { t } = useLang()
  const [form, setForm] = useState({ name: '', phone: '', car: '', message: '', source: 'whatsapp' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (key) => (e) => { setError(''); setForm(f => ({ ...f, [key]: e.target.value })) }
  const known = pastJobs(form, jobs)[0]
  const save = async () => {
    const phone = form.phone.trim()
    if (phone.replace(/\D/g, '').length < 8) { setError(t('enq_phone_bad')); return }
    setBusy(true)
    // They are already talking to this person, so the reminder to follow up starts now.
    try {
      await onSave({ name: (form.name.trim() || known?.owner || phone).slice(0, 80), phone, car: (form.car.trim() || known?.car || '').slice(0, 80) || null,
        message: form.message.trim() || null, source: form.source, status: 'contacted', contacted_at: new Date().toISOString() })
    }
    catch (e) { setError(e.message); setBusy(false) }
  }
  return (
    <Sheet title={t('lead_add')} onClose={onClose} footer={<>
      <button type="button" onClick={onClose} disabled={busy} className="ui-secondary flex-1">{t('cancel')}</button>
      <button type="button" onClick={save} disabled={busy} className="ui-primary flex-1">{t('save')}</button>
    </>}>
      {[['phone', 'enq_phone', 25], ['name', 'enq_name', 80], ['car', 'enq_car', 80]].map(([key, label, max]) => (
        <div key={key}>
          <label htmlFor={`lead-${key}`} className="mb-1.5 block text-sm font-semibold text-ink">{t(label)}{key !== 'phone' && <span className="font-normal text-mute"> ({t('enq_optional')})</span>}</label>
          <input id={`lead-${key}`} type={key === 'phone' ? 'tel' : 'text'} value={form[key]} maxLength={max} onChange={set(key)} autoComplete="off" className={field}
            autoFocus={key === 'phone'} placeholder={key === 'phone' ? t('enq_phone_ph') : (known && (key === 'name' ? known.owner : known.car)) || ''} />
          {key === 'phone' && known && <p className="mt-1.5 px-1 text-sm font-medium text-badge-success" role="status">{t('lead_known', { name: known.owner })}</p>}
        </div>
      ))}
      <div>
        <label htmlFor="lead-message" className="mb-1.5 block text-sm font-semibold text-ink">{t('enq_message')}<span className="font-normal text-mute"> ({t('enq_optional')})</span></label>
        <textarea id="lead-message" rows={3} maxLength={1000} value={form.message} onChange={set('message')} className={field} />
      </div>
      <div>
        <label htmlFor="lead-source" className="mb-1.5 block text-sm font-semibold text-ink">{t('lead_source')}</label>
        <select id="lead-source" value={form.source} onChange={set('source')} className={field}>
          {LEAD_SOURCES.filter(s => s !== 'page').map(s => <option key={s} value={s}>{t(`lead_src_${s}`)}</option>)}
        </select>
      </div>
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
    </Sheet>
  )
}

function LinksSheet({ slug, onClose }) {
  const { t } = useLang()
  const [copied, setCopied] = useState('')
  const copy = async (source) => {
    try { await navigator.clipboard.writeText(enquiryUrl(window.location.origin, slug, source)) } catch { return }
    setCopied(source); setTimeout(() => setCopied(''), 2000)
  }
  return (
    <Sheet title={t('lead_links')} onClose={onClose}>
      <p className="px-1 text-sm leading-relaxed text-charcoal">{t('lead_links_sub')}</p>
      <ul className="card divide-y divide-hairline">
        {['instagram', 'tiktok', 'facebook', 'google', 'whatsapp'].map(source => (
          <li key={source} className="flex items-center gap-3 py-2 pl-4 pr-2">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-ink">{t(`lead_src_${source}`)}</span>
              <span className="block text-xs text-mute">{t(`lead_put_${source}`)}</span>
            </span>
            <button type="button" onClick={() => copy(source)} aria-label={`${t('copy')} ${t(`lead_src_${source}`)}`} className="inline-flex min-h-11 flex-shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-primary">
              {copied === source ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />} {copied === source ? t('copied') : t('copy')}
            </button>
          </li>
        ))}
      </ul>
      <a href={enquiryUrl('', slug)} target="_blank" rel="noreferrer" className="ui-secondary w-full bg-surface-card">{t('lead_links_see')}</a>
    </Sheet>
  )
}

export function LeadsPage() {
  const { workshop } = useApp()
  const { t, lang } = useLang()
  const { toast, confirm } = useNotify()
  const { leads, loading, error, fetchLeads, addLead, updateLead, deleteLead } = useLeads(workshop?.id)
  const { quotes } = useQuotations(workshop?.id)
  const { jobs } = useJobs(workshop?.id)
  const [params, setParams] = useSearchParams()
  const [group, setGroup]   = useState('all')
  const [search, setSearch] = useState('')
  const [sheet, setSheet]   = useState(null)   // 'add' | 'links'
  const locale = lang === 'ms' ? 'ms-MY' : 'en-MY'

  const rows = leads.map(lead => { const quote = quotes.find(q => q.id === lead.quotation_id); return { lead, quote, state: leadState(lead, quote) } })
  const inGroup = (key) => rows.filter(r => key === 'all' || LEAD_GROUPS[key].includes(r.state))
  const q = search.trim().toLowerCase(), digits = q.replace(/\D/g, '')
  const filtered = inGroup(group).filter(({ lead }) => !q || [lead.name, lead.car, lead.message].some(v => (v || '').toLowerCase().includes(q))
    || (digits.length >= 3 && lead.phone.replace(/\D/g, '').includes(digits)))
  // Phones show the list or one person. Wider screens show both, starting with the first.
  const chosen = rows.find(r => r.lead.id === params.get('id'))
  const shown = chosen || filtered[0]
  const due = rows.filter(r => leadIsDue(r.lead, r.state)).length

  const run = async (action, message) => { try { await action(); if (message) toast.success(message) } catch (e) { toast.error(e.message) } }
  const open = (id) => { setParams({ id }, { replace: !!chosen }); window.scrollTo(0, 0) }
  const back = () => setParams({}, { replace: true })
  const remove = async (lead) => {
    if (!(await confirm({ title: t('lead_delete_title', { name: lead.name }), message: t('lead_delete_msg'), confirmLabel: t('delete'), tone: 'danger', icon: Trash2 }))) return
    run(async () => { await deleteLead(lead.id); back() }, t('lead_deleted'))
  }

  return (
    <div className="app-page">
      <div className={chosen ? 'hidden lg:block' : ''}>
        <PageHeader title={t('nav_leads')} description={loading || !leads.length ? t('lead_sub') : due ? t('lead_due_n', { n: due }) : t('lead_none_waiting')}
          actions={<>
            {workshop?.slug && <button type="button" onClick={() => setSheet('links')} className="ui-secondary"><Link2 className="h-4 w-4" aria-hidden="true" /> {t('lead_links')}</button>}
            <button data-tour="lead-add" type="button" onClick={() => setSheet('add')} className="ui-primary"><Plus className="h-4 w-4" aria-hidden="true" /> {t('lead_add_short')}</button>
          </>} />
      </div>

      {error ? (
        <div className="rounded-2xl bg-red-50 p-6 text-center">
          <p className="font-medium text-red-700">{t('error_prefix')} {error}</p>
          <button type="button" onClick={fetchLeads} className="mt-3 min-h-11 text-sm font-semibold text-red-700 underline">{t('retry')}</button>
        </div>
      ) : loading ? (
        <div aria-hidden="true" className="card max-w-sm space-y-4 p-5">{[0, 1, 2].map(i => <div key={i} className="ui-skeleton h-12 w-full" />)}</div>
      ) : leads.length === 0 ? (
        <section className="card p-6 sm:p-8">
          <AppIcon icon={MessagesSquare} tone="pink" size="lg" />
          <h2 className="mt-4 font-display text-2xl font-bold text-ink">{t('lead_empty')}</h2>
          <p className="mt-1.5 max-w-lg text-sm leading-relaxed text-charcoal">{t('lead_empty_sub')}</p>
          <button type="button" onClick={() => setSheet('add')} className="ui-primary mt-5"><Plus className="h-4 w-4" aria-hidden="true" /> {t('lead_add')}</button>
        </section>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
          <section data-tour="lead-list" aria-label={t('nav_leads')} className={`card overflow-hidden ${chosen ? 'hidden lg:block' : ''}`}>
            <div className="space-y-3 p-4">
              <div className="relative">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" aria-hidden="true" />
                <input type="search" aria-label={t('lead_search')} placeholder={t('lead_search')} value={search} onChange={e => setSearch(e.target.value)} className="search" />
              </div>
              <div className="chip-row w-full" role="group" aria-label={t('lead_status')}>
                {['all', 'waiting', 'follow', 'done'].map(key => (
                  <button key={key} type="button" aria-pressed={group === key} onClick={() => setGroup(key)} className={`chip flex-1 justify-center !gap-1 !px-1.5 !text-[13px] ${group === key ? 'chip-on' : ''}`}>
                    {t(`lead_group_${key}`)} <span className="chip-count">{inGroup(key).length}</span>
                  </button>
                ))}
              </div>
            </div>
            <ul className="space-y-0.5 px-2 pb-2 lg:max-h-[calc(100dvh-20rem)] lg:min-h-64 lg:overflow-y-auto">
              {filtered.map(({ lead, state }) => (
                <li key={lead.id}>
                  <button type="button" onClick={() => open(lead.id)} aria-current={shown?.lead.id === lead.id ? 'true' : undefined}
                    className={`flex w-full gap-3 rounded-xl p-2.5 text-left transition-colors hover:bg-canvas ${shown?.lead.id === lead.id ? 'lg:bg-primary/10 lg:hover:bg-primary/10' : ''}`}>
                    <Avatar lead={lead} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate font-semibold text-ink">{lead.name}</span>
                        <span className="flex-shrink-0 text-xs text-mute">{new Date(lead.created_at).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}</span>
                      </span>
                      <span className="mb-1.5 mt-0.5 block truncate text-sm text-charcoal">{[lead.car, lead.message].filter(Boolean).join(' · ') || lead.phone}</span>
                      <StatePill lead={lead} state={state} />
                    </span>
                  </button>
                </li>
              ))}
              {filtered.length === 0 && <li className="px-4 py-10 text-center text-sm text-mute">{t('lead_no_results')}</li>}
            </ul>
          </section>

          {shown && (
            <div className={chosen ? '' : 'hidden lg:block'}>
              <Detail key={shown.lead.id} {...shown} jobs={jobs} workshop={workshop} locale={locale} onBack={back}
                onUpdate={(fields) => run(() => updateLead(shown.lead.id, fields))} onDelete={() => remove(shown.lead)} />
            </div>
          )}
        </div>
      )}

      {sheet === 'add' && <AddSheet jobs={jobs} onClose={() => setSheet(null)} onSave={async (fields) => { const lead = await addLead(fields); setSheet(null); open(lead.id); toast.success(t('lead_added')) }} />}
      {sheet === 'links' && <LinksSheet slug={workshop.slug} onClose={() => setSheet(null)} />}
    </div>
  )
}
