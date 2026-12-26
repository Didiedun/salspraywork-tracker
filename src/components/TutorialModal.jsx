import { useState } from 'react'
import { createPortal } from 'react-dom'
import { X, ChevronLeft, ChevronRight, LayoutDashboard, PlusCircle, ArrowRightLeft, Printer, ExternalLink, Settings, Images, ShieldCheck, MessageSquarePlus, Sparkles, Landmark, Smartphone } from 'lucide-react'
import { useLang } from '../context/LanguageContext'

const STEPS = [
  { icon: LayoutDashboard, color: 'bg-primary/10 text-primary', titleKey: 'tut_s1_title', descKey: 'tut_s1_desc' },
  { icon: PlusCircle,      color: 'bg-primary/10 text-primary', titleKey: 'tut_s2_title', descKey: 'tut_s2_desc' },
  { icon: ArrowRightLeft,  color: 'bg-primary/10 text-primary', titleKey: 'tut_s3_title', descKey: 'tut_s3_desc' },
  { icon: Printer,         color: 'bg-primary/10 text-primary', titleKey: 'tut_s4_title', descKey: 'tut_s4_desc' },
  { icon: ExternalLink,    color: 'bg-primary/10 text-primary', titleKey: 'tut_s5_title', descKey: 'tut_s5_desc' },
  { icon: Settings,        color: 'bg-primary/10 text-primary', titleKey: 'tut_s6_title', descKey: 'tut_s6_desc' },
  { icon: Images,            color: 'bg-primary/10 text-primary', titleKey: 'tut_s7_title', descKey: 'tut_s7_desc' },
  { icon: ShieldCheck,       color: 'bg-primary/10 text-primary', titleKey: 'tut_s8_title', descKey: 'tut_s8_desc' },
  { icon: MessageSquarePlus, color: 'bg-primary/10 text-primary', titleKey: 'tut_s9_title', descKey: 'tut_s9_desc' },
  { icon: Sparkles,          color: 'bg-primary/10 text-primary', titleKey: 'tut_s10_title', descKey: 'tut_s10_desc' },
  { icon: Landmark,          color: 'bg-primary/10 text-primary', titleKey: 'tut_s11_title', descKey: 'tut_s11_desc' },
  { icon: Smartphone,        color: 'bg-primary/10 text-primary', titleKey: 'tut_s12_title', descKey: 'tut_s12_desc' },
]
// People who already did the tour see only what was added since, once.
// For the next batch of features: add the steps above, then change both lines here.
const NEW_FROM = 6
export const WHATS_NEW = '2026-12b'

export function TutorialModal({ onClose, onlyNew = false }) {
  const { t } = useLang()
  const [step, setStep] = useState(0)
  const steps = onlyNew ? STEPS.slice(NEW_FROM) : STEPS
  const s    = steps[step]
  const Icon = s.icon
  const isLast = step === steps.length - 1

  return createPortal(
    <div className="sheet-backdrop fixed inset-0 bg-ink/50 z-50 flex items-center justify-center p-4">
      <div className="sheet bg-white rounded-2xl w-full max-w-sm shadow-2xl border border-hairline flex flex-col">

        <div className="flex items-center justify-between px-5 py-4 border-b border-hairline flex-shrink-0">
          <p className="font-semibold text-ink text-sm">{t(onlyNew ? 'tut_new_title' : 'tut_title')} · {step + 1}/{steps.length}</p>
          <button aria-label={t('ui_close')} onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-canvas transition-colors">
            <X className="w-4 h-4 text-ash" />
          </button>
        </div>

        <div className="px-6 py-8 text-center">
          <div className={`w-16 h-16 rounded-2xl ${s.color} flex items-center justify-center mx-auto mb-5`}>
            <Icon className="w-8 h-8" />
          </div>
          <h2 className="font-display font-bold text-ink text-xl mb-3">{t(s.titleKey)}</h2>
          <p className="text-charcoal text-sm leading-relaxed">{t(s.descKey)}</p>
        </div>

        <div className="flex justify-center gap-1 pb-2">
          {steps.map((_, i) => (
            <button key={i} type="button" onClick={() => setStep(i)}
              aria-label={t('cv_step_of', { n: i + 1, total: steps.length })} aria-current={i === step ? 'step' : undefined}
              className="w-7 h-7 flex items-center justify-center">
              <div className={`h-2 rounded-full transition-all ${i === step ? 'w-5 bg-primary' : 'w-2 bg-hairline hover:bg-ash'}`} />
            </button>
          ))}
        </div>

        <div className="flex gap-3 px-5 py-5">
          <button onClick={() => setStep(s => s - 1)} disabled={step === 0}
            className="flex-1 flex items-center justify-center gap-1.5 border border-hairline text-charcoal font-semibold rounded-full py-2.5 text-sm disabled:opacity-30 hover:bg-canvas transition-colors">
            <ChevronLeft className="w-4 h-4" /> {t('tut_prev')}
          </button>
          {isLast
            ? <button onClick={onClose}
                className="flex-1 bg-primary hover:bg-primary-deep text-white font-semibold rounded-full py-2.5 text-sm transition-colors">
                {t('tut_done')}
              </button>
            : <button onClick={() => setStep(s => s + 1)}
                className="flex-1 flex items-center justify-center gap-1.5 bg-primary hover:bg-primary-deep text-white font-semibold rounded-full py-2.5 text-sm transition-colors">
                {t('tut_next')} <ChevronRight className="w-4 h-4" />
              </button>
          }
        </div>
      </div>
    </div>,
    document.body
  )
}
