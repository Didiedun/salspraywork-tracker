import { SPRAY_STAGES } from '../constants'
import { useLang } from '../context/LanguageContext'

export function StageBar({ current, compact = false, stages = SPRAY_STAGES, useLabel = false }) {
  const { t } = useLang()
  const idx = stages.findIndex(s => s.value === current)
  const safeIdx = idx === -1 ? 0 : idx
  const displayName = (s) => useLabel ? (s.label || s.short) : (s.short || s.label)

  if (compact) {
    return (
      <div className="flex items-center gap-0.5">
        {stages.map((s, i) => (
          <div key={s.value} className="flex items-center gap-0.5">
            <div className={`w-2 h-2 rounded-full transition-colors ${
              i < safeIdx  ? 'bg-primary' :
              i === safeIdx ? 'bg-primary/50' :
              'bg-stone'
            }`} />
            {i < stages.length - 1 && (
              <div className={`w-3 h-0.5 rounded-full ${i < safeIdx ? 'bg-primary' : 'bg-stone/50'}`} />
            )}
          </div>
        ))}
      </div>
    )
  }

  // Numbered circles stop fitting a phone after six stages.
  if (stages.length > 6) {
    return (
      <div className="w-full">
        {/* The customer page (useLabel) already names the stage in its heading. */}
        {!useLabel && <div className="mb-2 flex items-baseline justify-between gap-3">
          <p className="truncate text-sm font-semibold text-primary">{stages[safeIdx].label || stages[safeIdx].short}</p>
          <p className="flex-shrink-0 text-xs text-mute">{t('cv_step_of', { n: safeIdx + 1, total: stages.length })}</p>
        </div>}
        <div className="flex gap-1" aria-hidden="true">
          {stages.map((s, i) => (
            <div key={s.value} className={`h-1.5 flex-1 rounded-full ${i <= safeIdx ? 'bg-primary' : 'bg-ink/10'}`} />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="w-full">
      <div className="flex items-start">
        {stages.map((s, i) => (
          <div key={s.value} className="flex-1 flex flex-col items-center relative">
            {i > 0 && (
              <div className={`absolute top-3.5 right-1/2 w-full h-0.5 -translate-y-1/2 transition-colors ${
                i <= safeIdx ? 'bg-primary' : 'bg-stone/40'
              }`} />
            )}
            <div className={`relative z-10 w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold border-2 transition-colors ${
              i < safeIdx  ? 'bg-primary border-primary text-white' :
              i === safeIdx ? 'bg-white border-primary text-primary' :
              'bg-white border-stone/70 text-ash'
            }`}>
              {i < safeIdx ? '✓' : i + 1}
            </div>
            <p className={`text-xs mt-1.5 text-center leading-tight ${
              i === safeIdx ? 'text-primary font-semibold' :
              i < safeIdx   ? 'text-charcoal font-medium' :
              'text-mute'
            }`}>{displayName(s)}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
