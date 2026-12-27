import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { AlertCircle, Check, CheckCheck, ChevronLeft, ChevronRight, Clock, FileText, Image, Loader, MapPin, Mic, Plus, Search, Send, User, Video } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { FREE_REPLIES, listChats, prettyPhone, quoteStart, replyBlock } from '../lib/whatsapp'
import { isLimitedTrial, planStatus, TRIAL_LIMITS } from '../lib/plan'
import { formatRM, whatsappText } from '../lib/quotations'
import { jobBalance } from '../lib/money'
import { useChats } from '../hooks/useChats'
import { useJobs } from '../hooks/useJobs'
import { usePlanGate } from '../hooks/usePlanGate'
import { useQuotations } from '../hooks/useQuotations'
import { useStages } from '../hooks/useStages'
import { useApp } from '../context/AppContext'
import { useLang } from '../context/LanguageContext'
import { useNotify } from '../context/NotifyContext'
import { PageHeader } from './PageHeader'
import { JobCard } from './JobCard'
import { JobForm } from './JobForm'
import { Lightbox } from './Lightbox'
import { QuotationForm } from './QuotationForm'
import { ConnectWhatsApp } from './WhatsAppCard'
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

// "38 min", "3 jam", "2 hari"
const waited = (since, t) => {
  const min = Math.max(1, Math.round((Date.now() - Date.parse(since)) / 60_000))
  return min < 60 ? t('ch_min', { n: min }) : min < 1440 ? t('ch_hour', { n: Math.floor(min / 60) }) : t('ch_day', { n: Math.floor(min / 1440) })
}

const AVATARS = ['bg-teal-700', 'bg-indigo-700', 'bg-rose-700', 'bg-emerald-700', 'bg-sky-700', 'bg-purple-700', 'bg-amber-700']
function Avatar({ chat, className = 'h-11 w-11 text-sm' }) {
  const letters = chat.title.split(/\s+/).map(w => w[0]).filter(c => /\p{L}/u.test(c || '')).slice(0, 2).join('').toUpperCase()
  return <span aria-hidden="true" className={`flex flex-shrink-0 items-center justify-center rounded-full font-semibold text-white ${AVATARS[chat.phone.slice(-4) % AVATARS.length]} ${className}`}>{letters || <User className="h-5 w-5" />}</span>
}

function Preview({ chat }) {
  const { t } = useLang()
  const Icon = KIND_ICON[chat.last_kind]
  const text = chat.last_text || (chat.last_kind ? t(`ch_kind_${chat.last_kind}`) : prettyPhone(chat.phone))
  return <span className="flex min-w-0 items-center gap-1.5">{chat.last_kind && !chat.waiting && <Check className="h-3.5 w-3.5 flex-shrink-0 text-mute" role="img" aria-label={t('ch_replied')} />}{Icon && <Icon className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />}<span className="truncate">{text}</span></span>
}

