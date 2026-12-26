import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { paymentStatus, PAYMENT_COLOR } from '../constants'
import { useLang } from '../context/LanguageContext'
import { bankLine } from '../lib/workshop'
import { X, Printer } from 'lucide-react'

function makeInvNo(job) {
  const d = new Date(job.created_at || Date.now())
  return `INV-${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}-${(job.id||'').slice(-4).toUpperCase()}`
}

const DISPLAY = '-apple-system, BlinkMacSystemFont, system-ui, "Segoe UI", Roboto, sans-serif'

function InvoiceBody({ job, workshop, t }) {
  const subtotal = Number(job.total_amount) || 0
  const discount = Number(job.discount) || 0
  const netTotal = subtotal - discount
  const balance  = netTotal - (Number(job.downpayment) || 0)
  const fmt      = (v) => v != null ? `RM ${Number(v).toFixed(2)}` : '-'
  const fmtDate  = (d) => d ? new Date(d).toLocaleDateString('ms-MY', { day: '2-digit', month: 'long', year: 'numeric' }) : '-'
  const overpaid = balance < -0.005          // paid more than owed (e.g. discount after full payment)
  const settled  = balance <= 0.005           // nothing left to collect
  const pStatus  = settled ? 'paid' : paymentStatus(job)
  const payLabel = { unpaid: t('pay_unpaid'), deposit: t('pay_deposit'), paid: t('pay_paid') }[pStatus]
  const pColor   = PAYMENT_COLOR[pStatus]
  const invNo    = makeInvNo(job)
  const instagram = workshop?.instagram?.replace(/^@/, '')

  const footerParts = [
    workshop?.phone,
    instagram ? `@${instagram}` : null,
    'digitaldepot.my',
  ].filter(Boolean)

  const S = { /* shared inline styles */
    label: { fontSize: 11, fontWeight: 700, color: '#616D75', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 6 },
    hr:    { border: 'none', borderTop: '1px solid #D7DEE1', margin: '20px 0' },
  }

  return (
    <div style={{ fontFamily: DISPLAY, color: '#141B1F', background: 'white', padding: '32px' }}>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 44, height: 44, borderRadius: 8, background: '#0B5E78', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
            {workshop?.logo_url
              ? <img src={workshop.logo_url} alt="logo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              : <span style={{ color: 'white', fontWeight: 700, fontSize: 18 }}>{workshop?.name?.[0]?.toUpperCase() || 'D'}</span>
            }
          </div>
          <div>
            <p style={{ fontWeight: 700, fontSize: 15 }}>{workshop?.name || 'Digital Depot'}</p>
            {workshop?.address && <p style={{ color: '#56626A', fontSize: 12, marginTop: 2 }}>{workshop.address}</p>}
            <p style={{ color: '#56626A', fontSize: 12, marginTop: 2 }}>
              {[workshop?.phone, instagram ? `@${instagram}` : null].filter(Boolean).join('  ·  ')}
            </p>
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <p style={{ fontFamily: DISPLAY, fontSize: 30, fontWeight: 700, letterSpacing: '0.02em' }}>INVOIS</p>
          <p style={{ fontFamily: 'monospace', fontSize: 12, color: '#56626A', marginTop: 3 }}>{invNo}</p>
          <p style={{ fontSize: 12, color: '#2A3337', marginTop: 3 }}>{fmtDate(job.date_in || job.created_at)}</p>
          {job.est_completion && (
            <p style={{ fontSize: 12, color: '#0B5E78', fontWeight: 600, marginTop: 2 }}>Est: {fmtDate(job.est_completion)}</p>
          )}
        </div>
      </div>

      <hr style={S.hr} />

      {/* Billed to */}
      <div style={{ marginBottom: 20 }}>
        <p style={S.label}>Kepada</p>
        <p style={{ fontSize: 20, fontWeight: 700 }}>{job.owner}</p>
        {job.phone && <p style={{ fontSize: 13, color: '#56626A', marginTop: 3 }}>{job.phone}</p>}
      </div>

      <hr style={S.hr} />

      {/* Items table */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', paddingBottom: 8, borderBottom: '1px solid #D7DEE1', marginBottom: 12 }}>
          <p style={S.label}>Keterangan</p>
          <p style={{ ...S.label, textAlign: 'right' }}>Amaun</p>
        </div>

        {job.services?.length > 0 ? (
          <>
            {job.services.map((svc, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr auto', paddingBottom: 10, marginBottom: 10, borderBottom: '1px solid #E8EDEF' }}>
                <div>
                  {svc.category_name && (
                    <p style={{ color: '#616D75', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 2 }}>{svc.category_name}</p>
                  )}
                  <p style={{ fontWeight: 500, fontSize: 14 }}>{svc.description}</p>
                  {(parseFloat(svc.qty) || 1) > 1 && (
                    <p style={{ color: '#616D75', fontSize: 11, marginTop: 2 }}>
                      {svc.qty} × RM {Number(svc.unit_price || 0).toFixed(2)}
                    </p>
                  )}
                </div>
                <p style={{ fontWeight: 600, fontSize: 14, textAlign: 'right' }}>{fmt(svc.amount)}</p>
              </div>
            ))}
            {job.notes && (
              <p style={{ color: '#56626A', fontSize: 12, marginBottom: 10, fontStyle: 'italic' }}>{job.notes}</p>
            )}
          </>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', paddingBottom: 12, borderBottom: '1px solid #E8EDEF' }}>
            <div style={{ paddingRight: 24 }}>
              <p style={{ fontWeight: 600, fontSize: 14 }}>Servis Kenderaan — {job.plate}</p>
              <p style={{ color: '#56626A', fontSize: 12, marginTop: 3 }}>
                {job.car}{job.stage ? ` · Peringkat: ${job.stage.toUpperCase()}` : ''}
              </p>
              {job.notes && (
                <p style={{ color: '#56626A', fontSize: 12, marginTop: 3, fontStyle: 'italic' }}>{job.notes}</p>
              )}
            </div>
            <p style={{ fontWeight: 600, fontSize: 14, textAlign: 'right' }}>{fmt(job.total_amount)}</p>
          </div>
        )}
      </div>

      {/* Payment summary */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 20 }}>
        <div style={{ width: 240 }}>
          {discount > 0 && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                <span style={{ color: '#56626A' }}>{t('rc_subtotal')}</span>
                <span style={{ fontWeight: 500 }}>{fmt(subtotal)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                <span style={{ color: '#56626A' }}>{t('rc_discount')}</span>
                <span style={{ color: '#146C45', fontWeight: 500 }}>− {fmt(discount)}</span>
              </div>
            </>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
            <span style={{ color: '#56626A' }}>{t('rc_total')}</span>
            <span style={{ fontWeight: 500 }}>{fmt(netTotal)}</span>
          </div>
          {(Number(job.downpayment) || 0) > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
              <span style={{ color: '#56626A' }}>{t('rc_deposit')}</span>
              <span style={{ color: '#146C45', fontWeight: 500 }}>− {fmt(job.downpayment)}</span>
            </div>
          )}
          <div style={{ borderTop: '2px solid #D7DEE1', paddingTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontWeight: 700, fontSize: 14 }}>{overpaid ? t('rc_overpaid') : t('rc_balance')}</span>
            <span style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 26, color: overpaid ? '#146C45' : '#0B5E78' }}>
              {fmt(overpaid ? -balance : Math.max(balance, 0))}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <span style={{ display: 'inline-block', padding: '3px 12px', borderRadius: 999, fontSize: 11, fontWeight: 700, color: 'white', background: pColor }}>{payLabel}</span>
          </div>
        </div>
      </div>

      <hr style={S.hr} />

      {!settled && bankLine(workshop) && (
        <p style={{ fontSize: 13, color: '#2A3337', marginBottom: 12 }}>{t('bank_transfer_to')}: <strong>{bankLine(workshop)}</strong></p>
      )}

      {/* Thank you */}
      <p style={{ fontSize: 13, color: '#2A3337' }}>
        {t('rc_thanks')} <strong>{workshop?.name || 'Digital Depot'}</strong>!
      </p>
      {job.warranty_until && (
        <p style={{ fontSize: 13, color: '#2A3337', marginTop: 6 }}>{t('form_warranty')} <strong>{fmtDate(job.warranty_until)}</strong></p>
      )}

      {/* Footer */}
      <div style={{ marginTop: 32, paddingTop: 14, borderTop: '1px solid #D7DEE1', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <p style={{ fontSize: 11, color: '#616D75' }}>{footerParts.join('  |  ')}</p>
        <p style={{ fontSize: 11, color: '#616D75' }}>Page 1 of 1</p>
      </div>
    </div>
  )
}

export function ReceiptModal({ job, workshop, onClose }) {
  const { t } = useLang()

  useEffect(() => {
    const h = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])

  return createPortal(
    <>
      <style>{`
        @page { size: A4 portrait; margin: 10mm 15mm; }
        @media print {
          #root { display: none !important; }
          .receipt-screen-overlay { display: none !important; }
          #invoice-print-portal { display: block !important; }
        }
      `}</style>

      {/* Screen modal — hidden in print via .receipt-screen-overlay */}
      <div className="receipt-screen-overlay sheet-backdrop fixed inset-0 bg-ink/40 z-50 flex items-end sm:items-center justify-center p-4">
        <div className="sheet bg-white rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-2xl border border-hairline">

          <div className="flex items-center justify-between px-5 py-3.5 border-b border-hairline flex-shrink-0">
            <p className="font-semibold text-ink text-sm">{t('rc_title')}</p>
            <button aria-label={t('ui_close')} onClick={onClose} className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-canvas transition-colors">
              <X className="w-5 h-5 text-ash" />
            </button>
          </div>

          <div className="overflow-y-auto flex-1" tabIndex={0}>
            <InvoiceBody job={job} workshop={workshop} t={t} />
          </div>

          <div className="px-5 pb-5 pt-3 border-t border-hairline flex-shrink-0">
            <button onClick={() => window.print()}
              className="w-full bg-primary hover:bg-primary-deep text-white font-semibold rounded-full py-3 flex items-center justify-center gap-2 transition-colors text-sm">
              <Printer className="w-4 h-4" /> {t('rc_print')}
            </button>
          </div>
        </div>
      </div>

      {/* Print-only invoice — rendered outside #root via portal, shown only in print */}
      <div id="invoice-print-portal" style={{ display: 'none' }}>
        <InvoiceBody job={job} workshop={workshop} t={t} />
      </div>
    </>,
    document.body
  )
}
