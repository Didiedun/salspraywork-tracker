import { paymentStatus, PAYMENT_COLOR } from '../constants'
import { useLang } from '../context/LanguageContext'

export function PaymentBadge({ job }) {
  const { t } = useLang()
  const status = paymentStatus(job)
  const styles = {
    unpaid:  'pill-red',
    deposit: 'pill-amber',
    paid:    'pill-green',
  }
  const labels = {
    unpaid:  t('pay_unpaid'),
    deposit: t('pay_deposit'),
    paid:    t('pay_paid'),
  }
  return (
    <span className={`pill ${styles[status]}`}>
      {labels[status]}
    </span>
  )
}

export function TypeBadge({ type }) {
  const { t } = useLang()
  const isBooking = type === 'booking'
  return (
    <span className={`pill ${isBooking ? 'pill-blue' : 'pill-gray'}`}>
      {isBooking ? t('type_booking') : t('type_walkin')}
    </span>
  )
}