function ChatRow({ chat, open, onOpen }) {
  const { t } = useLang()
  const { short } = useTimes()
  return (
    <li>
      <button type="button" onClick={onOpen} aria-current={open || undefined}
        className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors ${open ? 'bg-primary/10' : 'hover:bg-canvas'}`}>
        <Avatar chat={chat} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate font-semibold text-ink">{chat.title}</span>
            <span className={`flex-shrink-0 text-xs ${chat.unread ? 'font-semibold text-primary' : 'text-mute'}`}>{short(chat.last_at)}</span>
          </span>
          <span className="mt-0.5 flex items-center justify-between gap-2 text-sm text-charcoal">
            <Preview chat={chat} />
            {chat.unread > 0 && <span aria-label={t('ch_unread', { n: chat.unread })} className="flex h-5 min-w-5 flex-shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-white">{chat.unread}</span>}
          </span>
          <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {chat.cars.slice(0, 1).map(job => <span key={job.id} className="plate text-xs">{job.plate}</span>)}
            {chat.cars.length > 1 && <span className="text-xs text-mute">+{chat.cars.length - 1}</span>}
            {!chat.cars.length && <span className="pill pill-blue">{t('ch_new')}</span>}
            {chat.waiting && <span className="pill pill-amber whitespace-nowrap">{t('ch_waiting_for', { time: waited(chat.last_in_at, t) })}</span>}
          </span>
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

// WhatsApp shows a line between two stars in bold; our own quotations use it for the total.
// ponytail: whole lines only, the rest of WhatsApp's marks stay as typed.
const withBold = (text) => text.split(/^\*(\S[^*\n]*)\*$/m).map((part, i) => i % 2 ? <strong key={i}>{part}</strong> : part)

function Bubble({ message: m, phone, onZoom }) {
  const { t } = useLang()
  const { clock } = useTimes()
  const hasFile = ['image', 'sticker', 'audio', 'video', 'document'].includes(m.kind)
  const failed = m.status === 'failed'
  return (
    <li className={`flex ${m.from_me ? 'justify-end' : ''}`}>
      <div className={`max-w-[85%] space-y-1.5 rounded-2xl px-3.5 py-2 text-[15px] leading-snug text-ink ${m.from_me ? 'rounded-br-md bg-[#D9FDD3]' : 'rounded-bl-md bg-surface-card'}`}>
        {hasFile && <Media message={m} phone={phone} onZoom={onZoom} />}
        {m.body && m.kind === 'location' && <p className="flex items-start gap-1.5"><MapPin className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />{m.body}</p>}
        {m.body && m.kind !== 'location' && <p className="whitespace-pre-wrap break-words">{withBold(m.body)}</p>}
        {!m.body && !hasFile && <a href={waLink(phone)} target="_blank" rel="noreferrer" className="block underline underline-offset-2">{t(m.kind === 'location' ? 'ch_kind_location' : 'ch_kind_other')} · {t('ch_open_wa')}</a>}
        <p className="flex items-center justify-end gap-1 text-[11px] text-charcoal">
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
  const { workshop } = useApp()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState(null)
  // Typing the same reply again after a lost answer must not send it twice.
  const attempt = useRef({ id: null, text: '' })
  const block = replyBlock(chat, used, planStatus(workshop).state === 'expired') || refused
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
    if (['closed', 'limit', 'plan', 'paused'].includes(problem)) setRefused(problem)
    else toast.error(t('ch_not_sent'))
  }
  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia('(pointer: fine)').matches) submit(e)
  }

  return (
    <form onSubmit={submit} className="flex-shrink-0 border-t border-hairline bg-surface-card px-3 pt-2.5 lg:rounded-b-2xl lg:px-4" style={{ paddingBottom: 'calc(.625rem + env(safe-area-inset-bottom))' }}>
      {block && <p className="mb-2 rounded-xl bg-amber-50 px-3 py-2 text-sm leading-snug text-amber-800" role="status">{t(`ch_block_${block}`)}
        {block === 'plan' && <Link to="/settings#langganan" className="-mb-2 flex min-h-11 w-fit items-center font-semibold underline underline-offset-2">{t('plan_banner_cta')}</Link>}</p>}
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

function Conversation({ chat, messages, used, send, onBack, cars, onOpenCar, onQuote }) {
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
        <Avatar chat={chat} className="mr-2 h-10 w-10 text-sm" />
        <div className="min-w-0 flex-1 py-2.5">
          <h2 className="truncate font-semibold text-ink">{chat.title}</h2>
          <p className="text-xs text-mute">{prettyPhone(chat.phone)}</p>
        </div>
        <button type="button" onClick={onQuote} data-tour="chat-quote" className="flex min-h-11 flex-shrink-0 items-center gap-1.5 rounded-full bg-primary/10 px-3.5 text-sm font-semibold text-primary hover:bg-primary/20">
          <FileText className="hidden h-4 w-4 sm:block" aria-hidden="true" /><span className="sm:hidden">{t('ch_quote_short')}</span><span className="hidden sm:inline">{t('ch_quote')}</span>
        </button>
        <a href={waLink(chat.phone)} target="_blank" rel="noreferrer" aria-label={t('ch_open_wa')} title={t('ch_open_wa')} className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-charcoal hover:bg-canvas"><WhatsAppIcon className="h-5 w-5" /></a>
      </header>

      {/* The car, for screens without room for the panel beside the chat. */}
      <button type="button" onClick={onOpenCar} data-tour="chat-car" className="flex min-h-12 flex-shrink-0 items-center gap-2.5 border-b border-hairline bg-surface-card px-4 py-2 text-left text-sm lg:px-5 min-[1400px]:hidden">
        {car ? <>
          <span className="plate flex-shrink-0">{car.plate}</span>
          <span className="min-w-0 flex-1 truncate text-charcoal">{car.archived ? t('ch_done') : labelOf(car.stage)}{cars.length > 1 && ` · +${cars.length - 1}`}</span>
          {owed > 0 && <span className="flex-shrink-0 font-semibold text-red-700">{t('ch_owes', { total: formatRM(owed) })}</span>}
          <ChevronRight className="h-4 w-4 flex-shrink-0 text-ash" aria-hidden="true" />
        </> : <>
          <span className="pill pill-blue">{t('ch_new')}</span><span className="min-w-0 flex-1 truncate text-charcoal">{t('ch_no_car')}</span>
          <ChevronRight className="h-4 w-4 flex-shrink-0 text-ash" aria-hidden="true" />
        </>}
      </button>

      <ul ref={list} className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain bg-[#EFEAE2] px-3 py-4 sm:px-5" aria-live="polite">
        {messages === null && <li role="status" className="py-8 text-center text-sm text-charcoal">{t('loading')}</li>}
        {messages?.length === 0 && <li className="mx-auto max-w-xs py-8 text-center text-sm leading-relaxed text-charcoal">{t('ch_no_messages')}</li>}
        {messages?.flatMap((m, i) => [
          (i === 0 || !sameDay(m.sent_at, messages[i - 1].sent_at)) && <li key={`d${m.id}`} className="py-1 text-center"><span className="inline-block rounded-lg bg-surface-card px-3 py-1 text-xs font-semibold text-charcoal">{day(m.sent_at)}</span></li>,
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
  const { t, lang } = useLang()
  const { toast, confirm } = useNotify()
  const navigate = useNavigate()
  const planGate = usePlanGate()
  const [params, setParams] = useSearchParams()
  const phone = params.get('c')
  const { chats, messages, used, error, reload, markRead, hide, send } = useChats(whatsapp ? workshop?.id : null, phone)
  const { jobs, addJob, updateJob, refreshJob, deleteJob, addAttachment, deleteAttachment } = useJobs(workshop?.id)
  const { quotes, addQuote, updateQuote } = useQuotations(whatsapp ? workshop?.id : null)
  const [search, setSearch] = useState('')
  const [onlyWaiting, setOnlyWaiting] = useState(false)
  const [adding, setAdding] = useState(null) // the chat a new car is being added from
  const [quoting, setQuoting] = useState(null) // the chat a quotation is being made in
  const tried = useRef({}) // that quotation once saved, so trying again never saves or sends it twice
  const [showCars, setShowCars] = useState(false)
  const all = useMemo(() => listChats(chats || [], jobs), [chats, jobs])
  const chat = all.find(c => c.phone === phone)
  const waiting = all.filter(c => c.waiting)

  const find = search.trim().toLowerCase().replace(/\s+/g, ' ')
  const from = onlyWaiting ? waiting : all
  const shown = !find ? from : from.filter(c =>
    c.title.toLowerCase().includes(find) || c.phone.includes(find.replace(/\D/g, '').replace(/^0/, '') || '-')
    || c.cars.some(job => (job.plate || '').toLowerCase().replace(/\s/g, '').includes(find.replace(/\s/g, ''))))

  // Reading it here counts as read.
  const unread = chat?.unread
  useEffect(() => {
    if (unread) markRead(phone).catch(() => { /* still shown as unread; tried again on the next message */ })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `markRead` is new on every render
  }, [phone, unread])

  const open = (number) => setParams({ c: number }, { replace: !!phone })
  const close = () => { setShowCars(false); setParams({}, { replace: true }) }
  const newCar = (from) => {
    if (planStatus(workshop).state === 'expired') { planGate('plan_expired_block', 'plan_expired_title'); return }
    if (isLimitedTrial(workshop) && jobs.filter(j => !j.archived).length >= TRIAL_LIMITS.jobs) { planGate('plan_limit_jobs'); return }
    setShowCars(false); setAdding(from)
  }
  const saveCar = async (data) => { const job = await addJob(data); open(adding.phone); return job }
  const cannotReply = quoting && replyBlock(quoting, used, planStatus(workshop).state === 'expired')
  const saveQuote = async (fields) => {
    const quote = tried.current.quote ? await updateQuote(tried.current.quote.id, fields) : await addQuote(fields)
    const formatDate = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(lang === 'ms' ? 'ms-MY' : 'en-MY', { day: 'numeric', month: 'short', year: 'numeric' })
    const text = whatsappText(quote, { t, workshopName: workshop.name || '', formatDate })
    tried.current = { quote, text, id: tried.current.text === text ? tried.current.id : crypto.randomUUID() }
    const problem = cannotReply || await send(tried.current.id, quoting.phone, text)
    if (problem === 'failed') throw new Error(t('ch_quote_failed'))
    setQuoting(null)
    // Not from here: the quotation page has the button for their own WhatsApp.
    if (problem) { toast.success(t('ch_quote_saved')); return navigate('/quotations', { state: { view: quote.id } }) }
    try { await updateQuote(quote.id, { status: 'sent' }); toast.success(t('ch_quote_sent')) } catch { toast.error(t('ch_quote_draft')) }
  }
  const notCustomer = async () => {
    if (!(await confirm({ title: t('ch_hide_title', { name: chat.title }), message: t('ch_hide_msg'), confirmLabel: t('ch_hide'), tone: 'danger' }))) return
    try { await hide(chat.phone); close(); toast.success(t('ch_hidden')) } catch { toast.error(t('ch_not_saved')) }
  }

  if (whatsapp === false) return <Navigate to="/dashboard" replace />
  if (!whatsapp) return (
    <div className="app-page">
      <PageHeader title={t('nav_chats')} description={t('ch_sub')} />
      {whatsapp === null && <ConnectWhatsApp />}
    </div>
  )

  const carList = chat && (chat.cars.length ? <>
    {chat.cars.slice(0, 5).map(job => (
      <JobCard key={job.id} job={job} onUpdate={updateJob} onRefresh={refreshJob} onDelete={deleteJob} onAddAttachment={addAttachment} onDeleteAttachment={deleteAttachment} />
    ))}
    <button type="button" onClick={() => newCar(chat)} className="ui-secondary w-full"><Plus className="h-4 w-4" aria-hidden="true" /> {t('ch_another_car')}</button>
  </> : (
    <div className="card space-y-4 p-5">
      <div>
        <h3 className="font-semibold text-ink">{t('ch_no_car')}</h3>
        <p className="mt-1 text-sm leading-relaxed text-charcoal">{t('ch_new_info')}</p>
      </div>
      <button type="button" onClick={() => newCar(chat)} className="ui-primary w-full"><Plus className="h-4 w-4" aria-hidden="true" /> {t('ch_new_car')}</button>
      <button type="button" onClick={notCustomer} className="ui-secondary w-full">{t('ch_not_customer')}</button>
    </div>
  ))

  return (
    <div className="app-page">
      <PageHeader title={t('nav_chats')} description={t('ch_sub')} />
      {error && <div className="notice notice-warn justify-between" role="alert"><span>{t('ch_error')}</span><button type="button" onClick={reload} className="min-h-11 font-semibold underline">{t('retry')}</button></div>}

      <div className={`grid grid-cols-[minmax(0,1fr)] gap-4 lg:h-[calc(100dvh-12rem)] lg:min-h-[30rem] lg:grid-cols-[21rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] ${chat ? 'min-[1400px]:grid-cols-[21rem_minmax(0,1fr)_19rem]' : ''}`}>
        <section aria-label={t('nav_chats')} className="card flex flex-col overflow-hidden lg:min-h-0" data-tour="chat-list">
          <div className="flex-shrink-0 space-y-3 border-b border-hairline p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ash" aria-hidden="true" />
              <input type="search" value={search} onChange={e => setSearch(e.target.value)} aria-label={t('ch_search')} placeholder={t('ch_search')} className="search pr-3" />
            </div>
            <div className="flex rounded-xl bg-surface-bone p-1" role="group" aria-label={t('ch_filter')} data-tour="chat-filter">
              {[[false, t('ch_all')], [true, `${t('ch_waiting')} (${waiting.length})`]].map(([value, label]) => (
                <button key={label} type="button" onClick={() => setOnlyWaiting(value)} aria-pressed={onlyWaiting === value}
                  className={`min-h-11 flex-1 whitespace-nowrap rounded-lg px-2 text-sm font-semibold ${onlyWaiting === value ? 'bg-surface-card text-ink shadow-card' : 'text-charcoal'}`}>{label}</button>
              ))}
            </div>
          </div>
          {chats === null
            ? <div className="space-y-4 p-4" role="status" aria-label={t('loading')}>{[0, 1, 2].map(i => <div key={i} className="ui-skeleton h-12" />)}</div>
            : shown.length
              ? <ul className="divide-y divide-hairline lg:min-h-0 lg:flex-1 lg:overflow-y-auto">{shown.map(c => <ChatRow key={c.phone} chat={c} open={c.phone === phone} onOpen={() => open(c.phone)} />)}</ul>
              : <p className="px-5 py-10 text-center text-sm leading-relaxed text-charcoal">{t(find ? 'ch_none_found' : onlyWaiting ? 'ch_none_waiting' : 'ch_empty')}</p>}
        </section>

        {chat
          ? <Conversation chat={chat} cars={chat.cars} messages={messages} used={used} send={send} onBack={close} onOpenCar={() => setShowCars(true)}
              onQuote={() => { tried.current = {}; setQuoting(chat) }} />
          : <div className="card hidden flex-col items-center justify-center p-8 text-center lg:flex">
              <AppIcon icon={WhatsAppIcon} tone="green" size="lg" />
              <p className="mt-4 text-sm text-charcoal">{t('ch_pick')}</p>
            </div>}
        {chat && <aside aria-label={t('ch_cars')} data-tour="chat-car" className="job-narrow hidden min-h-0 space-y-4 overflow-y-auto min-[1400px]:block">{carList}</aside>}
      </div>

      {chat && showCars && <Sheet title={t('ch_cars')} onClose={() => setShowCars(false)}>{carList}</Sheet>}
      {quoting && <QuotationForm start={quoteStart(quoting)} sendLabel={cannotReply ? null : t('ch_quote_send')} lastNotes={quotes.find(q => q.notes)?.notes} jobs={jobs}
        onSave={saveQuote} onClose={() => setQuoting(null)} />}
      {adding && <JobForm jobs={jobs} onSave={saveCar} onClose={() => setAdding(null)}
        start={{ type: 'booking', phone: prettyPhone(adding.phone), owner: adding.cars[0]?.owner || adding.name || '' }} />}
    </div>
  )
}
