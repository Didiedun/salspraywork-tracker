import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { useLang } from '../context/LanguageContext'
import { useNotify } from '../context/NotifyContext'
import { PageHeader } from './PageHeader'
import { useEmployees } from '../hooks/useEmployees'
import { usePayroll } from '../hooks/usePayroll'
import { ChangeLog, StaffActions, StaffTab } from './StaffRecords'
import { PayslipModal } from './PayslipModal'
import { EAFormModal } from './EAFormModal'
import { Plus, Pencil, Save, X, Loader, ChevronLeft, ChevronRight, Printer, Download, Lock, RotateCcw, FileText } from 'lucide-react'

// ─── helpers ─────────────────────────────────────────────────────────────────
const fmt = (v) => `RM ${Number(v || 0).toFixed(2)}`
const fmtCompact = (v) => Number(v || 0).toFixed(2)

const MONTH_MS = ['Jan','Feb','Mac','Apr','Mei','Jun','Jul','Ogs','Sep','Okt','Nov','Dis']
const MONTH_EN = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']

const SQL = `-- Run once in Supabase SQL Editor

CREATE TABLE IF NOT EXISTS employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id uuid REFERENCES workshops(id) ON DELETE CASCADE,
  user_id text,
  name text NOT NULL,
  ic_number text,
  phone text,
  position text,
  basic_salary numeric(10,2) NOT NULL DEFAULT 0,
  epf_number text,
  socso_number text,
  bank_name text,
  bank_account text,
  is_epf boolean DEFAULT true,
  is_socso boolean DEFAULT true,
  is_eis boolean DEFAULT true,
  employment_type text DEFAULT 'full_time',
  start_date date,
  status text DEFAULT 'active',
  created_at timestamptz DEFAULT now()
);
ALTER TABLE employees ADD COLUMN IF NOT EXISTS user_id text;
ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owners_manage_employees" ON employees
  FOR ALL USING (workshop_id IN (SELECT id FROM workshops WHERE owner_id = auth.uid()));
DO $$ BEGIN
  CREATE POLICY "workers_self_profile" ON employees
    FOR ALL USING (user_id = auth.uid()::text);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS payroll_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id uuid REFERENCES workshops(id) ON DELETE CASCADE,
  year int NOT NULL,
  month int NOT NULL,
  status text DEFAULT 'draft',
  notes text,
  created_at timestamptz DEFAULT now(),
  UNIQUE(workshop_id, year, month)
);
ALTER TABLE payroll_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owners_manage_payroll_runs" ON payroll_runs
  FOR ALL USING (workshop_id IN (SELECT id FROM workshops WHERE owner_id = auth.uid()));

CREATE TABLE IF NOT EXISTS payroll_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payroll_run_id uuid REFERENCES payroll_runs(id) ON DELETE CASCADE,
  employee_id uuid REFERENCES employees(id) ON DELETE CASCADE,
  basic_salary numeric(10,2) DEFAULT 0,
  allowances numeric(10,2) DEFAULT 0,
  pcb numeric(10,2) DEFAULT 0,
  other_deductions numeric(10,2) DEFAULT 0,
  gross_salary numeric(10,2) DEFAULT 0,
  epf_employee numeric(10,2) DEFAULT 0,
  epf_employer numeric(10,2) DEFAULT 0,
  socso_employee numeric(10,2) DEFAULT 0,
  socso_employer numeric(10,2) DEFAULT 0,
  eis_employee numeric(10,2) DEFAULT 0,
  eis_employer numeric(10,2) DEFAULT 0,
  net_salary numeric(10,2) DEFAULT 0,
  created_at timestamptz DEFAULT now()
);
ALTER TABLE payroll_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owners_manage_payroll_entries" ON payroll_entries
  FOR ALL USING (payroll_run_id IN (SELECT id FROM payroll_runs WHERE workshop_id IN (SELECT id FROM workshops WHERE owner_id = auth.uid())));`

