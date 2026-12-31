import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { useLang } from '../context/LanguageContext'

const SIZE = { sm: ['h-7 w-7', 'h-4 w-4'], md: ['h-9 w-9', 'h-5 w-5'], lg: ['h-12 w-12 sm:h-14 sm:w-14', 'h-6 w-6 sm:h-7 sm:w-7'] }

export function AppIcon({ icon: Icon, tone = 'blue', size = 'md' }) {
  const [box, glyph] = SIZE[size]
  return <span className={`app-icon tone-${tone} ${box}`}><Icon className={glyph} aria-hidden="true" /></span>
}

// A figure with its label. With onClick it is also a filter.
export function Stat({ icon, tone, label, value, sub, active, onClick, short, className = '' }) {
  const Box = onClick ? 'button' : 'div'
  // With a short label for phones: half the height, for a page where something more important comes below.
  if (short) return (
    <button type="button" onClick={onClick} aria-pressed={active} className={`stat stat-row ${active ? 'stat-active' : ''} ${className}`}>
      <AppIcon icon={icon} tone={tone} size="sm" />
      <span className="min-w-0">
        <span className="stat-value">{value}</span>
        <span className="stat-label"><span className="sm:hidden">{short}</span><span className="hidden sm:inline">{label}</span></span>
        <span className="stat-sub">{sub}</span>
      </span>
    </button>
  )
  return (
    <Box {...(onClick && { type: 'button', onClick, 'aria-pressed': active })} className={`stat ${active ? 'stat-active' : ''} ${className}`}>
      <span className="flex w-full items-start justify-between gap-2">
        <span className="stat-label">{label}</span>
        {icon && <AppIcon icon={icon} tone={tone} size="sm" />}
      </span>
      <span className="stat-value">{value}</span>
      {sub && <span className="stat-sub">{sub}</span>}
    </Box>
  )
}

// One line that says what to do next, and takes you there.
export function Nudge({ icon, tone, title, sub, action, ...props }) {
  return (
    <button type="button" {...props} className="card flex w-full items-center gap-3.5 p-4 text-left sm:p-5">
      <AppIcon icon={icon} tone={tone} />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-ink">{title}</span>
        <span className="mt-0.5 block text-sm text-mute">{sub}</span>
      </span>
      <span className="flex-shrink-0 text-sm font-semibold text-primary">{action}</span>
    </button>
  )
}

// Steps through months or years. `last` turns off the way forward.
export function Stepper({ label, onPrev, onNext, last, children, ...rest }) {
  const { t } = useLang()
  const button = 'flex h-11 w-11 items-center justify-center rounded-full text-charcoal transition-colors hover:bg-canvas hover:text-ink disabled:opacity-30'
  return (
    <div className="flex items-center gap-1 rounded-full bg-surface-bone p-1" role="group" aria-label={label} {...rest}>
      <button type="button" aria-label={t('ui_prev')} onClick={onPrev} className={button}><ChevronLeft className="h-4 w-4" /></button>
      <span className="min-w-[7.5rem] text-center text-sm font-semibold text-ink" aria-live="polite">{children}</span>
      <button type="button" aria-label={t('ui_next')} onClick={onNext} disabled={last} className={button}><ChevronRight className="h-4 w-4" /></button>
    </div>
  )
}

// Bottom sheet on phones, centred window from sm up. Escape, the X and Tab all behave.
export function Sheet({ title, onClose, children, footer, wide = false }) {
  const { t } = useLang()
  const ref = useDialogFocus(onClose)
  return (
    <div className="sheet-backdrop fixed inset-0 z-[60] flex items-end justify-center bg-ink/40 pt-10 sm:items-center sm:p-4"
      onMouseDown={e => { if (e.target === e.currentTarget && !footer) onClose() }}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        className={`sheet flex max-h-[calc(100dvh-3rem)] w-full flex-col overflow-hidden rounded-t-2xl bg-canvas focus:outline-none sm:max-h-[90vh] sm:rounded-2xl ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'}`}>
        <div className="flex flex-shrink-0 items-center justify-between gap-3 px-5 pb-2 pt-4">
          <h2 className="truncate font-display text-lg font-bold text-ink">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t('ui_close')} className="-mr-2 flex h-11 w-11 flex-shrink-0 items-center justify-center">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-hairline text-charcoal"><X className="h-4 w-4" aria-hidden="true" /></span>
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-5 pt-1 sm:px-5">{children}</div>
        {footer && <div className="flex flex-shrink-0 gap-2 border-t border-hairline bg-surface-card px-4 pt-3 sm:px-5" style={{ paddingBottom: 'calc(.75rem + env(safe-area-inset-bottom))' }}>{footer}</div>}
      </div>
    </div>
  )
}
