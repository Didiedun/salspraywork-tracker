import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ExternalLink, FileText, Images, Landmark, LayoutDashboard, MessageSquarePlus, Package, Play, Settings, ShieldCheck, Smartphone, Sparkles, Users, Wallet } from 'lucide-react'
import { GUIDE, NEW_FEATURES, WHATS_NEW } from '../lib/guide'
import { PageHeader } from './PageHeader'
import { useApp } from '../context/AppContext'
import { useLang } from '../context/LanguageContext'

const PAGE_ICON = { dashboard: LayoutDashboard, quotations: FileText, inventory: Package, finance: Wallet, payroll: Users, settings: Settings }
const NEW_ICON = { poster: Sparkles, bank: Landmark, phone: Smartphone, photos: Images, warranty: ShieldCheck, feedback: MessageSquarePlus }

export function GuidePage() {
  const { workshop } = useApp()
  const { t } = useLang()
  useEffect(() => { localStorage.setItem('whats_new', WHATS_NEW) }, [])

  return (
    <div className="app-page app-page-narrow">
      <PageHeader title={t('nav_guide')} description={t('guide_sub')} />

      <section aria-labelledby="guide-pages" className="space-y-3">
        <h2 id="guide-pages" className="font-display text-xl font-bold text-ink">{t('guide_pages')}</h2>
        {GUIDE.map(({ page, to, title, steps }) => {
          const Icon = PAGE_ICON[page]
          return (
            <details key={page} className="group rounded-2xl border border-hairline bg-surface-card">
              <summary className="flex cursor-pointer list-none items-center gap-4 rounded-2xl p-4 hover:bg-canvas/60 sm:p-5 [&::-webkit-details-marker]:hidden">
                <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="h-5 w-5" aria-hidden="true" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink">{t(title)}</span>
                  <span className="mt-0.5 block text-sm leading-snug text-charcoal">{t(`guide_${page}`)}</span>
                </span>
                <ChevronDown className="h-5 w-5 flex-shrink-0 text-ash transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="border-t border-hairline p-4 sm:p-5">
                <ol className="space-y-4">
                  {steps.map(({ key }, i) => (
                    <li key={key} className="flex gap-3">
                      <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-canvas text-xs font-bold text-charcoal" aria-hidden="true">{i + 1}</span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink">{t(`guide_${page}_${key}`)}</p>
                        <p className="mt-0.5 text-sm leading-relaxed text-charcoal">{t(`guide_${page}_${key}_d`)}</p>
                      </div>
                    </li>
                  ))}
                </ol>
                <Link to={to} state={{ tour: true }} className="ui-primary mt-5 w-full sm:w-auto">
                  <Play className="h-4 w-4" aria-hidden="true" /> {t('guide_show')}
                </Link>
              </div>
            </details>
          )
        })}
        {workshop?.slug && (
          <a href={`/w/${workshop.slug}`} target="_blank" rel="noreferrer" className="flex items-center gap-4 rounded-2xl border border-hairline bg-surface-card p-4 hover:bg-canvas/60 sm:p-5">
            <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><ExternalLink className="h-5 w-5" aria-hidden="true" /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-ink">{t('nav_portal')}</span>
              <span className="mt-0.5 block text-sm leading-snug text-charcoal">{t('guide_portal')}</span>
            </span>
          </a>
        )}
      </section>

      <section aria-labelledby="guide-new" className="space-y-3">
        <h2 id="guide-new" className="font-display text-xl font-bold text-ink">{t('tut_new_title')}</h2>
        <ul className="divide-y divide-hairline rounded-2xl border border-hairline bg-surface-card">
          {NEW_FEATURES.map(key => {
            const Icon = NEW_ICON[key]
            return (
              <li key={key} className="flex gap-4 p-4 sm:p-5">
                <Icon className="mt-0.5 h-5 w-5 flex-shrink-0 text-primary" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">{t(`new_${key}`)}</p>
                  <p className="mt-0.5 text-sm leading-relaxed text-charcoal">{t(`new_${key}_d`)}</p>
                </div>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
