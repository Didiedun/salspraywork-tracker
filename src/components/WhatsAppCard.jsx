import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader, Monitor } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { FREE_REPLIES, prettyPhone } from '../lib/whatsapp'
import { useApp } from '../context/AppContext'
import { useLang } from '../context/LanguageContext'
import { useNotify } from '../context/NotifyContext'
import { AppIcon } from './ui'
import { WhatsAppIcon } from './icons'

const KNOWN = ['plan', 'full', 'taken', 'ycloud', 'popup']

function useWhatsAppCall() {
  const { t } = useLang()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [why, setWhy] = useState('') // YCloud's own answer, for us to read off a screenshot
  const call = useCallback(async (body, quiet) => {
    if (!quiet) { setBusy(true); setError(''); setWhy('') }
    const { data, error: failed } = await supabase.functions.invoke('whatsapp', { body })
    if (!quiet) setBusy(false)
    if (!failed && !data?.error) return data
    if (!quiet) { setError(data?.error || 'failed'); setWhy(data?.why || '') }
    return null
  }, [])
  const problem = error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{t(`wac_err_${KNOWN.includes(error) ? error : 'failed'}`)}{why && <span className="mt-1 block text-xs">{t('wac_err_code', { code: why })}</span>}</p>
  return { call, busy, setError, problem }
}

// Chats, before a number is connected: YCloud's own window shows the QR code, and this page
// changes by itself once the phone has scanned it.
export function ConnectWhatsApp() {
  const { reloadWhatsapp } = useApp()
  const { t } = useLang()
  const { toast } = useNotify()
  const { call, busy, setError, problem } = useWhatsAppCall()
  const [agreed, setAgreed] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [numbers, setNumbers] = useState([]) // scanned already, but not switched on

  const settle = useCallback(async (data) => {
    if (data?.connected) { await reloadWhatsapp(); toast.success(t('wac_connected')) }
    else if (data?.numbers) { setNumbers(data.numbers); if (!data.waiting) setWaiting(false) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `toast` and `t` are new on every render
  }, [reloadWhatsapp])

  useEffect(() => { call({ action: 'status' }, true).then(settle) }, [call, settle])
  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(() => { if (document.visibilityState === 'visible') call({ action: 'status' }, true).then(settle) }, 5000)
    return () => clearInterval(timer)
  }, [waiting, call, settle])

  const connect = async (e) => {
    e.preventDefault()
    // Opened by the click itself, or the browser blocks it; the address follows.
    const popup = window.open('', 'wa-connect', 'popup,width=720,height=780')
    if (!popup) return setError('popup')
    popup.document.title = popup.document.body.textContent = t('loading')
    const data = await call({ action: 'connect', agreed })
    if (!data?.url) { popup.close(); return settle(data) }
    popup.opener = null
    popup.location.replace(data.url)
    setWaiting(true)
  }

  return (
    <section className="card mx-auto max-w-xl space-y-5 p-5 sm:p-7" aria-labelledby="con-title">
      <div className="flex items-start gap-3">
        <AppIcon icon={WhatsAppIcon} tone="green" />
        <div className="min-w-0 flex-1">
          <h2 id="con-title" className="font-semibold text-ink">{t('con_title')}</h2>
          <p className="mt-1 text-sm leading-relaxed text-charcoal">{t('wac_sub')}</p>
        </div>
      </div>

      {waiting ? (
        <div className="space-y-3 rounded-2xl bg-canvas p-5 text-center" role="status">
          <Loader className="mx-auto h-6 w-6 animate-spin text-primary" aria-hidden="true" />
          <p className="font-semibold text-ink">{t('con_waiting')}</p>
          <p className="text-sm leading-relaxed text-charcoal">{t('con_waiting_sub')}</p>
          <button type="button" onClick={() => setWaiting(false)} className="ui-secondary">{t('con_cancel')}</button>
        </div>
      ) : <>
        <div className="space-y-2 rounded-2xl bg-canvas p-4 text-sm text-charcoal">
          <p className="font-semibold text-ink">{t('wac_need')}</p>
          <ul className="list-disc space-y-1 pl-5">{[1, 2, 3].map(n => <li key={n}>{t(`wac_need_${n}`)}</li>)}</ul>
        </div>
        {/* A phone cannot scan its own screen. */}
        {!numbers.length && <p className="notice notice-warn items-start sm:hidden"><Monitor className="mt-0.5 h-5 w-5 flex-shrink-0" aria-hidden="true" /> <span>{t('con_phone')}</span></p>}
        <form onSubmit={connect} className={numbers.length ? 'space-y-4' : 'hidden space-y-4 sm:block'}>
          <ol className="hidden list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-charcoal sm:block">{[1, 2, 3, 4].map(n => <li key={n}>{t(`con_step_${n}`)}</li>)}</ol>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm leading-relaxed text-charcoal">
            <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} className="mt-1 h-5 w-5 flex-shrink-0 accent-primary" />
            <span>{t('wac_agree')} <Link to="/privasi" target="_blank" className="font-semibold text-primary underline underline-offset-2">{t('wac_privacy')}</Link></span>
          </label>
          {numbers.length > 0 && <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-semibold text-ink">{t('wac_choose')}</legend>
            {numbers.map(n => <button key={n.phone} type="button" disabled={busy || !agreed} onClick={() => call({ action: 'status', phone: n.phone }).then(settle)} className="ui-secondary w-full justify-start">{prettyPhone(n.phone)}{n.name && ` · ${n.name}`}</button>)}
            <p className="pt-1 text-xs text-mute">{t('con_other')}</p>
          </fieldset>}
          <button type="submit" disabled={busy || !agreed} className="ui-primary hidden w-full sm:flex">
            {busy ? <Loader className="h-4 w-4 animate-spin" aria-hidden="true" /> : <WhatsAppIcon />} {t('wac_connect')}
          </button>
        </form>
      </>}
      {problem}
    </section>
  )
}

