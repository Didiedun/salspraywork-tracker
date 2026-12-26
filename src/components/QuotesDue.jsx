import { Link } from 'react-router-dom'
import { Clock } from 'lucide-react'
import { useLang } from '../context/LanguageContext'
import { AppIcon } from './ui'

// "5 quotations with no answer", on the dashboard (a link) and the quotations page (a button).
export function QuotesDue({ count, ...props }) {
  const { t } = useLang()
  const Tag = props.to ? Link : 'button'
  if (!count) return null
  return (
    <Tag {...props} type={props.to ? undefined : 'button'} data-tour="quote-due" className="card flex w-full items-center gap-3.5 p-4 text-left sm:p-5">
      <AppIcon icon={Clock} tone="orange" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-ink">{t(count === 1 ? 'qt_due_one' : 'qt_due_n', { n: count })}</span>
        <span className="mt-0.5 block text-sm text-mute">{t('qt_due_sub')}</span>
      </span>
      <span className="flex-shrink-0 text-sm font-semibold text-primary">{t('qt_due_see')}</span>
    </Tag>
  )
}
