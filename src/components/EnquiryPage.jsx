import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Check, Globe, RefreshCw, Send, Wrench } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useLang } from '../context/LanguageContext'
import { waNumber } from '../lib/quotations'
import { WhatsAppIcon } from './icons'
import { AppIcon } from './ui'
import { Logo } from './CustomerView'

const field = 'w-full min-h-12 rounded-xl border-0 bg-surface-bone px-4 py-3 text-base text-ink placeholder-mute focus:outline-none focus:ring-2 focus:ring-primary/40'

// Public: a customer asks one workshop for a price. Saved by submit_lead(), which checks and
// limits everything; the customer is then offered WhatsApp, so the workshop hears about it at once.
export function EnquiryPage() {
  const { slug } = useParams()
  const [params] = useSearchParams()
  const { t, lang, setLang } = useLang()
  const [workshop, setWorkshop] = useState(undefined)   // undefined: loading, null: no such workshop
  const [form, setForm]   = useState({ name: '', phone: '', car: '', message: '' })
  const [state, setState] = useState('idle')            // idle | sending | sent
  const [error, setError] = useState('')

  useEffect(() => {
    supabase.rpc('workshop_public', { p_slug: slug }).then(({ data }) => setWorkshop(data || null), () => setWorkshop(null))
  }, [slug])

  const set = (key) => (e) => { setError(''); setForm(f => ({ ...f, [key]: e.target.value })) }
  const number = waNumber(workshop?.phone)
  const waText = t('enq_wa_text', { name: form.name.trim(), message: form.message.trim(), car: form.car.trim() || '-' })
  const whatsApp = number && `https://wa.me/${number}?text=${encodeURIComponent(waText)}`

  const submit = async (e) => {
    e.preventDefault()
    if (!form.name.trim() || !form.message.trim()) { setError(t('enq_required')); return }
    if (form.phone.replace(/\D/g, '').length < 8) { setError(t('enq_phone_bad')); return }
    setState('sending'); setError('')
    const { data, error: err } = await supabase.rpc('submit_lead', {
      p_slug: slug, p_name: form.name, p_phone: form.phone, p_car: form.car, p_message: form.message, p_source: params.get('dari'),
    })
    if (err || data !== 'ok') { setState('idle'); setError(t(data === 'busy' ? 'enq_busy' : data === 'invalid' ? 'enq_invalid' : 'enq_failed')); return }
    setState('sent'); window.scrollTo(0, 0)
  }

  if (workshop === undefined) return <div className="flex min-h-dvh items-center justify-center bg-canvas"><RefreshCw className="h-6 w-6 animate-spin text-mute" /></div>
  if (!workshop) return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-canvas p-4 text-center">
      <AppIcon icon={Wrench} tone="gray" size="lg" />
      <p className="mt-4 font-display text-lg font-bold text-ink">{t('cv_ws_missing')}</p>
      <p className="mt-1 text-sm text-mute">{t('cv_ws_gone')}</p>
    </div>
  )

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="mx-auto flex w-full max-w-xl items-center gap-3 px-4 pt-3">
        <Link to={`/w/${slug}`} className="-ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-full px-1 text-sm font-semibold text-primary">
          <ArrowLeft className="h-5 w-5" aria-hidden="true" /> {t('enq_check_status')}
        </Link>
        <button type="button" onClick={() => setLang(lang === 'ms' ? 'en' : 'ms')} className="ml-auto inline-flex min-h-11 flex-shrink-0 items-center gap-1.5 rounded-full px-1 text-sm font-semibold text-primary">
          <Globe className="h-4 w-4" aria-hidden="true" /> {t('lang_other')}
        </button>
      </header>

      <main className="mx-auto w-full max-w-xl flex-1 space-y-4 px-4 pb-10 pt-2">
        <div className="flex flex-col items-center pb-2 pt-4 text-center">
          <Logo workshop={workshop} className="h-16 w-16" />
          <h1 className="mt-4 font-display text-[1.75rem] font-bold leading-tight text-ink">{state === 'sent' ? t('enq_sent') : t('enq_title')}</h1>
          <p className="mt-1 text-charcoal">{state === 'sent' ? t('enq_sent_sub', { workshop: workshop.name }) : workshop.name}</p>
        </div>

        {state === 'sent' ? (
          <section className="card flex flex-col items-center p-6 text-center" role="status">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-badge-success"><Check className="h-8 w-8" strokeWidth={3} aria-hidden="true" /></span>
            {whatsApp && <>
              <p className="mt-4 text-ink">{t('enq_faster')}</p>
              <a href={whatsApp} target="_blank" rel="noreferrer" className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-badge-success px-5 font-semibold text-white transition-colors hover:bg-emerald-700">
                <WhatsAppIcon className="h-5 w-5" /> {t('enq_wa')}
              </a>
            </>}
          </section>
        ) : (
          <form onSubmit={submit} noValidate className="card space-y-4 p-5">
            {[['message', 'enq_message', true], ['car', 'enq_car', false], ['name', 'enq_name', true], ['phone', 'enq_phone', true]].map(([key, label, required]) => (
              <div key={key}>
                <label htmlFor={`enq-${key}`} className="mb-1.5 block text-sm font-semibold text-ink">{t(label)}{!required && <span className="font-normal text-mute"> ({t('enq_optional')})</span>}</label>
                {key === 'message'
                  ? <textarea id="enq-message" rows={4} maxLength={1000} required value={form.message} onChange={set('message')} placeholder={t('enq_message_ph')} className={field} />
                  : <input id={`enq-${key}`} value={form[key]} onChange={set(key)} required={required} maxLength={key === 'phone' ? 25 : 80} placeholder={t(`${label}_ph`)} className={field}
                      {...(key === 'phone' ? { type: 'tel', autoComplete: 'tel' } : key === 'name' ? { autoComplete: 'name' } : { autoComplete: 'off' })} />}
              </div>
            ))}
            {error && (
              <div role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}{whatsApp && state === 'idle' && ![t('enq_required'), t('enq_phone_bad')].includes(error) && <> <a href={whatsApp} target="_blank" rel="noreferrer" className="font-semibold underline">{t('enq_wa')}</a></>}
              </div>
            )}
            <button type="submit" disabled={state === 'sending'} className="ui-primary min-h-12 w-full text-base">
              {state === 'sending' ? <RefreshCw className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Send className="h-5 w-5" aria-hidden="true" />} {t('enq_send')}
            </button>
            <p className="text-center text-xs leading-relaxed text-mute">{t('enq_privacy', { workshop: workshop.name })} <Link to="/privasi" className="underline underline-offset-2">{t('legal_privacy')}</Link></p>
          </form>
        )}
      </main>
    </div>
  )
}
