import { useLang } from '../context/LanguageContext'
import { isExpired } from '../lib/quotations'

const STYLE = {
  draft:    'pill-gray',
  sent:     'pill-blue',
  accepted: 'pill-green',
  rejected: 'pill-red',
}

// Status pill; an open quotation past its date also gets an "expired" pill
// unless the caller shows expiry itself (showExpired={false}).
export function QuoteStatus({ quote, showExpired = true }) {
  const { t } = useLang()
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-1">
      <span className={`pill ${STYLE[quote.status] || STYLE.draft}`}>{t(`qt_status_${quote.status}`)}</span>
      {showExpired && isExpired(quote) && <span className="pill pill-amber">{t('qt_expired')}</span>}
    </span>
  )
}
