import { Link } from 'react-router-dom'
import { ArrowRight, BellRing, Check, ChevronDown, FileBarChart, Globe, Package, ShieldCheck, Sparkles, Star, X } from 'lucide-react'
import { usePlatformStats } from '../hooks/usePlatformStats'
import { BUSINESS } from '../legal/business'
import { LANDING } from '../landing/content'
import { useLang } from '../context/LanguageContext'
import { FeedbackWidget } from './FeedbackWidget'
import { WhatsAppIcon } from './icons'
import { AppIcon } from './ui'

const MORE_ICON = { stock: [Package, 'purple'], warranty: [ShieldCheck, 'orange'], poster: [Sparkles, 'indigo'], service: [BellRing, 'red'], report: [FileBarChart, 'green'], review: [Star, 'teal'] }

const goTo = (id) => document.getElementById(id)?.scrollIntoView({
  behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
})

// Real screens of the system, taken with made-up data (plates with I or O are never issued).
function Shot({ name, lang, alt, first, className = '' }) {
  return <img src={`/landing/${name}-${lang}.webp`} alt={alt} width="640" height="1385" decoding="async"
    {...(first ? { fetchPriority: 'high' } : { loading: 'lazy' })} className={`block h-auto w-full ${className}`} />
}
function Phone({ className = '', ...shot }) {
  return (
    <div className={`rounded-[2.75rem] bg-ink p-2 shadow-2xl ${className}`}>
      <div className="overflow-hidden rounded-[2.25rem] bg-canvas"><Shot {...shot} /></div>
    </div>
  )
}

function Brand() {
  return (
    <span className="flex items-center gap-2.5">
      <img src="/icon-192.png" alt="" width="32" height="32" className="h-8 w-8 rounded-[27%]" />
      <span className="whitespace-nowrap font-display font-bold text-ink">Digital Depot</span>
    </span>
  )
}

const heading = 'font-display text-[1.75rem] font-bold leading-tight text-ink sm:text-[2.5rem]'

