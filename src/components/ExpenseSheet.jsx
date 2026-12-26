import { useEffect, useRef, useState } from 'react'
import { Camera, Images, Loader, Receipt } from 'lucide-react'
import { useLang } from '../context/LanguageContext'
import { closeReader, readReceipt } from '../lib/receipt'
import { CATEGORIES, isCost, parseAmount } from '../lib/tax'
import { Lightbox } from './Lightbox'
import { Sheet } from './ui'

const field = 'w-full min-h-11 rounded-xl border-0 bg-surface-card px-4 py-2.5 text-base text-ink placeholder-mute focus:outline-none focus:ring-2 focus:ring-primary/40 sm:text-sm'
const label = 'mb-1.5 block text-xs font-semibold text-charcoal'

// Records or changes one expense. The receipt photo comes first: that is what's in their
// hand, and a new one is read so the rest is mostly filled in.
export function ExpenseSheet({ expense, date, onSave, onView, onClose }) {
  const { t } = useLang()
  const blank = { date, category: '', description: '', amount: '' }
  const [form, setForm] = useState(expense
    ? { date: expense.date, category: CATEGORIES.includes(expense.category) ? expense.category : 'lain', description: expense.description || '', amount: String(expense.amount) }
    : blank)
  const [photo, setPhoto] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [reading, setReading] = useState('') // busy, done, part (no date) or none (no amount)
  const [zoom, setZoom] = useState(false)
  const typed = useRef(new Set()) // what the person filled in: reading never changes it
  const base = useRef(blank) // what the form starts from, for each receipt
  const latest = useRef(null)
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url) }, [photo])
  useEffect(() => () => { latest.current = null; closeReader() }, [])

  const set = (k) => (e) => { typed.current.add(k); setForm(f => ({ ...f, [k]: e.target.value })) }
  const read = async (file) => {
    latest.current = file
    setReading('busy')
    const fill = (values) => setForm(f => ({ ...f, ...Object.fromEntries(Object.entries(values).filter(([k, v]) => v != null && !typed.current.has(k))) }))
    fill(base.current) // the last photo's figures must not stay under this one
    const found = await readReceipt(file).catch(() => ({}))
    if (latest.current !== file) return // another photo, or already saved
    fill(found)
    setReading(!found.amount ? 'none' : found.date ? 'done' : 'part')
  }
  const pick = (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    setPhoto({ file, url: URL.createObjectURL(file) })
    if (!expense) read(file)
  }

  const submit = async (e) => {
    e.preventDefault()
    const another = e.nativeEvent.submitter?.value === 'another'
    const amount = parseAmount(form.amount)
    if (!(amount > 0)) { setError(t('fin_amount_req')); return }
    setSaving(true); setError('')
    try {
      await onSave({ ...form, description: form.description.trim() || null, amount }, photo?.file)
      if (!another) return onClose()
      // A pile of receipts is often from the same day and shop: keep those two.
      base.current = { ...blank, date: form.date, category: form.category }
      setForm(base.current); setPhoto(null); setReading('')
      typed.current.clear(); latest.current = null
    } catch (ex) { setError(ex.message) }
    setSaving(false)
  }

  const photoButton = (Icon, text, props) => (
    <label className="ui-secondary flex-1 cursor-pointer whitespace-nowrap bg-surface-card focus-within:ring-2 focus-within:ring-primary">
      <Icon className="h-4 w-4" aria-hidden="true" /> {text}
      <input type="file" accept="image/*" className="sr-only" onChange={pick} disabled={saving} {...props} />
    </label>
  )

  return (
    <Sheet title={t(expense ? 'fin_edit_expense' : 'fin_add_expense')} onClose={onClose} footer={<>
      {!expense && <button type="submit" form="expense-form" value="another" disabled={saving} className="ui-secondary flex-1">{t('fin_save_next')}</button>}
      <button type="submit" form="expense-form" disabled={saving} className="ui-primary flex-1">{saving ? t('saving') : t('save')}</button>
    </>}>
      <form id="expense-form" onSubmit={submit} className="space-y-4">
        <div role="group" aria-labelledby="receipt-label">
          <p id="receipt-label" className={label}>{t('fin_receipt')}</p>
          {photo && (
            <button type="button" onClick={() => setZoom(true)} aria-label={t('fin_receipt_view')} className="mb-2 block w-full overflow-hidden rounded-xl bg-surface-card">
              <img src={photo.url} alt="" className="max-h-52 w-full object-contain" />
            </button>
          )}
          {!photo && expense?.receipt_path && (
            <button type="button" onClick={() => onView(expense)} className="ui-secondary mb-2 w-full bg-surface-card text-primary"><Receipt className="h-4 w-4" aria-hidden="true" /> {t('fin_receipt_view')}</button>
          )}
          <div className="flex gap-2">
            {photoButton(Camera, t('wv_take_photo'), { capture: 'environment' })}
            {photoButton(Images, t('wv_from_gallery'))}
          </div>
          <p aria-live="polite" className={reading ? `mt-2 flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm ${['none', 'part'].includes(reading) ? 'bg-amber-50 text-amber-800' : 'bg-primary/10 text-ink'}` : 'mt-1.5 text-xs text-mute'}>
            {reading === 'busy' && <Loader className="mt-0.5 h-4 w-4 flex-shrink-0 animate-spin text-primary" aria-hidden="true" />}
            {t(reading ? `fin_read_${reading}` : 'fin_receipt_sub')}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="expense-amount" className={label}>{t('fin_expense_amount')} (RM)</label>
            <input id="expense-amount" required inputMode="decimal" autoComplete="off" value={form.amount} onChange={set('amount')} placeholder="0.00" className={`${field} font-bold`} />
          </div>
          <div>
            <label htmlFor="expense-date" className={label}>{t('fin_expense_date')}</label>
            <input id="expense-date" type="date" required value={form.date} onChange={set('date')} className={`${field} min-w-0 px-3`} />
          </div>
        </div>
        <div>
          <label htmlFor="expense-category" className={label}>{t('fin_expense_cat')}</label>
          <select id="expense-category" required value={form.category} onChange={set('category')} className={field}>
            <option value="" disabled>{t('fin_cat_pick')}</option>
            {[[true, 'fin_group_cost'], [false, 'fin_group_other']].map(([cost, title]) => (
              <optgroup key={title} label={t(title)}>
                {CATEGORIES.filter(category => isCost({ category }) === cost).map(c => <option key={c} value={c}>{t(`fin_cat_${c}`)}</option>)}
              </optgroup>
            ))}
          </select>
          {!isCost(form) && <p className="mt-1.5 text-xs text-mute">{t(`fin_hint_${form.category}`)}</p>}
        </div>
        <div>
          <label htmlFor="expense-description" className={label}>{t('fin_expense_desc')}</label>
          <input id="expense-description" value={form.description} onChange={set('description')} placeholder={t('fin_expense_desc_ph')} className={field} />
        </div>
        {zoom && photo && <Lightbox src={photo.url} alt={t('fin_receipt')} onClose={() => setZoom(false)} />}
        {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      </form>
    </Sheet>
  )
}
