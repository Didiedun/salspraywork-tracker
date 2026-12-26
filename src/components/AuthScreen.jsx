import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useLang } from '../context/LanguageContext'
import { LegalText } from './LegalText'
import { Loader, CheckCircle, ClipboardList, Smartphone, Package } from 'lucide-react'

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5" xmlns="http://www.w3.org/2000/svg">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
    </svg>
  )
}

export function AuthScreen() {
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState('')
  const { t } = useLang()

  const highlights = [
    { icon: ClipboardList, text: t('auth_f1') },
    { icon: Smartphone,    text: t('auth_f2') },
    { icon: Package,       text: t('auth_f3') },
  ]

  const handleGoogle = async () => {
    setLoading(true); setError('')
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/dashboard` },
    })
    if (err) { setError(err.message); setLoading(false) }
  }

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row">
      <div className="hidden lg:flex lg:w-[45%] auth-panel flex-col justify-between p-12 xl:p-16">
        <Link to="/" className="inline-flex items-center gap-2.5 group w-fit">
          <div className="w-9 h-9 rounded-xl bg-primary flex items-center justify-center">
            <span className="font-display font-bold text-white text-sm">DD</span>
          </div>
          <span className="font-display font-bold text-on-dark text-base group-hover:opacity-80 transition-opacity">
            Digital Depot
          </span>
        </Link>

        <div>
          <h2 className="font-display font-bold text-3xl text-on-dark leading-snug mb-6">
            {t('auth_headline')}
          </h2>
          <ul className="space-y-4">
            {highlights.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3">
                <div className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Icon className="w-3.5 h-3.5 text-on-dark" />
                </div>
                <span className="text-on-dark/70 text-sm leading-snug">{text}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-on-dark/60 text-xs">© {new Date().getFullYear()} Digital Depot.</p>
      </div>

      <div className="flex-1 bg-canvas flex flex-col">
        <div className="lg:hidden px-6 py-5">
          <Link to="/" className="inline-flex items-center gap-2.5 group">
            <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center transition-opacity group-hover:opacity-80">
              <span className="font-display font-bold text-white text-sm">DD</span>
            </div>
            <span className="font-display font-bold text-ink text-base group-hover:text-primary transition-colors">
              Digital Depot
            </span>
          </Link>
        </div>

        <div className="flex-1 flex items-center justify-center px-6 py-12 sm:p-12">
          <div className="w-full max-w-md">
            <div className="mb-8">
              <Link to="/" className="mb-6 inline-flex min-h-11 items-center text-sm font-semibold text-mute hover:text-primary">← {t('ui_back_home')}</Link>
              <h1 className="font-display font-bold text-4xl text-ink">{t('auth_welcome')}</h1>
              <p className="text-mute text-base leading-relaxed mt-3">{t('auth_subtitle')}</p>
            </div>

            <div className="card p-6 sm:p-8 space-y-4">
              <button
                onClick={handleGoogle}
                disabled={loading}
                className="w-full flex items-center justify-center gap-3 bg-white hover:bg-surface-bone disabled:opacity-60 border border-hairline rounded-xl py-4 text-sm font-semibold text-ink transition-colors shadow-sm"
              >
                {loading ? <Loader className="w-5 h-5 animate-spin text-ash" /> : <GoogleIcon />}
                {loading ? t('auth_redir') : t('auth_google')}
              </button>

              <p className="text-center text-xs text-mute leading-relaxed">
                <LegalText text={t('auth_consent')} newTab />
              </p>
              <a href="/demo" className="flex min-h-11 items-center justify-center text-sm font-semibold text-primary">{t('demo_link')}</a>

              {error && (
                <p role="alert" className="text-red-700 text-xs bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-center">
                  {error}
                </p>
              )}

              <div className="pt-1 space-y-2">
                {[t('auth_no_card'), t('auth_setup'), t('auth_cancel')].map(f => (
                  <p key={f} className="flex items-center gap-2 text-xs text-mute">
                    <CheckCircle className="w-3.5 h-3.5 text-badge-success flex-shrink-0" />
                    {f}
                  </p>
                ))}
              </div>

              <p className="text-center text-xs text-mute leading-relaxed border-t border-hairline pt-3">
                {t('auth_new_acct')}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
