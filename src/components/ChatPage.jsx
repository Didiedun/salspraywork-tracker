import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertCircle, Check, CheckCheck, ChevronLeft, ChevronRight, Clock, EyeOff, FileText, Image, Loader, MapPin, Mic, Plus, Search, Send, Video } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { FREE_REPLIES, prettyPhone, replyBlock, sortChats } from '../lib/whatsapp'
import { isLimitedTrial, planStatus, TRIAL_LIMITS } from '../lib/plan'
import { formatRM } from '../lib/quotations'
import { jobBalance } from '../lib/money'
import { useChats } from '../hooks/useChats'
import { useJobs } from '../hooks/useJobs'
import { usePlanGate } from '../hooks/usePlanGate'
import { useStages } from '../hooks/useStages'
import { useApp } from '../context/AppContext'
import { useLang } from '../context/LanguageContext'
import { useNotify } from '../context/NotifyContext'
import { PageHeader } from './PageHeader'
import { JobCard } from './JobCard'
import { JobForm } from './JobForm'
import { Lightbox } from './Lightbox'
import { AppIcon, Sheet } from './ui'
import { WhatsAppIcon } from './icons'

const KIND_ICON = { image: Image, sticker: Image, audio: Mic, video: Video, document: FileText, location: MapPin }
const waLink = (phone, text = '') => `https://wa.me/${phone}${text && `?text=${encodeURIComponent(text)}`}`
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString()

function useTimes() {
  const { t, lang } = useLang()
  const locale = lang === 'ms' ? 'ms-MY' : 'en-MY'
  const clock = (d) => new Date(d).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })
  const day = (d) => sameDay(d, Date.now()) ? t('ch_today') : sameDay(d, Date.now() - 86400_000) ? t('ch_yesterday')
    : new Date(d).toLocaleDateString(locale, { day: 'numeric', month: 'short' })
  return { clock, day, short: (d) => sameDay(d, Date.now()) ? clock(d) : day(d) }
}

function Preview({ chat }) {
  const { t } = useLang()
  const Icon = KIND_ICON[chat.last_kind]
  const text = chat.last_text || (chat.last_kind ? t(`ch_kind_${chat.last_kind}`) : prettyPhone(chat.phone))
  return <span className="flex min-w-0 items-center gap-1.5">{Icon && <Icon className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />}<span className="truncate">{text}</span></span>
}