export function LandingPage() {
  const { t, lang, setLang } = useLang()
  const c = LANDING[lang] ?? LANDING.ms
  const stats = usePlatformStats()
  // No count yet, or it failed to load (0): we don't know which offer applies, so the smaller one is shown.
  const left  = stats?.workshops ? Math.max(0, 10 - stats.workshops) : null
  const offer = left === null ? 'loading' : left > 0 ? 'early' : 'trial'
  const price = c.price[left ? 'early' : 'trial']
  const waNumber = BUSINESS.phone.replace(/\D/g, '').replace(/^0/, '60')

  const signUp = (className = '') => (
    <Link to="/register" className={`ui-primary min-h-12 px-7 text-base ${className}`}>
      {c.cta[offer]} <ArrowRight className="h-4 w-4" aria-hidden="true" />
    </Link>
  )
  // A full page load: the demo is chosen by address (see supabase.js).
  const tryIt = <a href="/demo" className="ui-secondary min-h-12 px-6 text-base">{c.see}</a>
  const whatsApp = waNumber && (
    <a href={`https://wa.me/${waNumber}?text=${encodeURIComponent(c.waText)}`} target="_blank" rel="noreferrer" className="ui-secondary min-h-12 px-6 text-base">
      <WhatsAppIcon className="h-5 w-5" /> {c.whatsapp}
    </a>
  )

  return (
    <div className="landing-page min-h-dvh overflow-x-clip bg-canvas">
      <header className="sticky top-0 z-40 border-b border-hairline bg-canvas">
        <div className="mx-auto flex max-w-6xl items-center gap-1 px-4 py-2 sm:gap-2 sm:px-8">
          <Brand />
          <nav className="ml-6 hidden flex-1 items-center lg:flex">
            {c.nav.map(([id, label]) => (
              <button key={id} type="button" onClick={() => goTo(id)} className="min-h-11 rounded-full px-4 text-sm font-medium text-charcoal transition-colors hover:text-ink">{label}</button>
            ))}
          </nav>
          <button type="button" onClick={() => setLang(lang === 'ms' ? 'en' : 'ms')} aria-label={t('lang_other')}
            className="ml-auto inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-2 text-sm font-semibold text-charcoal">
            <Globe className="h-4 w-4 max-[359px]:hidden" aria-hidden="true" /> {lang === 'ms' ? 'EN' : 'BM'}
          </button>
          <Link to="/login" className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-3 text-sm font-semibold text-primary">{c.login}</Link>
          <Link to="/register" className="ui-primary hidden sm:inline-flex">{c.cta.loading}</Link>
        </div>
      </header>

      <main>
        {/* The question every workshop hears, then the page that answers it */}
        <section className="mx-auto max-w-6xl px-5 pt-12 text-center sm:px-8 sm:pt-20">
          <h1 className="mx-auto max-w-4xl font-display text-[2.375rem] font-bold leading-[1.08] text-ink sm:text-6xl lg:text-7xl">
            {c.title[0]} <span className="block text-primary">{c.title[1]}</span>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-charcoal sm:text-xl">{c.sub}</p>
          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            {signUp()}
            {tryIt}{whatsApp}
          </div>
          <p className="mt-4 min-h-5 text-sm text-mute [text-wrap:balance]">{offer === 'early' ? c.left(left) : c.noCard}</p>

          <div className="relative mx-auto mt-10 max-w-5xl sm:mt-14">
            <div className="hidden overflow-hidden rounded-[1.25rem] bg-ink p-2 shadow-2xl sm:mr-28 sm:block">
              <img src={`/landing/desk-${lang}.webp`} alt={c.alt.desk} width="1600" height="1000" decoding="async" fetchPriority="high" className="block h-auto w-full rounded-xl" />
            </div>
            {/* On a phone only the top half of the screen shows; the white band below cuts it off. */}
            <div className="mx-auto h-[25rem] w-[17.5rem] overflow-hidden px-1 pt-1 sm:absolute sm:-bottom-10 sm:right-0 sm:h-auto sm:w-60 sm:overflow-visible lg:w-64">
              <Phone name="portal" lang={lang} alt={c.alt.portal} first />
            </div>
          </div>
        </section>

        {/* Live totals. Left out when they could not be loaded. */}
        {!(stats && !stats.jobs) && <section className="relative bg-surface-card sm:mt-24" aria-label={c.proof}>
          <div className="mx-auto max-w-6xl px-5 py-12 text-center sm:px-8 sm:py-14">
            <h2 className="font-display text-xl font-bold text-ink sm:text-2xl">{c.proof}</h2>
            <dl className="mx-auto mt-7 grid max-w-3xl grid-cols-3 gap-4">
              {['jobs', 'photos', 'paid'].map(key => (
                <div key={key} className="flex flex-col-reverse justify-end gap-1.5">
                  <dt className="text-xs leading-snug text-charcoal sm:text-base">{c.totals[key]}</dt>
                  <dd className="font-display text-4xl font-bold leading-none text-ink sm:text-6xl">{stats?.jobs ? stats[key].toLocaleString('en-MY') : '–'}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 text-xs text-mute">{c.proofNote}</p>
          </div>
        </section>}

        <div id="ciri" className="mx-auto max-w-6xl space-y-6 px-4 py-16 sm:space-y-8 sm:px-8 sm:py-24">
          {c.stories.map((s, i) => (
            <section key={s.img} className="card grid items-center gap-8 overflow-hidden px-6 pt-8 sm:grid-cols-2 sm:gap-12 sm:px-14 sm:pt-14">
              <div className={`sm:pb-14 ${i % 2 ? 'sm:order-2' : ''}`}>
                <h2 className={heading}>{s.title}</h2>
                <p className="mt-3 text-base leading-relaxed text-charcoal sm:text-lg">{s.body}</p>
                <ul className="mt-5 space-y-2.5">
                  {s.points.map(p => (
                    <li key={p} className="flex gap-2.5 text-sm text-ink sm:text-base"><Check className="mt-0.5 h-5 w-5 flex-shrink-0 text-primary" aria-hidden="true" /> {p}</li>
                  ))}
                </ul>
              </div>
              <div className="mx-auto h-80 w-64 overflow-hidden sm:h-[27rem] sm:w-72">
                <Phone name={s.img} lang={lang} alt={c.alt[s.img]} className="shadow-none" />
              </div>
            </section>
          ))}
        </div>

        <section className="mx-auto max-w-6xl px-5 pb-16 sm:px-8 sm:pb-24">
          <h2 className={heading}>{c.moreTitle}</h2>
          <ul className="mt-8 grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
            {c.more.map(([key, title, body]) => (
              <li key={key} className="flex gap-4">
                <AppIcon icon={MORE_ICON[key][0]} tone={MORE_ICON[key][1]} />
                <div>
                  <h3 className="font-semibold text-ink">{title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-charcoal">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="bg-surface-card">
          <div className="mx-auto max-w-4xl px-5 py-16 sm:px-8 sm:py-24">
            <h2 className={heading}>{c.compareTitle}</h2>
            <table className="mt-8 w-full text-left text-sm sm:text-base">
              <thead>
                <tr className="border-b border-hairline align-bottom text-xs font-semibold text-mute sm:text-sm">
                  <td className="hidden sm:table-cell" />
                  {c.compareHead.map((h, i) => <th key={h} scope="col" className={`w-1/2 pb-3 pr-3 font-semibold sm:w-1/3 ${i ? 'text-primary' : ''}`}>{h}</th>)}
                </tr>
              </thead>
              {c.compare.map(([what, before, after]) => (
                <tbody key={what} className="border-b border-hairline">
                  <tr className="sm:hidden"><th scope="rowgroup" colSpan="2" className="pt-4 font-semibold text-ink">{what}</th></tr>
                  <tr className="align-top">
                    <th scope="row" className="hidden py-5 pr-4 font-semibold text-ink sm:table-cell">{what}</th>
                    <td className="pb-4 pr-3 pt-1.5 text-charcoal sm:py-5"><span className="flex gap-2"><X className="mt-0.5 h-4 w-4 flex-shrink-0 text-ash sm:h-5 sm:w-5" aria-hidden="true" /> {before}</span></td>
                    <td className="pb-4 pr-3 pt-1.5 font-medium text-ink sm:py-5"><span className="flex gap-2"><Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary sm:h-5 sm:w-5" aria-hidden="true" /> {after}</span></td>
                  </tr>
                </tbody>
              ))}
            </table>
          </div>
        </section>

        <section id="cara" className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-24">
          <h2 className={heading}>{c.stepsTitle}</h2>
          <ol className="mt-8 grid gap-7 sm:grid-cols-3 sm:gap-10">
            {c.steps.map(([title, body], i) => (
              <li key={title} className="flex gap-4 sm:block">
                <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-primary/10 font-display font-bold text-primary" aria-hidden="true">{i + 1}</span>
                <div className="sm:mt-4">
                  <h3 className="font-display text-lg font-bold leading-snug text-ink">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-charcoal sm:text-base">{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section id="harga" className="bg-surface-card">
          <div className="mx-auto max-w-4xl px-5 py-16 sm:px-8 sm:py-24">
            <h2 className={heading}>{price.title}</h2>
            <p className="mt-3 text-base text-charcoal sm:text-lg">{left === null ? c.noCard : price.sub(left)}</p>
            <div className="mt-8 grid gap-8 rounded-2xl bg-canvas p-6 sm:grid-cols-2 sm:gap-12 sm:p-10">
              <div>
                <p className="flex items-baseline gap-2.5"><span className="font-display text-6xl font-bold leading-none text-ink">RM0</span><span className="text-sm text-charcoal">{price.unit}</span></p>
                <p className="mt-4 leading-relaxed text-ink">{price.then}</p>
                <p className="mt-2 text-sm leading-relaxed text-mute">{price.note}</p>
                {signUp('mt-6 w-full')}
              </div>
              <div>
                <h3 className="font-semibold text-ink">{left ? c.price.unlimited : c.price.all}</h3>
                <ul className="mt-3 space-y-2.5">
                  {c.price.list.map(f => <li key={f} className="flex gap-2.5 text-sm text-charcoal sm:text-base"><Check className="mt-0.5 h-5 w-5 flex-shrink-0 text-primary" aria-hidden="true" /> {f}</li>)}
                </ul>
              </div>
            </div>
            <p className="mt-5 text-xs leading-relaxed text-mute">{c.price.fine} <Link to="/terma#bayaran" className="font-semibold text-primary underline underline-offset-2">{c.price.terms}</Link></p>
          </div>
        </section>

        <section id="faq" className="mx-auto max-w-3xl px-4 py-16 sm:px-8 sm:py-24">
          <h2 className={`px-1 ${heading}`}>{c.faqTitle}</h2>
          <div className="card mt-8 divide-y divide-hairline">
            {c.faq.map(([q, a]) => (
              <details key={q} className="group">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 py-3 font-semibold text-ink [&::-webkit-details-marker]:hidden">
                  {q} <ChevronDown className="h-5 w-5 flex-shrink-0 text-ash transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <p className="px-5 pb-5 text-sm leading-relaxed text-charcoal sm:text-base">{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-5 pb-20 text-center sm:px-8 sm:pb-28">
          <h2 className={heading}>{c.lastTitle}</h2>
          <p className="mx-auto mt-3 max-w-xl text-base leading-relaxed text-charcoal sm:text-lg">{c.lastSub}</p>
          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">{signUp()}{tryIt}{whatsApp}</div>
        </section>
        <FeedbackWidget launcher />
      </main>

      <footer className="border-t border-hairline">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 px-5 pb-24 pt-8 text-xs text-mute sm:flex-row sm:items-start sm:justify-between sm:px-8 sm:pb-10">
          <div className="space-y-2">
            <Brand />
            <p>© {new Date().getFullYear()} Digital Depot{BUSINESS.operator ? ` · ${t('legal_operator', { name: BUSINESS.operator })}` : ''}{BUSINESS.ssm ? ` (${BUSINESS.ssm})` : ''}</p>
            <p>
              <a href={`mailto:${BUSINESS.email}`} className="underline underline-offset-2">{BUSINESS.email}</a>
              {BUSINESS.phone && <> · <a href={`tel:${BUSINESS.phone.replace(/[^\d+]/g, '')}`} className="underline underline-offset-2">{BUSINESS.phone}</a></>}
              {BUSINESS.address && <> · {BUSINESS.address}</>}
            </p>
          </div>
          <nav aria-label={t('land_legal_nav')} className="-ml-2 flex items-center sm:-mr-2">
            <Link to="/privasi" className="inline-flex min-h-11 items-center px-2 underline underline-offset-2">{t('legal_privacy')}</Link>
            <Link to="/terma" className="inline-flex min-h-11 items-center px-2 underline underline-offset-2">{t('legal_terms')}</Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}