// Settings, once a number is connected.
export function WhatsAppCard() {
  const { workshop, whatsapp, reloadWhatsapp } = useApp()
  const { t } = useLang()
  const { toast, confirm } = useNotify()
  const { call, busy, problem } = useWhatsAppCall()
  const [used, setUsed] = useState(null)

  useEffect(() => {
    supabase.rpc('whatsapp_used', { ws: workshop.id }).then(({ data }) => setUsed(data))
  }, [workshop.id])

  const disconnect = async () => {
    if (!(await confirm({ title: t('wac_off_title'), message: t('wac_off_msg'), confirmLabel: t('wac_off'), tone: 'danger' }))) return
    if (await call({ action: 'disconnect' })) { await reloadWhatsapp(); toast.success(t('wac_disconnected')) }
  }

  return (
    <section className="card space-y-4 p-5" aria-labelledby="wac-title">
      <div className="flex items-start gap-3">
        <AppIcon icon={WhatsAppIcon} tone="green" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h2 id="wac-title" className="text-sm font-semibold text-ink">{t('wac_title')}</h2>
            <span className="pill pill-green">{t('wac_on')}</span>
          </div>
          <p className="mt-0.5 text-xs leading-relaxed text-mute">{t('wac_sub')}</p>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div><dt className="text-xs text-mute">{t('wac_number')}</dt><dd className="mt-0.5 font-semibold text-ink">{prettyPhone(whatsapp.phone)}</dd></div>
        <div><dt className="text-xs text-mute">{t('wac_used')}</dt><dd className="mt-0.5 font-semibold text-ink">{used === null ? '…' : `${used.toLocaleString()} / ${FREE_REPLIES.toLocaleString()}`}</dd></div>
      </dl>
      <p className="text-xs leading-relaxed text-charcoal">{t('wac_keep_open')}</p>
      <div className="flex flex-wrap gap-2">
        <Link to="/chats" className="ui-primary">{t('wac_open')}</Link>
        <button type="button" onClick={disconnect} disabled={busy} className="ui-secondary">{t('wac_off')}</button>
      </div>
      {problem}
    </section>
  )
}