function ChatRow({ chat, open, onOpen }) {
  const { t } = useLang()
  const { short } = useTimes()
  return (
    <li>
      <button type="button" onClick={onOpen} aria-current={open || undefined}
        className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors ${open ? 'bg-primary/10' : 'hover:bg-canvas'}`}>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate font-semibold text-ink">{chat.title}</span>
            <span className={`flex-shrink-0 text-xs ${chat.unread ? 'font-semibold text-primary' : 'text-mute'}`}>{short(chat.last_at)}</span>
          </span>
          <span className="mt-0.5 flex items-center justify-between gap-2 text-sm text-charcoal">
            <Preview chat={chat} />
            {chat.unread > 0 && <span aria-label={t('ch_unread', { n: chat.unread })} className="flex h-5 min-w-5 flex-shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-white">{chat.unread}</span>}
          </span>
          {chat.cars.length > 0 && (
            <span className="mt-1.5 flex flex-wrap gap-1.5">{chat.cars.slice(0, 3).map(job => <span key={job.id} className="plate text-xs">{job.plate}</span>)}</span>
          )}
        </span>
      </button>
    </li>
  )
}

// Opened files, for this visit only. They come from WhatsApp's side and are never stored by us.
const opened = new Map()
const SHOWN = /^(image\/(jpeg|png|webp)|audio\/[\w.+-]+)$/

function Media({ message, phone, onZoom }) {
  const { t } = useLang()
  const box = useRef(null)
  const [url, setUrl] = useState(opened.get(message.id))
  const [state, setState] = useState('idle') // idle | loading | gone
  const isPicture = ['image', 'sticker'].includes(message.kind)
  const canShow = SHOWN.test(message.media_type || '')
  const Icon = KIND_ICON[message.kind]

  const load = async () => {
    setState('loading')
    const { data, error } = await supabase.functions.invoke('whatsapp', { body: { action: 'media', id: message.id } })
    if (error || !(data instanceof Blob)) return setState('gone')
    const link = URL.createObjectURL(new Blob([data], { type: message.media_type }))
    opened.set(message.id, link); setUrl(link); setState('idle')
  }
  // Pictures open by themselves, but only once they are scrolled to.
  useEffect(() => {
    if (!isPicture || !canShow || url || !box.current) return
    const watch = new IntersectionObserver(([seen]) => { if (seen.isIntersecting) { watch.disconnect(); load() } })
    watch.observe(box.current)
    return () => watch.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per message
  }, [message.id])

  if (url && isPicture) return (
    <button type="button" onClick={() => onZoom(url)} aria-label={t('ch_zoom')} className="block overflow-hidden rounded-xl">
      <img src={url} alt={message.body || t('ch_kind_image')} className="max-h-72 w-full max-w-[16rem] object-cover" />
    </button>
  )
  if (url) return <audio controls src={url} className="h-11 w-64 max-w-full" />
  if (!canShow || state === 'gone') return (
    <a href={waLink(phone)} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-2 font-semibold underline underline-offset-2">
      <Icon className="h-4 w-4 flex-shrink-0" aria-hidden="true" /> {t(`ch_kind_${message.kind}`)} · {t('ch_open_wa')}
    </a>
  )
  if (isPicture) return <div ref={box} role="status" aria-label={t('loading')} className="ui-skeleton h-44 w-56 max-w-full rounded-xl" />
  return (
    <button type="button" onClick={load} disabled={state === 'loading'} className="flex min-h-11 items-center gap-2 font-semibold underline underline-offset-2">
      {state === 'loading' ? <Loader className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Icon className="h-4 w-4" aria-hidden="true" />} {t('ch_listen')}
    </button>
  )
}

function Tick({ status }) {
  const { t } = useLang()
  const Icon = { sending: Clock, delivered: CheckCheck, read: CheckCheck, failed: AlertCircle }[status] || Check
  return <Icon role="img" aria-label={t(`ch_tick_${status === 'accepted' ? 'sent' : status}`)} className={`h-3.5 w-3.5 ${status === 'read' ? 'text-primary' : status === 'failed' ? 'text-red-700' : ''}`} />
}

function Bubble({ message: m, phone, onZoom }) {
  const { t } = useLang()
  const { clock } = useTimes()
  const hasFile = ['image', 'sticker', 'audio', 'video', 'document'].includes(m.kind)
  const failed = m.status === 'failed'
  return (
    <li className={`flex ${m.from_me ? 'justify-end' : ''}`}>
      <div className={`max-w-[85%] space-y-1.5 rounded-2xl px-3.5 py-2 text-[15px] leading-snug text-ink ${m.from_me ? 'rounded-br-md bg-[#D6EAFF]' : 'rounded-bl-md bg-surface-card shadow-card'}`}>
        {hasFile && <Media message={m} phone={phone} onZoom={onZoom} />}
        {m.body && m.kind === 'location' && <p className="flex items-start gap-1.5"><MapPin className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />{m.body}</p>}
        {m.body && m.kind !== 'location' && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
        {!m.body && !hasFile && <a href={waLink(phone)} target="_blank" rel="noreferrer" className="block underline underline-offset-2">{t(m.kind === 'location' ? 'ch_kind_location' : 'ch_kind_other')} · {t('ch_open_wa')}</a>}
        <p className="flex items-center justify-end gap-1 text-[11px] text-mute">
          {m.from_me && m.via === 'phone' && <span>{t('ch_from_phone')} ·</span>} {clock(m.sent_at)} {m.from_me && <Tick status={m.status} />}
        </p>
        {failed && <a href={waLink(phone, m.body)} target="_blank" rel="noreferrer" className="block text-sm font-semibold text-red-700 underline underline-offset-2">{t('ch_failed')}</a>}
      </div>
    </li>
  )
}

function Composer({ chat, used, send }) {
  const { t } = useLang()
  const { toast } = useNotify()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState(null)
  // Typing the same reply again after a lost answer must not send it twice.
  const attempt = useRef({ id: null, text: '' })
  const block = replyBlock(chat, used) || refused
  const message = text.trim()
  const left = Math.max(0, FREE_REPLIES - used)

  const submit = async (e) => {
    e?.preventDefault()
    if (!message || busy || block) return
    if (attempt.current.text !== message) attempt.current = { id: crypto.randomUUID(), text: message }
    setBusy(true)
    const problem = await send(attempt.current.id, chat.phone, message)
    setBusy(false)
    // Refused by WhatsApp: the message itself now says so, with a way to send it.
    if (!problem || problem === 'refused') { attempt.current = { id: null, text: '' }; return setText('') }
    if (problem !== 'failed') attempt.current = { id: null, text: '' }
    if (['closed', 'limit'].includes(problem)) setRefused(problem)
    else toast.error(t('ch_not_sent'))
  }
  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia('(pointer: fine)').matches) submit(e)
  }

  return (
    <form onSubmit={submit} className="flex-shrink-0 border-t border-hairline bg-surface-card px-3 pt-2.5 lg:rounded-b-2xl lg:px-4" style={{ paddingBottom: 'calc(.625rem + env(safe-area-inset-bottom))' }}>
      {block && <p className="mb-2 rounded-xl bg-amber-50 px-3 py-2 text-sm leading-snug text-amber-800" role="status">{t(`ch_block_${block}`)}</p>}
      <div className="flex items-end gap-2">
        <textarea value={text} onChange={e => setText(e.target.value)} onKeyDown={onKeyDown} maxLength={4096} rows={Math.min(5, text.split('\n').length)}
          aria-label={t('ch_write')} placeholder={t('ch_write')}
          className="max-h-40 min-h-11 flex-1 resize-none rounded-2xl border-0 bg-surface-bone px-4 py-2.5 text-[15px] leading-snug text-ink placeholder-mute focus:outline-none focus:ring-2 focus:ring-primary/40" />
        {block
          ? <a href={waLink(chat.phone, message)} target="_blank" rel="noreferrer" onClick={() => setText('')} className="ui-primary flex-shrink-0 px-4"><WhatsAppIcon /> {t('ch_send_wa')}</a>
          : <button type="submit" disabled={!message || busy} aria-label={t('ch_send')} className="ui-primary h-11 w-11 flex-shrink-0 px-0">
              {busy ? <Loader className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Send className="h-5 w-5" aria-hidden="true" />}
            </button>}
      </div>
      {!block && <p className={`mt-1.5 px-1 text-xs ${left <= 100 ? 'font-semibold text-amber-700' : 'text-mute'}`}>{t('ch_left', { n: left.toLocaleString() })}</p>}
    </form>
  )
}

function Conversation({ chat, messages, used, send, onBack, cars, onNewCar, onOpenCar }) {
  const { t } = useLang()
  const { day } = useTimes()
  const { labelOf } = useStages()
  const [zoom, setZoom] = useState(null)
  const list = useRef(null)
  const newest = messages?.at(-1)?.id
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight }, [chat.phone, newest])
  const car = cars[0]
  const owed = car && !car.paid ? jobBalance(car) : 0

  return (
    <section aria-label={chat.title} className="fixed inset-0 z-40 flex flex-col bg-canvas lg:static lg:z-auto lg:min-h-0 lg:rounded-2xl lg:shadow-card">
      <header className="flex flex-shrink-0 items-center gap-1 border-b border-hairline bg-surface-card px-2 lg:rounded-t-2xl lg:px-5" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <button type="button" onClick={onBack} aria-label={t('ch_back')} className="flex h-14 w-11 flex-shrink-0 items-center justify-center text-primary lg:hidden"><ChevronLeft className="h-6 w-6" /></button>
        <div className="min-w-0 flex-1 py-2.5">
          <h2 className="truncate font-semibold text-ink">{chat.title}</h2>
          <p className="text-xs text-mute">{prettyPhone(chat.phone)}</p>
        </div>
        <a href={waLink(chat.phone)} target="_blank" rel="noreferrer" aria-label={t('ch_open_wa')} title={t('ch_open_wa')} className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-charcoal hover:bg-canvas"><WhatsAppIcon className="h-5 w-5" /></a>
      </header>

      {/* The car, for screens without room for the panel beside the chat. */}
      <button type="button" onClick={car ? onOpenCar : onNewCar} data-tour="chat-car" className="flex min-h-12 flex-shrink-0 items-center gap-2.5 border-b border-hairline bg-surface-card px-4 py-2 text-left text-sm lg:px-5 xl:hidden">
        {car ? <>
          <span className="plate flex-shrink-0">{car.plate}</span>
          <span className="min-w-0 flex-1 truncate text-charcoal">{car.archived ? t('ch_done') : labelOf(car.stage)}{cars.length > 1 && ` · +${cars.length - 1}`}</span>
          {owed > 0 && <span className="flex-shrink-0 font-semibold text-red-700">{t('ch_owes', { total: formatRM(owed) })}</span>}
          <ChevronRight className="h-4 w-4 flex-shrink-0 text-ash" aria-hidden="true" />
        </> : <><Plus className="h-4 w-4 text-primary" aria-hidden="true" /><span className="font-semibold text-primary">{t('ch_new_car')}</span></>}
      </button>

      <ul ref={list} className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-3 py-4 sm:px-5" aria-live="polite">
        {messages === null && <li role="status" className="py-8 text-center text-sm text-mute">{t('loading')}</li>}
        {messages?.length === 0 && <li className="mx-auto max-w-xs py-8 text-center text-sm leading-relaxed text-charcoal">{t('ch_no_messages')}</li>}
        {messages?.flatMap((m, i) => [
          (i === 0 || !sameDay(m.sent_at, messages[i - 1].sent_at)) && <li key={`d${m.id}`} className="py-1 text-center text-xs font-semibold text-mute">{day(m.sent_at)}</li>,
          <Bubble key={m.id} message={m} phone={chat.phone} onZoom={setZoom} />,
        ])}
      </ul>
      <Composer key={chat.phone} chat={chat} used={used} send={send} />
      {zoom && <Lightbox src={zoom} alt={t('ch_kind_image')} onClose={() => setZoom(null)} />}
    </section>
  )
}

export function ChatPage() {
  const { workshop, whatsapp } = useApp()
  const { t } = useLang()
  const { toast } = useNotify()
  const planGate = usePlanGate()
  const [params, setParams] = useSearchParams()
  const phone = params.get('c')
  const { chats, messages, used, error, reload, change, send } = useChats(whatsapp ? workshop?.id : null, phone)
  const { jobs, addJob, updateJob, refreshJob, deleteJob, addAttachment, deleteAttachment } = useJobs(workshop?.id)
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(null) // the chat a new car is being added from
  const [showCars, setShowCars] = useState(false)
  const { customers, strangers } = useMemo(() => sortChats(chats || [], jobs), [chats, jobs])
  const chat = customers.find(c => c.phone === phone)

  const find = search.trim().toLowerCase().replace(/\s+/g, ' ')
  const shown = !find ? customers : customers.filter(c =>
    c.title.toLowerCase().includes(find) || c.phone.includes(find.replace(/\D/g, '').replace(/^0/, '') || '-')
    || c.cars.some(job => (job.plate || '').toLowerCase().replace(/\s/g, '').includes(find.replace(/\s/g, ''))))

  // Reading it here counts as read.
  const unread = chat?.unread
  useEffect(() => {
    if (unread) change(phone, { unread: 0 }).catch(() => { /* still shown as unread; tried again on the next message */ })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `change` is new on every render
  }, [phone, unread])

  const open = (number) => setParams({ c: number }, { replace: !!phone })
  const close = () => { setShowCars(false); setParams({}, { replace: true }) }
  const newCar = (from) => {
    if (planStatus(workshop).state === 'expired') { planGate('plan_expired_block', 'plan_expired_title'); return }
    if (isLimitedTrial(workshop) && jobs.filter(j => !j.archived).length >= TRIAL_LIMITS.jobs) { planGate('plan_limit_jobs'); return }
    setAdding(from)
  }
  const saveCar = async (data) => { const job = await addJob(data); open(adding.phone); return job }
  const hide = async (stranger) => {
    try { await change(stranger.phone, { hidden: true, name: null }); toast.success(t('ch_hidden')) } catch { toast.error(t('ch_not_saved')) }
  }

  if (!whatsapp) return (
    <div className="app-page">
      <PageHeader title={t('nav_chats')} description={t('ch_sub')} />
      {whatsapp !== undefined && <div className="ui-empty">
        <p className="mx-auto max-w-sm text-sm leading-relaxed text-charcoal">{t('ch_off')}</p>
        <Link to="/settings#whatsapp" className="ui-primary mt-5">{t('ch_off_btn')}</Link>
      </div>}
    </div>
  )

  const carList = chat && <>
    {chat.cars.slice(0, 5).map(job => (
      <JobCard key={job.id} job={job} onUpdate={updateJob} onRefresh={refreshJob} onDelete={deleteJob} onAddAttachment={addAttachment} onDeleteAttachment={deleteAttachment} />
    ))}
    <button type="button" onClick={() => newCar(chat)} className="ui-secondary w-full"><Plus className="h-4 w-4" aria-hidden="true" /> {t(chat.cars.length ? 'ch_another_car' : 'ch_new_car')}</button>
  </>

  return (
    <div className="app-page">
      <PageHeader title={t('nav_chats')} description={t('ch_sub')} />
      {error && <div className="notice notice-warn justify-between" role="alert"><span>{t('ch_error')}</span><button type="button" onClick={reload} className="min-h-11 font-semibold underline">{t('retry')}</button></div>}

      <div className={`grid grid-cols-[minmax(0,1fr)] gap-4 lg:h-[calc(100dvh-12rem)] lg:min-h-[30rem] lg:grid-cols-[17rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] ${chat ? 'xl:grid-cols-[17rem_minmax(0,1fr)_20rem]' : ''}`}>
        <div className="space-y-4 lg:min-h-0 lg:overflow-y-auto">
          {strangers.length > 0 && (
            <section aria-labelledby="new-numbers" className="card overflow-hidden" data-tour="chat-new">
              <div className="px-4 pb-1 pt-4">
                <h2 id="new-numbers" className="font-semibold text-ink">{t('ch_new_title', { n: strangers.length })}</h2>
                <p className="mt-0.5 text-xs leading-relaxed text-mute">{t('ch_new_sub')}</p>
              </div>
              <ul className="divide-y divide-hairline">
                {strangers.slice(0, 20).map(s => (
                  <li key={s.phone} className="flex items-center gap-1.5 py-2 pl-4 pr-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink">{s.title}</span>
                      {s.name && <span className="block truncate text-xs text-mute">{prettyPhone(s.phone)}</span>}
                    </span>
                    <button type="button" onClick={() => newCar(s)} aria-label={`${t('ch_new_car')}: ${s.title}`} className="ui-secondary flex-shrink-0 px-3 text-primary">{t('ch_add')}</button>
                    <button type="button" onClick={() => hide(s)} aria-label={`${t('ch_not_customer')}: ${s.title}`} title={t('ch_not_customer')} className="-mr-1 flex h-11 w-10 flex-shrink-0 items-center justify-center rounded-full text-ash hover:bg-canvas"><EyeOff className="h-4 w-4" aria-hidden="true" /></button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-label={t('nav_chats')} className="card overflow-hidden" data-tour="chat-list">
            {customers.length > 5 && (
              <div className="relative p-3">
                <Search className="pointer-events-none absolute left-7 top-1/2 h-4 w-4 -translate-y-1/2 text-ash" aria-hidden="true" />
                <input type="search" value={search} onChange={e => setSearch(e.target.value)} aria-label={t('ch_search')} placeholder={t('ch_search')} className="search pr-3" />
              </div>
            )}
            {chats === null
              ? <div className="space-y-4 p-4" role="status" aria-label={t('loading')}>{[0, 1, 2].map(i => <div key={i} className="ui-skeleton h-12" />)}</div>
              : shown.length
                ? <ul className="divide-y divide-hairline">{shown.map(c => <ChatRow key={c.phone} chat={c} open={c.phone === phone} onOpen={() => open(c.phone)} />)}</ul>
                : <p className="px-5 py-10 text-center text-sm leading-relaxed text-charcoal">{t(find ? 'ch_none_found' : 'ch_empty')}</p>}
          </section>
        </div>

        {chat
          ? <Conversation chat={chat} cars={chat.cars} messages={messages} used={used} send={send} onBack={close} onNewCar={() => newCar(chat)} onOpenCar={() => setShowCars(true)} />
          : <div className="card hidden flex-col items-center justify-center p-8 text-center lg:flex">
              <AppIcon icon={WhatsAppIcon} tone="green" size="lg" />
              <p className="mt-4 text-sm text-charcoal">{t('ch_pick')}</p>
            </div>}
        {chat && <aside aria-label={t('ch_cars')} data-tour="chat-car" className="job-narrow hidden min-h-0 space-y-4 overflow-y-auto xl:block">{carList}</aside>}
      </div>

      {chat && showCars && <Sheet title={t('ch_cars')} onClose={() => setShowCars(false)}>{carList}</Sheet>}
      {adding && <JobForm jobs={jobs} onSave={saveCar} onClose={() => setAdding(null)}
        start={{ type: 'booking', phone: prettyPhone(adding.phone), owner: adding.cars[0]?.owner || adding.name || '' }} />}
    </div>
  )
}