// ─── Payroll tab ──────────────────────────────────────────────────────────────
function PayrollTab({ workshopId, staff }) {
  const { t, lang } = useLang()
  const { toast, confirm } = useNotify()
  const { workshop } = useApp()
  const months = lang === 'ms' ? MONTH_MS : MONTH_EN

  const now = new Date()
  const [year,  setYear]  = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)

  const { employees } = staff
  const { run, entries, loading: runLoading, processRun, updateEntry, finaliseRun, deleteRun } = usePayroll(workshopId, year, month)

  const [processing,  setProcessing]  = useState(false)
  const [finalising,  setFinalising]  = useState(false)
  const [payslip,     setPayslip]     = useState(null)
  const [showEA,      setShowEA]      = useState(false)
  const [editingId,   setEditingId]   = useState(null)
  const [editVals,    setEditVals]    = useState({})
  const [savingEntry, setSavingEntry] = useState(false)

  const prevMonth = () => {
    if (month === 1) { setYear(y => y - 1); setMonth(12) } else setMonth(m => m - 1)
  }
  const nextMonth = () => {
    const nextY = month === 12 ? year + 1 : year
    const nextM = month === 12 ? 1 : month + 1
    if (nextY > now.getFullYear() || (nextY === now.getFullYear() && nextM > now.getMonth() + 1)) return
    setYear(nextY); setMonth(nextM)
  }

  const handleProcess = async () => {
    if (employees.length === 0) { toast.info(t('pr_add_emp_first')); return }
    setProcessing(true)
    try { await processRun(employees) } catch (e) { toast.error(e.message) }
    finally { setProcessing(false) }
  }

  const startEdit = (entry) => {
    setEditingId(entry.id)
    setEditVals({ allowances: entry.allowances, pcb: entry.pcb, other_deductions: entry.other_deductions })
  }

  const saveEdit = async (entryId) => {
    setSavingEntry(true)
    try {
      await updateEntry(entryId, {
        allowances: Number(editVals.allowances) || 0,
        pcb: Number(editVals.pcb) || 0,
        other_deductions: Number(editVals.other_deductions) || 0,
      })
      setEditingId(null)
    } catch (e) { toast.error(e.message) }
    finally { setSavingEntry(false) }
  }

  const handleFinalise = async () => {
    if (!(await confirm({ title: t('pr_finalise_title'), message: t('pr_finalise_msg'), confirmLabel: t('pr_finalise') }))) return
    setFinalising(true)
    try { await finaliseRun() } catch (e) { toast.error(e.message) }
    finally { setFinalising(false) }
  }

  const exportKWSP = () => {
    const header = ['No', 'Nama Pekerja', 'No IC', 'No KWSP', 'Gaji Kasar', 'Caruman Pekerja (11%)', 'Caruman Majikan', 'Jumlah']
    const rows = entries.map((e, i) => [
      i + 1,
      e.employee.name,
      e.employee.ic_number || '',
      e.employee.epf_number || '',
      fmtCompact(e.gross_salary),
      fmtCompact(e.epf_employee),
      fmtCompact(e.epf_employer),
      fmtCompact(Number(e.epf_employee) + Number(e.epf_employer)),
    ])
    const total = ['', 'JUMLAH', '', '',
      fmtCompact(entries.reduce((s, e) => s + Number(e.gross_salary), 0)),
      fmtCompact(entries.reduce((s, e) => s + Number(e.epf_employee), 0)),
      fmtCompact(entries.reduce((s, e) => s + Number(e.epf_employer), 0)),
      fmtCompact(entries.reduce((s, e) => s + Number(e.epf_employee) + Number(e.epf_employer), 0)),
    ]
    const csv = [header, ...rows, total].map(r => r.join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' }))
    a.download = `KWSP_${year}_${String(month).padStart(2, '0')}_${workshop?.name || 'bengkel'}.csv`
    a.click()
  }

  const exportPERKESO = () => {
    const header = ['No', 'Nama Pekerja', 'No IC', 'No PERKESO', 'Gaji Boleh Insurans', 'Caruman Pekerja (0.5%)', 'Caruman Majikan (1.75%)', 'EIS Pekerja (0.2%)', 'EIS Majikan (0.2%)']
    const rows = entries.map((e, i) => [
      i + 1,
      e.employee.name,
      e.employee.ic_number || '',
      e.employee.socso_number || '',
      fmtCompact(Math.min(Number(e.gross_salary), 6000)),
      fmtCompact(e.socso_employee),
      fmtCompact(e.socso_employer),
      fmtCompact(e.eis_employee),
      fmtCompact(e.eis_employer),
    ])
    const csv = [header, ...rows].map(r => r.join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' }))
    a.download = `PERKESO_${year}_${String(month).padStart(2, '0')}_${workshop?.name || 'bengkel'}.csv`
    a.click()
  }

  const loading = runLoading

  const isFinal = run?.status === 'final'
  const totalGross = entries.reduce((s, e) => s + Number(e.gross_salary), 0)
  const totalNet   = entries.reduce((s, e) => s + Number(e.net_salary), 0)
  const totalEPF   = entries.reduce((s, e) => s + Number(e.epf_employee) + Number(e.epf_employer), 0)
  const totalSOCSO = entries.reduce((s, e) => s + Number(e.socso_employee) + Number(e.socso_employer), 0)
  const totalEIS   = entries.reduce((s, e) => s + Number(e.eis_employee) + Number(e.eis_employer), 0)

  return (
    <div className="space-y-4">
      {/* Month selector */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-3 sm:gap-x-3">
        <button aria-label={t('ui_prev')} onClick={prevMonth} className="w-10 h-10 flex items-center justify-center rounded-full border border-hairline hover:bg-canvas transition-colors">
          <ChevronLeft className="w-4 h-4 text-charcoal" />
        </button>
        <p aria-live="polite" className="font-display font-bold text-ink text-lg min-w-[7.5rem] sm:min-w-[140px] text-center">
          {months[month - 1]} {year}
        </p>
        <button aria-label={t('ui_next')} onClick={nextMonth}
          className="w-10 h-10 flex items-center justify-center rounded-full border border-hairline hover:bg-canvas transition-colors disabled:opacity-30"
          disabled={year === now.getFullYear() && month === now.getMonth() + 1}>
          <ChevronRight className="w-4 h-4 text-charcoal" />
        </button>
        {isFinal && <span className="text-xs bg-badge-success/10 text-badge-success font-bold px-2.5 py-1 rounded-full">{t('pr_finalised')}</span>}
        <button onClick={() => setShowEA(true)}
          className="ml-auto flex min-h-10 items-center gap-1.5 whitespace-nowrap text-xs font-semibold bg-surface-card border border-hairline text-charcoal px-3.5 py-2 rounded-full hover:bg-canvas transition-colors">
          <FileText className="w-3.5 h-3.5" /> {t('pr_ea_btn')} {year}
        </button>
      </div>

      {loading ? (
        <div className="py-12 text-center"><Loader className="w-5 h-5 animate-spin text-mute mx-auto" /></div>
      ) : !run ? (
        <div className="card p-10 text-center space-y-4">
          <p className="text-charcoal font-semibold">{t('pr_no_run')}</p>
          <p className="text-mute text-sm">{t('pr_no_run_sub', { n: employees.length })}</p>
          <button onClick={handleProcess} disabled={processing || employees.length === 0}
            className="bg-primary hover:bg-primary-deep disabled:bg-stone text-white font-semibold rounded-full px-6 py-3 text-sm flex items-center gap-2 mx-auto transition-colors">
            {processing ? <Loader className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {processing ? t('pr_processing') : t('pr_process')}
          </button>
          {employees.length === 0 && <p className="text-xs text-amber-700">{t('pr_add_emp_first')}</p>}
        </div>
      ) : (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: t('pr_total_gross'), value: totalGross, cls: 'text-ink' },
              { label: t('pr_total_net'),   value: totalNet,   cls: 'text-primary' },
              { label: 'EPF (E+M)',          value: totalEPF,   cls: 'text-charcoal' },
              { label: 'SOCSO + EIS',        value: totalSOCSO + totalEIS, cls: 'text-charcoal' },
            ].map(({ label, value, cls }) => (
              <div key={label} className="card p-3">
                <p className="text-xs text-mute">{label}</p>
                <p className={`font-display font-bold text-base mt-0.5 ${cls}`}>{fmt(value)}</p>
              </div>
            ))}
          </div>

          {/* Entries — table on desktop, stacked cards on phones */}
          <div className="card hidden sm:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-surface-bone border-b border-hairline text-charcoal font-semibold">
                    <th className="text-left px-4 py-3 whitespace-nowrap">{t('pr_emp_name')}</th>
                    <th className="text-right px-3 py-3 whitespace-nowrap">{t('pr_basic')}</th>
                    <th className="text-right px-3 py-3 whitespace-nowrap">{t('pr_allowances')}</th>
                    <th className="text-right px-3 py-3 whitespace-nowrap">{t('pr_gross')}</th>
                    <th className="text-right px-3 py-3 whitespace-nowrap">EPF (P)</th>
                    <th className="text-right px-3 py-3 whitespace-nowrap">EPF (M)</th>
                    <th className="text-right px-3 py-3 whitespace-nowrap">SOCSO</th>
                    <th className="text-right px-3 py-3 whitespace-nowrap">EIS</th>
                    <th className="text-right px-3 py-3 whitespace-nowrap">PCB</th>
                    <th className="text-right px-3 py-3 whitespace-nowrap font-bold">{t('pr_net')}</th>
                    <th className="px-3 py-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <tr key={entry.id} className="border-b border-hairline last:border-0 hover:bg-canvas transition-colors">
                      <td className="px-4 py-3 font-semibold text-ink whitespace-nowrap">
                        {entry.employee.name}
                        {entry.employee.position && <span className="block text-mute font-normal">{entry.employee.position}</span>}
                      </td>
                      <td className="px-3 py-3 text-right text-charcoal">{fmtCompact(entry.basic_salary)}</td>
                      <td className="px-3 py-3 text-right">
                        {editingId === entry.id ? (
                          <input type="number" min="0" step="0.01" value={editVals.allowances} aria-label={`${t('pr_allowances')} · ${entry.employee.name}`}
                            onChange={e => setEditVals(v => ({ ...v, allowances: e.target.value }))}
                            className="w-20 text-right border border-primary rounded px-1.5 py-1 text-xs focus:outline-none" />
                        ) : (
                          <span className="text-charcoal">{fmtCompact(entry.allowances)}</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-semibold">{fmtCompact(entry.gross_salary)}</td>
                      <td className="px-3 py-3 text-right text-red-700">{fmtCompact(entry.epf_employee)}</td>
                      <td className="px-3 py-3 text-right text-charcoal">{fmtCompact(entry.epf_employer)}</td>
                      <td className="px-3 py-3 text-right text-mute">
                        {fmtCompact(entry.socso_employee)} / {fmtCompact(entry.socso_employer)}
                      </td>
                      <td className="px-3 py-3 text-right text-mute">
                        {fmtCompact(entry.eis_employee)} / {fmtCompact(entry.eis_employer)}
                      </td>
                      <td className="px-3 py-3 text-right">
                        {editingId === entry.id ? (
                          <input type="number" min="0" step="0.01" value={editVals.pcb} aria-label={`PCB · ${entry.employee.name}`}
                            onChange={e => setEditVals(v => ({ ...v, pcb: e.target.value }))}
                            className="w-20 text-right border border-primary rounded px-1.5 py-1 text-xs focus:outline-none" />
                        ) : (
                          <span className="text-charcoal">{fmtCompact(entry.pcb)}</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-primary">{fmtCompact(entry.net_salary)}</td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1">
                          {!isFinal && (
                            editingId === entry.id ? (
                              <>
                                <button aria-label={t('save')} onClick={() => saveEdit(entry.id)} disabled={savingEntry}
                                  className="w-8 h-8 flex items-center justify-center rounded-lg bg-primary text-white hover:bg-primary-deep disabled:opacity-50 transition-colors">
                                  {savingEntry ? <Loader className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                                </button>
                                <button aria-label={t('ui_close')} onClick={() => setEditingId(null)}
                                  className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-canvas text-ash transition-colors">
                                  <X className="w-3 h-3" />
                                </button>
                              </>
                            ) : (
                              <button aria-label={t('edit')} onClick={() => startEdit(entry)}
                                className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-canvas text-ash hover:text-charcoal transition-colors">
                                <Pencil className="w-3 h-3" />
                              </button>
                            )
                          )}
                          <button onClick={() => setPayslip(entry)}
                            aria-label={t('pr_view_payslip')} title={t('pr_view_payslip')} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-canvas text-mute hover:text-primary transition-colors">
                            <Printer className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile: stacked cards (same data + edit controls as the table) */}
          <div className="sm:hidden space-y-2.5">
            {entries.map((entry) => {
              const editing = editingId === entry.id
              const editInput = 'w-24 text-right border border-primary rounded px-2 py-1 text-xs focus:outline-none'
              const figure = (label, value, cls = 'text-charcoal') => (
                <div className="flex justify-between gap-2">
                  <span className="text-mute">{label}</span>
                  <span className={cls}>{value}</span>
                </div>
              )
              return (
                <div key={entry.id} className="card p-3.5">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink text-sm truncate">{entry.employee.name}</p>
                      {entry.employee.position && <p className="text-xs text-mute truncate">{entry.employee.position}</p>}
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="text-[11px] text-mute uppercase tracking-wide">{t('pr_net')}</p>
                      <p className="font-display font-bold text-primary text-lg leading-tight">{fmt(entry.net_salary)}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-x-5 gap-y-1.5 text-xs">
                    {figure(t('pr_basic'), fmtCompact(entry.basic_salary))}
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-mute">{t('pr_allowances')}</span>
                      {editing ? (
                        <input type="number" min="0" step="0.01" value={editVals.allowances} aria-label={`${t('pr_allowances')} · ${entry.employee.name}`}
                          onChange={e => setEditVals(v => ({ ...v, allowances: e.target.value }))} className={editInput} />
                      ) : <span className="text-charcoal">{fmtCompact(entry.allowances)}</span>}
                    </div>
                    {figure(t('pr_gross'), fmtCompact(entry.gross_salary))}
                    {figure('EPF (P)', fmtCompact(entry.epf_employee), 'text-red-700')}
                    {figure('EPF (M)', fmtCompact(entry.epf_employer), 'text-charcoal')}
                    {figure('SOCSO', `${fmtCompact(entry.socso_employee)} / ${fmtCompact(entry.socso_employer)}`, 'text-mute')}
                    {figure('EIS', `${fmtCompact(entry.eis_employee)} / ${fmtCompact(entry.eis_employer)}`, 'text-mute')}
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-mute">PCB</span>
                      {editing ? (
                        <input type="number" min="0" step="0.01" value={editVals.pcb} aria-label={`PCB · ${entry.employee.name}`}
                          onChange={e => setEditVals(v => ({ ...v, pcb: e.target.value }))} className={editInput} />
                      ) : <span className="text-charcoal">{fmtCompact(entry.pcb)}</span>}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 mt-3 pt-2.5 border-t border-hairline">
                    {!isFinal && (editing ? (
                      <>
                        <button onClick={() => saveEdit(entry.id)} disabled={savingEntry}
                          className="flex items-center gap-1.5 min-h-9 text-xs font-semibold px-3.5 py-2 rounded-full bg-primary text-white hover:bg-primary-deep disabled:opacity-50 transition-colors">
                          {savingEntry ? <Loader className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />} {t('save')}
                        </button>
                        <button onClick={() => setEditingId(null)}
                          className="min-h-9 text-xs font-semibold px-3.5 py-2 rounded-full border border-hairline text-charcoal hover:bg-canvas transition-colors">
                          {t('no')}
                        </button>
                      </>
                    ) : (
                      <button onClick={() => startEdit(entry)}
                        className="flex items-center gap-1.5 min-h-9 text-xs font-semibold px-3.5 py-2 rounded-full border border-hairline text-charcoal hover:bg-canvas transition-colors">
                        <Pencil className="w-3 h-3" /> {t('edit')}
                      </button>
                    ))}
                    <button onClick={() => setPayslip(entry)}
                      className="flex items-center gap-1.5 min-h-9 text-xs font-semibold px-3.5 py-2 rounded-full border border-hairline text-charcoal hover:bg-surface-bone transition-colors">
                      <Printer className="w-3.5 h-3.5" /> {t('pr_slip_short')}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Actions: exports on one side, lock-in (primary) on the other */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <button onClick={exportKWSP}
                className="flex min-h-10 items-center justify-center gap-1.5 bg-surface-card hover:bg-surface-bone border border-hairline text-charcoal text-xs font-semibold rounded-full px-4 py-2.5 transition-colors">
                <Download className="w-3.5 h-3.5" /> {t('pr_export_kwsp')}
              </button>
              <button onClick={exportPERKESO}
                className="flex min-h-10 items-center justify-center gap-1.5 bg-surface-card hover:bg-surface-bone border border-hairline text-charcoal text-xs font-semibold rounded-full px-4 py-2.5 transition-colors">
                <Download className="w-3.5 h-3.5" /> {t('pr_export_perkeso')}
              </button>
            </div>
            {!isFinal && (
              <div className="flex flex-col gap-2 sm:flex-row-reverse sm:items-center">
                <button onClick={handleFinalise} disabled={finalising}
                  className="flex min-h-11 items-center justify-center gap-2 bg-primary hover:bg-primary-deep text-white text-sm font-bold rounded-full px-5 py-2.5 transition-colors disabled:opacity-50">
                  {finalising ? <Loader className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                  {t('pr_finalise')}
                </button>
                <button onClick={async () => {
                  if (!(await confirm({ title: t('pr_del_title'), message: t('pr_del_msg'), confirmLabel: t('pr_reset'), tone: 'danger' }))) return
                  try { await deleteRun() } catch (e) { toast.error(e.message) }
                }}
                  className="flex min-h-10 items-center justify-center gap-1.5 hover:bg-red-50 text-red-700 text-xs font-semibold rounded-full px-4 py-2.5 transition-colors">
                  <RotateCcw className="w-3.5 h-3.5" /> {t('pr_reset')}
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {payslip && (
        <PayslipModal
          entry={payslip}
          run={run}
          workshop={workshop}
          onClose={() => setPayslip(null)}
        />
      )}

      {showEA && (
        <EAFormModal
          workshopId={workshopId}
          workshop={workshop}
          year={year}
          onClose={() => setShowEA(false)}
        />
      )}
    </div>
  )
}

// ─── Main page ────────────────────────────────────────────────────────────────
// Owner only: App.jsx sends workers to WorkerView, and the database gives them no row but their own.
export function PayrollPage() {
  const { workshop } = useApp()
  const { t } = useLang()
  const staff = useEmployees(workshop?.id)
  const [tab, setTab] = useState('employees')
  const [sheet, setSheet] = useState(null) // { type: 'view' | 'edit' | 'add' | 'leave' | 'invite', id }
  const { loading, error, needsMigration, changes } = staff

  return (
    <div className="app-page">
      <PageHeader title={t('pr_title')} description={t('ui_staff_sub')} actions={tab === 'employees' && !needsMigration && <StaffActions setSheet={setSheet} />} />

      <div data-tour="staff-tabs" className="segmented w-full sm:w-auto" role="group" aria-label={t('pr_title')}>
        {[['employees', t('pr_tab_emp')], ['payroll', t('pr_tab_pay')], changes && ['log', t('sr_tab_log')]].filter(Boolean).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}
            className={`segmented-item flex-auto whitespace-normal px-2 leading-tight sm:px-5 ${tab === key ? 'segmented-item-on' : ''}`}>{label}</button>
        ))}
      </div>

      {needsMigration ? (
        <div className="notice notice-warn flex-col items-stretch">
          <p className="font-semibold text-amber-800">{t('pr_migrate_title')}</p>
          <p className="text-xs text-amber-700">{t('pr_migrate_sub')}</p>
          <pre className="bg-surface-dark text-on-dark text-xs rounded-lg p-3 overflow-x-auto leading-relaxed whitespace-pre-wrap">{SQL}</pre>
        </div>
      ) : loading ? (
        <div role="status" className="space-y-4"><span className="sr-only">{t('loading')}</span>
          <div aria-hidden="true" className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map(i => <div key={i} className="card h-28 p-5"><div className="ui-skeleton h-4 w-1/2" /><div className="ui-skeleton mt-4 h-8 w-1/3" /></div>)}</div>
        </div>
      ) : error ? (
        <div className="card p-6 text-center"><p className="font-medium text-red-700">{t('error_prefix')} {error}</p><button type="button" onClick={staff.refetch} className="ui-secondary mt-4">{t('retry')}</button></div>
      ) : tab === 'employees' ? <StaffTab workshopId={workshop?.id} staff={staff} sheet={sheet} setSheet={setSheet} />
        : tab === 'log' ? <ChangeLog staff={staff} />
        : <PayrollTab workshopId={workshop?.id} staff={staff} />}
    </div>
  )
}
