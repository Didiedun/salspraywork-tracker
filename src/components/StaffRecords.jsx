import { useEffect, useRef, useState } from 'react'
import { Banknote, CalendarClock, Camera, Check, ChevronRight, CircleAlert, CircleCheckBig, Copy, History, Loader, LogOut, Pencil, Phone, Plus, Search, Trash2, UserMinus, UserPlus, UserRoundCheck, Users, X } from 'lucide-react'
import { useLang } from '../context/LanguageContext'
import { useNotify } from '../context/NotifyContext'
import { supabase } from '../lib/supabase'
import { calcEntry } from '../lib/payroll'
import { STAFF_STATUSES, employerShare, endsIn, matchesStaff, missingFields, openLogins, staffPhoto, staffSummary, statusOf, tenure } from '../lib/staff'
import { WhatsAppIcon } from './icons'
import { Sheet, Stat } from './ui'

const BANKS = ['Maybank','CIMB','Public Bank','RHB','Hong Leong','AmBank','Bank Islam','BSN','Agro Bank','Lain-lain']
const money = (v) => `RM ${Number(v || 0).toLocaleString('ms-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const PILL = { permanent: 'pill-green', contract: 'pill-blue', probation: 'pill-purple', left: 'pill-gray' }
const DOT = { permanent: 'tone-green', contract: 'tone-blue', probation: 'tone-purple', left: 'tone-gray' }
const LABEL = {
  staff_no: 'sr_staff_no', name: 'pr_emp_name', position: 'pr_emp_position', phone: 'pr_emp_phone', ic_number: 'pr_emp_ic', basic_salary: 'sr_salary',
  start_date: 'pr_emp_start', contract_end: 'sr_contract_end', last_date: 'sr_last_day', employment_status: 'sr_status', employment_type: 'pr_emp_type',
  bank_name: 'pr_emp_bank', bank_account: 'pr_emp_account', epf_number: 'pr_emp_epf_no', socso_number: 'pr_emp_socso_no', photo: 'sr_photo', status: 'sr_status',
}
const localToday = () => new Date().toLocaleDateString('en-CA') // YYYY-MM-DD in the phone's own time zone

function useStaffText() {
  const { t, lang } = useLang()
  const date = (s) => s ? new Date(s.length === 10 ? `${s}T00:00` : s).toLocaleDateString(lang === 'ms' ? 'ms-MY' : 'en-MY', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
  const worked = (e) => {
    const w = tenure(e.start_date, statusOf(e) === 'left' ? e.last_date : null)
    if (!w) return ''
    return [w.years && t('sr_years', { n: w.years }), (w.months || !w.years) && t('sr_months', { n: w.months })].filter(Boolean).join(' ')
  }
  const ending = (days) => days < 0 ? t('sr_ended_ago', { n: -days }) : days === 0 ? t('sr_ends_today') : t('sr_days_left', { n: days })
  // A value from the change log, in words.
  const shown = (field, v) => v === null || v === undefined || v === '' ? '—'
    : field === 'basic_salary' ? money(v)
    : /_date$|_end$/.test(field) ? date(v)
    : field === 'employment_status' ? t(`sr_s_${v}`)
    : field === 'status' ? t(v === 'inactive' ? 'sr_s_left' : 'sr_active')
    : field === 'employment_type' ? t(v === 'part_time' ? 'pr_emp_part' : 'pr_emp_full')
    : typeof v === 'boolean' ? t(v ? 'sr_on' : 'sr_off') : String(v)
  const label = (field) => LABEL[field] ? t(LABEL[field]) : { is_epf: 'KWSP', is_socso: 'PERKESO', is_eis: 'EIS' }[field] || field
  return { t, date, worked, ending, shown, label }
}

function Avatar({ e, size = 'h-11 w-11 text-base' }) {
  return e.photo
    ? <img src={e.photo} alt="" className={`${size} flex-shrink-0 rounded-full object-cover`} />
    : <span aria-hidden="true" className={`${size} flex flex-shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary`}>{e.name?.[0]?.toUpperCase() || '?'}</span>
}

const StatusPill = ({ e }) => {
  const { t } = useLang()
  return <span className={`pill ${PILL[statusOf(e)]}`}>{t(`sr_s_${statusOf(e)}`)}</span>
}

function RecordPill({ e }) {
  const { t } = useLang()
  const n = missingFields(e).length
  return n ? <span className="pill pill-amber">{t('sr_missing_n', { n })}</span> : <span className="pill pill-green">{t('sr_done')}</span>
}

// ─── One change in the log ───────────────────────────────────────────────────
function ChangeLine({ c, person, showName }) {
  const { t, date, shown, label } = useStaffText()
  const who = !c.changed_by ? t('sr_by_system') : c.changed_by === person?.user_id ? t('sr_by_worker') : t('sr_by_owner')
  return (
    <li className="flex gap-3 px-4 py-3 sm:px-5">
      {showName && person && <Avatar e={person} size="h-9 w-9 text-sm" />}
      <div className="min-w-0 flex-1 text-sm">
        {showName && <p className="font-semibold text-ink">{person?.name || '—'}</p>}
        {c.action === 'added' ? <p className="text-charcoal">{t('sr_added')}</p> : Object.entries(c.changes).map(([field, v]) => (
          <p key={field} className="break-words text-charcoal">
            {label(field)}{'to' in v ? <>: <span className="text-mute">{shown(field, v.from)}</span> → <span className="font-semibold text-ink">{shown(field, v.to)}</span></> : ` ${t('sr_updated')}`}
          </p>
        ))}
        <p className="mt-0.5 text-xs text-mute">{date(c.created_at)}, {new Date(c.created_at).toLocaleTimeString('ms-MY', { hour: 'numeric', minute: '2-digit' })} · {who}</p>
      </div>
    </li>
  )
}

export function ChangeLog({ staff }) {
  const { t } = useLang()
  const { everyone, changes } = staff
  if (!changes?.length) return (
    <div className="ui-empty"><History className="mx-auto mb-3 h-10 w-10 text-ash opacity-40" aria-hidden="true" />
      <p className="font-semibold text-charcoal">{t('sr_log_empty')}</p><p className="mt-1 text-sm text-mute">{t('sr_log_empty_sub')}</p></div>
  )
  return (
    <section className="card overflow-hidden">
      <ul className="divide-y divide-hairline">{changes.map(c => <ChangeLine key={c.id} c={c} showName person={everyone.find(e => e.id === c.employee_id)} />)}</ul>
    </section>
  )
}

// ─── Full record ─────────────────────────────────────────────────────────────
const Group = ({ title, children }) => (
  <section><h3 className="px-1 pb-1.5 text-xs font-semibold text-mute">{title}</h3><div className="card divide-y divide-hairline overflow-hidden">{children}</div></section>
)
const Row = ({ label, value, sub, missing, strong }) => {
  const { t } = useLang()
  return (
    <div className="flex items-baseline justify-between gap-4 px-4 py-2.5 text-sm">
      <span className="min-w-0 text-charcoal">{label}</span>
      {missing ? <span className="font-medium text-amber-700">{t('sr_not_filled')}</span>
        : <span className={`max-w-[70%] flex-shrink-0 break-words text-right text-ink ${strong ? 'font-bold' : 'font-medium'}`}>{value || '—'}{sub && <span className="block text-xs font-normal text-mute">{sub}</span>}</span>}
    </div>
  )
}

function RecordSheet({ e, details, changes, onEdit, onLeave, onReturn, onClose }) {
  const { t, date, worked, ending } = useStaffText()
  const missing = missingFields(e)
  const left = statusOf(e) === 'left'
  const days = endsIn(e)
  const pay = calcEntry(Number(e.basic_salary) || 0, 0, 0, 0, e.is_epf !== false, e.is_socso !== false, e.is_eis !== false)
  const phone = e.phone?.replace(/\D/g, '')
  const wa = phone && `https://wa.me/${phone.startsWith('60') ? phone : `60${phone.replace(/^0/, '')}`}`
  const row = (field, value, sub) => <Row label={t(LABEL[field])} value={value ?? e[field]} sub={sub} missing={!left && missing.includes(field)} />
  const mine = (changes || []).filter(c => c.employee_id === e.id)
  return (
    <Sheet wide title={t('sr_record')} onClose={onClose} footer={<>
      {left
        ? <button type="button" onClick={onReturn} className="ui-secondary flex-1"><UserRoundCheck className="h-4 w-4" aria-hidden="true" /> {t('sr_return')}</button>
        : <button type="button" onClick={onLeave} className="ui-secondary flex-1 text-red-700"><UserMinus className="h-4 w-4" aria-hidden="true" /> {t('sr_leave')}</button>}
      <button type="button" onClick={onEdit} className="ui-primary flex-1"><Pencil className="h-4 w-4" aria-hidden="true" /> {t('edit')}</button>
    </>}>
      <div className="card flex flex-wrap items-center gap-4 p-4 sm:p-5">
        <Avatar e={e} size="h-16 w-16 text-2xl" />
        <div className="min-w-0 flex-1 basis-40">
          <p className="break-words font-display text-xl font-bold leading-tight text-ink">{e.name}</p>
          <p className="mt-0.5 text-sm text-mute">{[e.position, e.staff_no].filter(Boolean).join(' · ') || '—'}</p>
          <div className="mt-2 flex flex-wrap gap-1.5"><StatusPill e={e} />{!left && <RecordPill e={e} />}{e.user_id && <span className="pill pill-gray pill-plain">{t('pr_has_account')}</span>}</div>
        </div>
        {phone && <div className="flex gap-2">
          <a href={`tel:${phone}`} aria-label={t('sr_call')} className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary"><Phone className="h-5 w-5" aria-hidden="true" /></a>
          <a href={wa} target="_blank" rel="noreferrer" aria-label="WhatsApp" className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-badge-success"><WhatsAppIcon className="h-5 w-5" /></a>
        </div>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-4">
          <Group title={t('sr_g_work')}>
            {row('start_date', e.start_date && date(e.start_date), worked(e))}
            {row('employment_type', t(e.employment_type === 'part_time' ? 'pr_emp_part' : 'pr_emp_full'))}
            {details && !left && e.employment_status !== 'permanent' && row('contract_end', e.contract_end && date(e.contract_end), days !== null && ending(days))}
            {left && details && <Row label={t('sr_last_day')} value={date(e.last_date)} />}
          </Group>
          <Group title={t('sr_g_personal')}>{row('ic_number')}{row('phone')}</Group>
          <Group title={t('sr_g_bank')}>{row('bank_name')}{row('bank_account')}</Group>
        </div>
        <div className="space-y-4">
          <Group title={t('sr_g_pay')}>
            <Row label={t('sr_salary')} value={money(e.basic_salary)} missing={!Number(e.basic_salary)} />
            {pay.epf_employee > 0 && <Row label="KWSP" value={`− ${money(pay.epf_employee)}`} />}
            {pay.socso_employee > 0 && <Row label="PERKESO" value={`− ${money(pay.socso_employee)}`} />}
            {pay.eis_employee > 0 && <Row label="EIS" value={`− ${money(pay.eis_employee)}`} />}
            <Row label={t('sr_take_home')} value={money(pay.net_salary)} strong />
          </Group>
          <Group title={t('sr_g_cost')}>
            <Row label={t('sr_employer_share')} value={money(employerShare(e))} />
            <Row label={t('sr_total_cost')} value={money(Number(e.basic_salary) + employerShare(e))} strong />
          </Group>
          <Group title={t('sr_g_numbers')}>
            {e.is_epf !== false ? row('epf_number') : <Row label="KWSP" value={t('sr_off')} />}
            {e.is_socso !== false ? row('socso_number') : <Row label="PERKESO" value={t('sr_off')} />}
          </Group>
        </div>
      </div>
      {mine.length > 0 && <section><h3 className="px-1 pb-1.5 text-xs font-semibold text-mute">{t('sr_tab_log')}</h3>
        <ul className="card divide-y divide-hairline overflow-hidden">{mine.slice(0, 10).map(c => <ChangeLine key={c.id} c={c} person={e} />)}</ul></section>}
    </Sheet>
  )
}

