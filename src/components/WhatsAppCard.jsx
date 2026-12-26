import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { FREE_REPLIES, prettyPhone } from '../lib/whatsapp'
import { useApp } from '../context/AppContext'
import { useLang } from '../context/LanguageContext'
import { useNotify } from '../context/NotifyContext'
import { AppIcon } from './ui'
import { WhatsAppIcon } from './icons'

const KNOWN = ['key', 'no_number', 'ycloud', 'webhook']

// Settings: connect the workshop's work number. The key goes straight to our server and is never shown again.
export function WhatsAppCard() {
  const { workshop, whatsapp, reloadWhatsapp } = useApp()
  const { t } = useLang()
  const { toast, confirm } = useNotify()
  const [key, setKey] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [numbers, setNumbers] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [used, setUsed] = useState(null)

  useEffect(() => {
    if (whatsapp) supabase.rpc('whatsapp_used', { ws: workshop.id }).then(({ data }) => setUsed(data))
  }, [whatsapp, workshop?.id])

  const call = async (body) => {
    setBusy(true); setError('')
    const { data, error: failed } = await supabase.functions.invoke('whatsapp', { body })
    setBusy(false)
    if (failed || data?.error) { setError(t(`wac_err_${KNOWN.includes(data?.error) ? data.error : 'failed'}`)); return null }
    return data
  }
  const connect = async (phone) => {
    const data = await call({ action: 'connect', key: key.trim(), phone })
    if (data?.numbers) return setNumbers(data.numbers)
    if (!data) return
    setKey(''); setNumbers(null); setAgreed(false)
    await reloadWhatsapp()
    toast.success(t('wac_connected'))
  }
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
            <span className={`pill ${whatsapp ? 'pill-green' : 'pill-gray'}`}>{t(whatsapp ? 'wac_on' : 'wac_not_on')}</span>
          </div>
          <p className="mt-0.5 text-xs leading-relaxed text-mute">{t('wac_sub')}</p>
        </div>
      </div>

      {whatsapp ? <>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-xs text-mute">{t('wac_number')}</dt><dd className="mt-0.5 font-semibold text-ink">{prettyPhone(whatsapp.phone)}</dd></div>
          <div><dt className="text-xs text-mute">{t('wac_used')}</dt><dd className="mt-0.5 font-semibold text-ink">{used === null ? '…' : `${used.toLocaleString()} / ${FREE_REPLIES.toLocaleString()}`}</dd></div>
        </dl>
        <p className="text-xs leading-relaxed text-charcoal">{t('wac_keep_open')}</p>
        <div className="flex flex-wrap gap-2">
          <Link to="/chats" className="ui-primary">{t('wac_open')}</Link>
          <button type="button" onClick={disconnect} disabled={busy} className="ui-secondary">{t('wac_off')}</button>
        </div>
      </> : <>
        <div className="space-y-2 rounded-2xl bg-canvas p-4 text-sm text-charcoal">
          <p className="font-semibold text-ink">{t('wac_need')}</p>
          <ul className="list-disc space-y-1 pl-5">{[1, 2, 3].map(n => <li key={n}>{t(`wac_need_${n}`)}</li>)}</ul>
        </div>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-charcoal">
          <li>{t('wac_step_1')} <a href="https://www.ycloud.com/console" target="_blank" rel="noreferrer" className="font-semibold text-primary underline underline-offset-2">ycloud.com</a></li>
          <li>{t('wac_step_2')}</li>
          <li>{t('wac_step_3')}</li>
        </ol>
        <form onSubmit={e => { e.preventDefault(); connect() }} className="space-y-4">
          <div>
            <label htmlFor="wac-key" className="mb-1.5 block text-xs font-semibold text-charcoal">{t('wac_key')}</label>
            <input id="wac-key" type="password" value={key} onChange={e => { setKey(e.target.value); setNumbers(null) }} autoComplete="off" spellCheck={false}
              className="min-h-11 w-full rounded-xl border-0 bg-surface-bone px-4 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/40" />
            <p className="mt-1.5 text-xs text-mute">{t('wac_key_hint')}</p>
          </div>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm leading-relaxed text-charcoal">
            <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} className="mt-1 h-5 w-5 flex-shrink-0 accent-primary" />
            <span>{t('wac_agree')} <Link to="/privasi" target="_blank" className="font-semibold text-primary underline underline-offset-2">{t('wac_privacy')}</Link></span>
          </label>
          {numbers
            ? <fieldset className="space-y-2">
                <legend className="text-sm font-semibold text-ink">{t('wac_choose')}</legend>
                {numbers.map(n => <button key={n.phone} type="button" disabled={busy} onClick={() => connect(n.phone)} className="ui-secondary w-full justify-start">{prettyPhone(n.phone)}{n.name && ` · ${n.name}`}</button>)}
              </fieldset>
            : <button type="submit" disabled={busy || !key.trim() || !agreed} className="ui-primary w-full">
                {busy ? <Loader className="h-4 w-4 animate-spin" aria-hidden="true" /> : <WhatsAppIcon />} {t('wac_connect')}
              </button>}
        </form>
      </>}
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
    </section>
  )
}
