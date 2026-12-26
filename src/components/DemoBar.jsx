import { useEffect } from 'react'
import { useLang } from '../context/LanguageContext'
import { isDemo } from '../lib/supabase'

// Shown on every page of the demo workshop. The link is a full page load on purpose: it ends the demo.
export function DemoBar({ customer = false }) {
  const { t } = useLang()
  // The demo's phone numbers are nobody's: let WhatsApp ask who to send to, so people can send it to themselves.
  useEffect(() => {
    if (!isDemo) return
    const onClick = (e) => {
      const link = e.target.closest?.('a[href^="https://wa.me/"]')
      if (link) link.href = link.href.replace(/wa\.me\/\d+/, 'wa.me/')
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])
  if (!isDemo) return null
  return (
    <div role="note" className="flex items-center gap-3 bg-ink px-4 py-2 text-sm text-white">
      <p className="min-w-0 flex-1">{t(customer ? 'demo_customer' : 'demo_bar')}</p>
      <a href="/register" className="inline-flex min-h-11 flex-shrink-0 items-center rounded-full bg-white px-4 font-semibold text-ink">{t('demo_join')}</a>
    </div>
  )
}