// ─── Add / edit form ─────────────────────────────────────────────────────────
const TEXT = ['name', 'staff_no', 'position', 'phone', 'ic_number', 'bank_name', 'bank_account', 'epf_number', 'socso_number', 'start_date', 'contract_end']
const NEW_COLUMNS = ['staff_no', 'employment_status', 'contract_end', 'photo']

function StaffForm({ initial, details, onSave, onClose }) {
  const { t } = useLang()
  const [form, setForm] = useState(() => ({
    ...Object.fromEntries(TEXT.map(k => [k, initial?.[k] ?? ''])),
    basic_salary: Number(initial?.basic_salary) || '', employment_type: initial?.employment_type || 'full_time',
    employment_status: initial?.employment_status || 'permanent', photo: initial?.photo || null,
    is_epf: initial?.is_epf !== false, is_socso: initial?.is_socso !== false, is_eis: initial?.is_eis !== false,
  }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const file = useRef(null)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const salary = Number(form.basic_salary) || 0
  const pay = calcEntry(salary, 0, 0, 0, form.is_epf, form.is_socso, form.is_eis)

  const pickPhoto = async (ev) => {
    const f = ev.target.files?.[0]; ev.target.value = ''
    if (!f) return
    try { set('photo', await staffPhoto(f)); setError('') } catch { setError(t('sr_photo_bad')) }
  }
  const save = async (ev) => {
    ev.preventDefault()
    if (!form.name.trim()) return setError(t('pr_emp_name_req'))
    if (salary <= 0) return setError(t('pr_emp_salary_req'))
    const ends = form.employment_status !== 'permanent'
    if (ends && form.contract_end && form.start_date && form.contract_end < form.start_date) return setError(t('sr_end_before_start'))
    const row = {
      ...Object.fromEntries(TEXT.map(k => [k, form[k].trim() || null])),
      basic_salary: salary, employment_type: form.employment_type, employment_status: form.employment_status, photo: form.photo,
      contract_end: ends ? form.contract_end || null : null, is_epf: form.is_epf, is_socso: form.is_socso, is_eis: form.is_eis,
    }
    if (!details) NEW_COLUMNS.forEach(k => delete row[k])
    setSaving(true); setError('')
    try { await onSave(row); onClose() } catch (e) { setError(e.message); setSaving(false) }
  }

  const input = 'w-full min-h-11 rounded-xl border-0 bg-canvas px-3.5 text-sm text-ink placeholder-ash focus:outline-none focus:ring-2 focus:ring-primary/40'
  const field = (k, props = {}) => (
    <div className={props.full ? 'sm:col-span-2' : ''}>
      <label htmlFor={`sr-${k}`} className="mb-1 block text-xs font-medium text-charcoal">{props.label || t(LABEL[k])}{props.req && ' *'}</label>
      <input id={`sr-${k}`} value={form[k]} onChange={e => set(k, e.target.value)} type={props.type || 'text'} inputMode={props.mode} placeholder={props.ph} step={props.step} min={props.min} className={input} />
    </div>
  )
  const choose = (k, options, label) => (
    <div className="sm:col-span-2">
      <p className="mb-1 text-xs font-medium text-charcoal">{label}</p>
      <div className="segmented w-full" role="group" aria-label={label}>
        {options.map(([v, text]) => <button key={v} type="button" aria-pressed={form[k] === v} onClick={() => set(k, v)} className={`segmented-item px-2 ${form[k] === v ? 'segmented-item-on' : ''}`}>{text}</button>)}
      </div>
    </div>
  )
  const box = (title, children) => <section><h3 className="px-1 pb-1.5 text-xs font-semibold text-mute">{title}</h3><div className="card grid gap-3 p-4 sm:grid-cols-2">{children}</div></section>

  return (
    <Sheet wide title={initial ? t('pr_edit_emp') : t('pr_add_emp')} onClose={onClose} footer={<>
      <button type="button" onClick={onClose} className="ui-secondary flex-1">{t('cancel')}</button>
      <button type="submit" form="staff-form" disabled={saving} className="ui-primary flex-1">{saving && <Loader className="h-4 w-4 animate-spin" aria-hidden="true" />}{saving ? t('saving') : t('save')}</button>
    </>}>
      <form id="staff-form" onSubmit={save} noValidate className="space-y-4">
        {details && <div className="card flex items-center gap-4 p-4">
          <Avatar e={form} size="h-16 w-16 text-2xl" />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => file.current?.click()} className="ui-secondary"><Camera className="h-4 w-4" aria-hidden="true" /> {t(form.photo ? 'sr_photo_change' : 'sr_photo_add')}</button>
            {form.photo && <button type="button" onClick={() => set('photo', null)} className="ui-secondary" aria-label={t('sr_photo_remove')}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>}
            <input ref={file} type="file" accept="image/*" className="hidden" onChange={pickPhoto} />
          </div>
        </div>}
        {box(t('sr_g_personal'), <>
          {field('name', { full: true, req: true, ph: t('pr_emp_name_ph') })}
          {field('ic_number', { mode: 'numeric', ph: '901231-01-1234' })}{field('phone', { type: 'tel', ph: '012-3456789' })}
        </>)}
        {box(t('sr_g_work'), <>
          {field('position', { ph: t('pr_emp_position_ph'), full: !details })}{details && field('staff_no', { ph: '001' })}
          {details && choose('employment_status', ['permanent', 'contract', 'probation'].map(s => [s, t(`sr_s_${s}`)]), t('sr_status'))}
          {choose('employment_type', [['full_time', t('pr_emp_full')], ['part_time', t('pr_emp_part')]], t('pr_emp_type'))}
          {field('start_date', { type: 'date' })}
          {details && form.employment_status !== 'permanent' && field('contract_end', { type: 'date', label: t(form.employment_status === 'probation' ? 'sr_probation_end' : 'sr_contract_end') })}
        </>)}
        {box(t('sr_g_pay'), <>
          {field('basic_salary', { type: 'number', step: '0.01', min: '0', mode: 'decimal', req: true, ph: '1500.00', label: t('pr_emp_salary'), full: true })}
          <div className="divide-y divide-hairline sm:col-span-2">
            {[['is_epf', 'KWSP / EPF', pay.epf_employee], ['is_socso', 'PERKESO / SOCSO', pay.socso_employee], ['is_eis', 'EIS / SIP', pay.eis_employee]].map(([k, label, amount]) => (
              <label key={k} className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm text-ink">
                <span>{label}{salary > 0 && form[k] && <span className="ml-2 text-xs text-mute">− {money(amount)}</span>}</span>
                <span className="relative flex-shrink-0">
                  <input type="checkbox" className="peer sr-only" checked={form[k]} onChange={e => set(k, e.target.checked)} />
                  <span aria-hidden="true" className="block h-7 w-12 rounded-full bg-stone transition-colors peer-checked:bg-[#30B357] peer-focus-visible:ring-2 peer-focus-visible:ring-primary" />
                  <span aria-hidden="true" className="absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow-thumb transition-transform peer-checked:translate-x-5" />
                </span>
              </label>
            ))}
          </div>
          {salary > 0 && <div className="space-y-1 rounded-xl bg-canvas p-3.5 text-sm sm:col-span-2">
            <p className="flex justify-between font-semibold text-ink"><span>{t('sr_take_home')}</span><span>{money(pay.net_salary)}</span></p>
            <p className="flex justify-between text-charcoal"><span>{t('sr_total_cost')}</span><span>{money(salary + employerShare({ ...form, basic_salary: salary }))}</span></p>
            <p className="pt-1 text-xs leading-relaxed text-mute">{t('pr_preview_note')}</p>
          </div>}
        </>)}
        {box(t('sr_g_bank'), <>
          <div>
            <label htmlFor="sr-bank" className="mb-1 block text-xs font-medium text-charcoal">{t('pr_emp_bank')}</label>
            <select id="sr-bank" value={form.bank_name} onChange={e => set('bank_name', e.target.value)} className={input}>
              <option value="">{t('pr_emp_bank_ph')}</option>
              {[...new Set([...BANKS, form.bank_name].filter(Boolean))].map(b => <option key={b}>{b}</option>)}
            </select>
          </div>
          {field('bank_account', { mode: 'numeric' })}{form.is_epf && field('epf_number', { mode: 'numeric' })}{form.is_socso && field('socso_number')}
        </>)}
        {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      </form>
    </Sheet>
  )
}

function LeaveSheet({ e, details, hasLogin, onSave, onClose }) {
  const { t } = useLang()
  const [date, setDate] = useState(localToday)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const save = async () => {
    setSaving(true)
    try { await onSave({ status: 'inactive', ...(details && { last_date: date || localToday() }) }); onClose() } catch (err) { setError(err.message); setSaving(false) }
  }
  return (
    <Sheet title={t('sr_leave_title', { name: e.name })} onClose={onClose} footer={<>
      <button type="button" onClick={onClose} className="ui-secondary flex-1">{t('cancel')}</button>
      <button type="button" onClick={save} disabled={saving} className="ui-danger flex-1">{t('sr_leave')}</button>
    </>}>
      <div className="card space-y-3 p-4">
        <p className="text-sm leading-relaxed text-charcoal">{t('sr_leave_msg')}</p>
        {hasLogin && <p className="text-sm font-medium leading-relaxed text-ink">{t('sr_leave_login')}</p>}
        {details && <div><label htmlFor="sr-last" className="mb-1 block text-xs font-medium text-charcoal">{t('sr_last_day')}</label>
          <input id="sr-last" type="date" value={date} min={e.start_date || undefined} onChange={ev => setDate(ev.target.value)} className="min-h-11 w-full rounded-xl bg-canvas px-3.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/40" /></div>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </div>
    </Sheet>
  )
}

// ─── Invite codes ────────────────────────────────────────────────────────────
function InviteSheet({ workshopId, onClose }) {
  const { t } = useLang()
  const { toast } = useNotify()
  const [invites, setInvites] = useState([])
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(null)
  useEffect(() => {
    supabase.from('workshop_invites').select('*').eq('workshop_id', workshopId).is('used_at', null).order('created_at', { ascending: false })
      .then(({ data }) => setInvites(data || []))
  }, [workshopId])
  const generate = async () => {
    setBusy(true)
    const code = Math.random().toString(36).slice(2, 8).toUpperCase()
    const { data, error } = await supabase.from('workshop_invites')
      .insert([{ workshop_id: workshopId, code, role: 'worker', expires_at: new Date(Date.now() + 7 * 86400000).toISOString() }]).select().single()
    if (error) toast.error(error.message); else setInvites(prev => [data, ...prev])
    setBusy(false)
  }
  const revoke = async (id) => {
    const { error } = await supabase.from('workshop_invites').delete().eq('id', id)
    if (error) toast.error(error.message); else setInvites(prev => prev.filter(i => i.id !== id))
  }
  const copy = async (code) => { await navigator.clipboard.writeText(code); setCopied(code); setTimeout(() => setCopied(null), 2000) }
  return (
    <Sheet title={t('sr_invite')} onClose={onClose}>
      <div className="card space-y-4 p-4">
        <p className="text-sm leading-relaxed text-charcoal">{t('pr_invite_how')}</p>
        <button type="button" onClick={generate} disabled={busy} className="ui-primary w-full">{busy ? <Loader className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />} {t(busy ? 'wk_generating' : 'wk_gen_invite')}</button>
      </div>
      {invites.length > 0 && <ul className="card divide-y divide-hairline">
        {invites.map(inv => <li key={inv.id} className="flex items-center gap-2 px-4 py-2.5">
          <div className="min-w-0 flex-1"><p className="font-mono text-lg font-bold tracking-widest text-ink">{inv.code}</p>
            {inv.expires_at && <p className="text-xs text-mute">{t('wk_expires')} {new Date(inv.expires_at).toLocaleDateString('ms-MY')}</p>}</div>
          <button type="button" onClick={() => copy(inv.code)} className="ui-secondary">{copied === inv.code ? <Check className="h-4 w-4 text-badge-success" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />} {t(copied === inv.code ? 'copied' : 'copy')}</button>
          <button type="button" aria-label={t('delete')} onClick={() => revoke(inv.id)} className="flex h-11 w-11 items-center justify-center rounded-full text-mute hover:bg-red-50 hover:text-red-700"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
        </li>)}
      </ul>}
    </Sheet>
  )
}

// ─── The page's staff tab ────────────────────────────────────────────────────
export function StaffTab({ workshopId, staff, sheet, setSheet }) {
  const { t, date, worked, ending } = useStaffText()
  const { toast, confirm } = useNotify()
  const { everyone, changes, addEmployee, updateEmployee } = staff
  const details = changes !== null
  const [members, setMembers] = useState([])
  const [adding, setAdding] = useState(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all') // a status, 'all', 'incomplete' or 'ending'

  useEffect(() => {
    if (!workshopId) return
    supabase.from('workshop_members').select('user_id, name, role').eq('workshop_id', workshopId).eq('role', 'worker').then(({ data }) => setMembers(data || []))
  }, [workshopId])

  const sum = staffSummary(everyone)
  const unlinked = members.filter(m => !everyone.some(e => e.user_id === m.user_id))
  const endingIds = new Set(sum.ending.map(x => x.e.id))
  const test = { all: () => true, incomplete: e => statusOf(e) !== 'left' && missingFields(e).length > 0, ending: e => endingIds.has(e.id) }
  const inFilter = (key) => test[key] || (e => statusOf(e) === key)
  const list = everyone.filter(e => inFilter(filter)(e) && matchesStaff(e, query))
  const person = sheet?.id && everyone.find(e => e.id === sheet.id)
  const close = () => setSheet(null)
  const toggle = (key) => setFilter(f => f === key ? 'all' : key)

  const addMember = async (m) => {
    setAdding(m.user_id)
    try {
      const e = await addEmployee({ name: m.name || t('wk_no_name'), user_id: m.user_id, basic_salary: 0, is_epf: true, is_socso: true, is_eis: true, employment_type: 'full_time', status: 'active' })
      setSheet({ type: 'edit', id: e.id }) // pay and details come next
    } catch (err) { toast.error(err.message) } finally { setAdding(null) }
  }
  const comeBack = async (e) => {
    try { await updateEmployee(e.id, { status: 'active', ...(details && { last_date: null }) }); toast.success(t('sr_returned', { name: e.name })) } catch (err) { toast.error(err.message) }
  }
  // The database lets a login in only while its row here exists, so removing the row shuts it out at once.
  const closeLogin = async (userId, name) => {
    const { data, error } = await supabase.from('workshop_members').delete()
      .eq('workshop_id', workshopId).eq('user_id', userId).eq('role', 'worker').select('user_id')
    if (error || (!data.length && members.some(m => m.user_id === userId))) { toast.error(t('sr_close_fail', { name })); return }
    setMembers(prev => prev.filter(m => m.user_id !== userId))
    if (data.length) toast.success(t('sr_closed', { name }))
  }
  const leave = async (e, row) => {
    await updateEmployee(e.id, row)
    if (e.user_id && !everyone.some(x => x.id !== e.id && x.user_id === e.user_id && statusOf(x) !== 'left')) await closeLogin(e.user_id, e.name)
  }
  const askClose = async (userId, name) => {
    if (await confirm({ title: t('sr_close_ask', { name }), message: t('sr_close_msg'), confirmLabel: t('sr_close'), tone: 'danger' })) await closeLogin(userId, name)
  }
  const stillOpen = openLogins(everyone, members)
  const COLS = 'lg:grid-cols-[minmax(0,2.1fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.1fr)_auto_1rem]'

  return (
    <>
      {stillOpen.length > 0 && <section aria-labelledby="sr-open" className="card overflow-hidden">
        <div className="flex items-start gap-3 px-4 pb-2 pt-4 sm:px-5">
          <span className="app-icon tone-red h-9 w-9 flex-shrink-0"><LogOut className="h-5 w-5" aria-hidden="true" /></span>
          <div className="min-w-0"><h2 id="sr-open" className="font-semibold text-ink">{t('sr_open_title')}</h2><p className="mt-0.5 text-sm text-mute">{t('sr_open_sub')}</p></div>
        </div>
        <ul className="divide-y divide-hairline">{stillOpen.map(({ user_id, people }) => {
          const name = people.map(e => e.name).join(', ')
          return <li key={user_id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
            <p className="min-w-0 flex-1 break-words text-sm font-semibold text-ink">{name}</p>
            <button type="button" onClick={() => askClose(user_id, name)} className="ui-secondary">{t('sr_close')}</button>
          </li>
        })}</ul>
      </section>}

      <section data-tour="staff-stats" aria-label={t('pr_title')} className={`grid grid-cols-2 gap-3 sm:gap-4 ${details ? 'lg:grid-cols-[1fr_1fr_1fr_1.5fr]' : 'lg:grid-cols-[1fr_1fr_1.5fr]'}`}>
        <Stat icon={Users} tone="teal" label={t('sr_active_staff')} value={sum.active} className={details ? 'col-span-2 lg:col-span-1' : ''} />
        <Stat icon={sum.incomplete ? CircleAlert : CircleCheckBig} tone={sum.incomplete ? 'orange' : 'green'} label={t('sr_incomplete')} value={sum.incomplete}
          sub={sum.incomplete ? t('sr_incomplete_sub') : t('sr_all_done')} active={filter === 'incomplete'} onClick={() => toggle('incomplete')} />
        {details && <Stat icon={CalendarClock} tone="blue" label={t('sr_ending')} value={sum.ending.length}
          sub={sum.ending[0] ? `${sum.ending[0].e.name.split(' ')[0]}, ${date(sum.ending[0].e.contract_end)}` : t('sr_none')} active={filter === 'ending'} onClick={() => toggle('ending')} />}
        <div className="stat col-span-2 lg:col-span-1">
          <span className="flex w-full items-start justify-between gap-2"><span className="stat-label">{t('sr_monthly_cost')}</span><span className="app-icon tone-green h-7 w-7"><Banknote className="h-4 w-4" aria-hidden="true" /></span></span>
          <dl className="mt-2 w-full text-sm">
            <div className="flex justify-between gap-3 text-charcoal"><dt>{t('sr_total_salary')}</dt><dd className="font-medium text-ink">{money(sum.salary)}</dd></div>
            <div className="mt-1 flex justify-between gap-3 text-charcoal"><dt>{t('sr_employer_share')}</dt><dd className="font-medium text-ink">{money(sum.share)}</dd></div>
            <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-hairline pt-2 font-bold text-ink"><dt>{t('sr_total')}</dt><dd className="text-lg">{money(sum.total)}</dd></div>
          </dl>
        </div>
      </section>

      {unlinked.length > 0 && <section className="card overflow-hidden">
        <div className="px-4 pb-1 pt-4 sm:px-5"><h2 className="font-semibold text-ink">{t('pr_unlinked_title')}</h2><p className="mt-0.5 text-sm text-mute">{t('pr_unlinked_sub')}</p></div>
        <ul className="divide-y divide-hairline">{unlinked.map(m => <li key={m.user_id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
          <Avatar e={{ name: m.name }} size="h-9 w-9 text-sm" /><p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{m.name || t('wk_no_name')}</p>
          <button type="button" onClick={() => addMember(m)} disabled={!!adding} className="ui-secondary">{adding === m.user_id ? <Loader className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />} {t('sr_add')}</button>
        </li>)}</ul>
      </section>}

      {everyone.length === 0 ? (
        <div className="ui-empty"><Users className="mx-auto mb-3 h-10 w-10 text-ash opacity-40" aria-hidden="true" />
          <p className="font-semibold text-charcoal">{t('pr_no_emp')}</p><p className="mt-1 text-sm text-mute">{t('pr_no_emp_sub')}</p>
          <button type="button" onClick={() => setSheet({ type: 'add' })} className="ui-primary mt-5"><Plus className="h-4 w-4" aria-hidden="true" /> {t('pr_add_emp')}</button></div>
      ) : (
        <section aria-label={t('pr_tab_emp')} className="card overflow-hidden">
          <div className="space-y-3 p-4 sm:p-5">
            <div className="relative lg:max-w-xl">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ash" aria-hidden="true" />
              <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={t('sr_search')} aria-label={t('sr_search')} enterKeyHint="search" className="search" />
              {query && <button type="button" onClick={() => setQuery('')} aria-label={t('dash_search_clear')} className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-mute"><X className="h-4 w-4" /></button>}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div data-tour="staff-filter" className="chip-row" role="group" aria-label={t('sr_status')}>
                {['all', ...(details ? STAFF_STATUSES : ['left'])].map(key => (
                  <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} data-dot={DOT[key] && ''} className={`chip ${DOT[key] || ''} ${filter === key ? 'chip-on' : ''}`}>
                    {t(key === 'all' ? 'dash_chip_all' : `sr_s_${key}`)} <span className="chip-count">{everyone.filter(inFilter(key)).length}</span>
                  </button>
                ))}
              </div>
              <p className="text-xs text-mute" role="status">{t('sr_of', { n: list.length, total: everyone.length })}</p>
            </div>
          </div>

          <div aria-hidden="true" className={`hidden items-center gap-4 border-t border-hairline px-5 py-3 text-xs font-semibold text-mute lg:grid ${COLS}`}>
            <span>{t('sr_c_name')}</span><span>{t('sr_status')}</span><span className="text-right">{t('sr_salary')}</span><span className="text-right">{t('sr_c_share')}</span><span>{t('sr_c_joined')}</span><span className="w-28">{t('sr_c_record')}</span><span />
          </div>
          <ul className="divide-y divide-hairline border-t border-hairline">
            {list.map(e => {
              const left = statusOf(e) === 'left', days = endsIn(e)
              const note = left ? e.last_date && date(e.last_date) : days !== null && `${date(e.contract_end)} · ${ending(days)}`
              return (
                <li key={e.id}>
                  <button type="button" data-tour="staff-row" onClick={() => setSheet({ type: 'view', id: e.id })}
                    className={`grid w-full grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-3 gap-y-2 px-4 py-3.5 text-left text-sm transition-colors hover:bg-canvas/70 sm:px-5 lg:gap-4 ${COLS}`}>
                    <span className="flex min-w-0 items-center gap-3">
                      <Avatar e={e} />
                      <span className="min-w-0">
                        <span className={`block break-words font-semibold lg:truncate ${left ? 'text-mute' : 'text-ink'}`}>{e.name}</span>
                        <span className="block truncate text-xs text-mute">{[e.position, e.staff_no].filter(Boolean).join(' · ') || t('sr_no_position')}</span>
                      </span>
                    </span>
                    <span className="order-3 col-span-3 flex flex-wrap items-center gap-x-2 gap-y-1 pl-14 lg:order-none lg:col-span-1 lg:block lg:pl-0">
                      <StatusPill e={e} />
                      {note && <span className={`text-xs lg:mt-1 lg:block ${days !== null && days <= 14 ? 'font-semibold text-red-700' : 'text-mute'}`}>{note}</span>}
                      {!left && missingFields(e).length > 0 && <span className="lg:hidden"><RecordPill e={e} /></span>}
                    </span>
                    <span className={`whitespace-nowrap text-right font-semibold ${Number(e.basic_salary) ? 'text-ink' : 'text-amber-700'}`}>{Number(e.basic_salary) ? money(e.basic_salary) : t('sr_not_filled')}</span>
                    <span className="hidden whitespace-nowrap text-right text-charcoal lg:block">{money(employerShare(e))}</span>
                    <span className="hidden lg:block"><span className="block text-ink">{date(e.start_date)}</span><span className="block text-xs text-mute">{worked(e)}</span></span>
                    <span className="hidden w-28 lg:block">{!left && <RecordPill e={e} />}</span>
                    <ChevronRight className="h-4 w-4 text-stone" aria-hidden="true" />
                  </button>
                </li>
              )
            })}
          </ul>
          {list.length === 0 && <div className="px-5 pb-10 pt-6 text-center"><p className="font-semibold text-charcoal">{t('ui_no_results')}</p>
            <button type="button" onClick={() => { setQuery(''); setFilter('all') }} className="ui-secondary mt-4">{t('ui_clear')}</button></div>}
        </section>
      )}

      {sheet?.type === 'invite' && <InviteSheet workshopId={workshopId} onClose={close} />}
      {sheet?.type === 'add' && <StaffForm details={details} onSave={addEmployee} onClose={close} />}
      {person && sheet.type === 'view' && <RecordSheet key={person.id} e={person} details={details} changes={changes} onClose={close}
        onEdit={() => setSheet({ type: 'edit', id: person.id })} onLeave={() => setSheet({ type: 'leave', id: person.id })} onReturn={() => comeBack(person)} />}
      {person && sheet.type === 'edit' && <StaffForm key={person.id} initial={person} details={details} onSave={row => updateEmployee(person.id, row)} onClose={() => setSheet({ type: 'view', id: person.id })} />}
      {person && sheet.type === 'leave' && <LeaveSheet e={person} details={details} onSave={row => leave(person, row)}
        hasLogin={openLogins(everyone.map(x => x.id === person.id ? { ...x, status: 'inactive' } : x), members).some(l => l.user_id === person.user_id)} onClose={() => setSheet({ type: 'view', id: person.id })} />}
    </>
  )
}

export const StaffActions = ({ setSheet }) => {
  const { t } = useLang()
  return <>
    <button type="button" data-tour="staff-invite" onClick={() => setSheet({ type: 'invite' })} className="ui-secondary"><UserPlus className="h-4 w-4" aria-hidden="true" /> {t('sr_invite')}</button>
    <button type="button" data-tour="staff-add" onClick={() => setSheet({ type: 'add' })} className="ui-primary"><Plus className="h-4 w-4" aria-hidden="true" /> {t('sr_add')}</button>
  </>
}
