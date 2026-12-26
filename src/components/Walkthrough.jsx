import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { HelpCircle, X } from 'lucide-react'
import { GUIDE, WORKER_GUIDE } from '../lib/guide'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { useApp } from '../context/AppContext'
import { useLang } from '../context/LanguageContext'

const find = (selector) => [...document.querySelectorAll(selector)].find(el => el.getClientRects().length > 0)

// Starts from the page address's state, so any link can open a page with its walkthrough
// running: <Link to="/finance" state={{ tour: true }}>.
export function HelpButton({ className = '' }) {
  const { t } = useLang()
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const { whatsapp } = useApp()
  if (pathname === '/chats' && !whatsapp) return null // the page itself is the steps
  return (
    <button type="button" onClick={() => navigate(pathname + search, { replace: true, state: { tour: true } })}
      className={`inline-flex min-h-11 flex-shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-primary transition-colors ${className.includes('bg-') ? '' : 'bg-primary/10 px-4'} hover:text-primary-deep ${className}`}>
      <HelpCircle className="h-4 w-4" aria-hidden="true" /> {t('guide_how')}
    </button>
  )
}

export function Walkthrough({ worker = false }) {
  const navigate = useNavigate()
  const { pathname, search, state } = useLocation()
  const guide = worker ? WORKER_GUIDE : GUIDE.find(g => g.to === pathname)
  if (!state?.tour || !guide) return null
  return <Steps key={guide.page} guide={guide} onClose={() => navigate(pathname + search, { replace: true, state: null })} />
}

function Steps({ guide, onClose }) {
  const { t } = useLang()
  const ref = useDialogFocus(onClose)
  const [steps, setSteps] = useState([]) // the ones on screen, once the page has loaded
  const [n, setN] = useState(0)
  const [box, setBox] = useState(null)
  const [slow, setSlow] = useState(false)
  const step = steps[n]

  // Straight to the first step. Only a page with nothing to point at gets its description instead.
  useEffect(() => { const timer = setTimeout(() => setSlow(true), 3000); return () => clearTimeout(timer) }, [])

  useEffect(() => {
    const look = () => setSteps(guide.steps.filter(s => find(s.at)))
    look()
    const timer = setInterval(look, 300)
    if (n) clearInterval(timer) // keep the count steady once they are on their way
    return () => clearInterval(timer)
  }, [guide, n])

  useEffect(() => {
    if (!step) { setBox(null); return }
    const show = (scroll) => {
      const el = find(step.at)
      if (!el) return
      if (scroll) window.scrollBy(0, el.getBoundingClientRect().top - 96)
      const { top, left, width, height } = el.getBoundingClientRect()
      setBox({ top, left, width, height })
    }
    show(true)
    // Cards above are drawn only as they come into view, which can move the target.
    const settle = setTimeout(() => show(true), 250)
    const again = () => show(false)
    window.addEventListener('resize', again)
    window.addEventListener('scroll', again, { passive: true })
    return () => { clearTimeout(settle); window.removeEventListener('resize', again); window.removeEventListener('scroll', again) }
  }, [step])

  const last = n >= steps.length - 1
  const text = step ? `guide_${guide.page}_${step.key}` : null
  const cardOnTop = box && box.top > window.innerHeight * 0.45

  return createPortal(
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('guide_how')} className="fixed inset-0 z-[80] focus:outline-none">
      {box
        ? <div aria-hidden="true" className="tour-spot" style={{ top: box.top - 6, left: box.left - 6, width: box.width + 12, height: box.height + 12 }} />
        : <div aria-hidden="true" className="absolute inset-0 bg-ink/55" />}
      {(step || slow) && <div
        className={`tour-card ${!step ? 'tour-card-mid' : cardOnTop ? 'tour-card-top' : 'tour-card-bottom'}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0" aria-live="polite">
            <p className="text-xs font-semibold text-mute">{step ? t('cv_step_of', { n: n + 1, total: steps.length }) : t('guide_this_page')}</p>
            <h2 className="mt-0.5 font-display text-lg font-bold text-ink">{t(text || guide.title)}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label={t('ui_close')} className="-mr-2 -mt-2 flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-mute hover:bg-canvas">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-1.5 text-sm leading-relaxed text-charcoal">{t(text ? `${text}_d` : `guide_${guide.page}`)}</p>
        <div className="mt-4 flex gap-2">
          {n > 0 && <button type="button" onClick={() => setN(n - 1)} className="ui-secondary flex-1">{t('tut_prev')}</button>}
          <button type="button" onClick={() => last ? onClose() : setN(n + 1)} className="ui-primary flex-1">
            {last ? t('tut_done') : t('tut_next')}
          </button>
        </div>
      </div>}
    </div>,
    document.body,
  )
}
