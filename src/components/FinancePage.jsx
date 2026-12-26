import { useState, useEffect, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { useLang } from '../context/LanguageContext'
import { useNotify } from '../context/NotifyContext'
import { PageHeader } from './PageHeader'
import { AppIcon, Stat, Stepper } from './ui'
import { ExpenseSheet } from './ExpenseSheet'
import { Lightbox } from './Lightbox'
import { TaxYear } from './TaxYear'
import { useExpenses } from '../hooks/useExpenses'
import { useJobs } from '../hooks/useJobs'
import { catKey, isCost, jobDay, jobNet } from '../lib/tax'
import {
  Plus, Trash2, Download, ChevronRight, FileText,
  TrendingUp, TrendingDown, Wallet, AlertTriangle, Receipt,
} from 'lucide-react'

const MONTH_MS = ['Jan','Feb','Mac','Apr','Mei','Jun','Jul','Ogs','Sep','Okt','Nov','Dis']
const MONTH_EN = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']

export function FinancePage() {
  const { workshop } = useApp()
  const { t, lang } = useLang()
  const { toast, confirm } = useNotify()
  const MONTHS = lang === 'ms' ? MONTH_MS : MONTH_EN
  // Lists are already scoped to one month, so "15 Sep" reads faster than 2026-09-15.
  const shortDate = (iso) => {
    const [, m, d] = (iso || '').slice(0, 10).split('-').map(Number)
    return m && d ? `${d} ${MONTHS[m - 1]}` : ''
  }

  const now = new Date()
  const [year,  setYear]  = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [tab,   setTab]   = useState('expenses')
  const [editing, setEditing] = useState(null) // an expense, or {} for a new one
  const [receipt, setReceipt] = useState(null)
  const [params, setParams] = useSearchParams()

  const { expenses, loading, error, needsMigration, fetchExpenses, saveExpense, deleteExpense, receiptUrl } = useExpenses(workshop?.id)
  const { jobs } = useJobs(workshop?.id)

  useEffect(() => { fetchExpenses(year, month) }, [fetchExpenses, year, month])

  const monthKey = `${year}-${String(month).padStart(2, '0')}`

  const paidJobs = useMemo(() => jobs.filter(j => j.paid && jobDay(j).startsWith(monthKey)), [jobs, monthKey])
  const monthRevenue = paidJobs.reduce((s, j) => s + jobNet(j), 0)

  const totalExpenses = expenses.filter(isCost).reduce((s, e) => s + (Number(e.amount) || 0), 0)
  const profit = monthRevenue - totalExpenses
  const isProfit = profit >= 0

  const fmt = (v) => `RM ${Math.abs(Number(v)).toLocaleString('ms-MY', { minimumFractionDigits: 2 })}`

  const prevMonth = () => {
    if (month === 1) { setYear(y => y - 1); setMonth(12) } else setMonth(m => m - 1)
  }
  const nextMonth = () => {
    const nm = month === 12 ? 1 : month + 1
    const ny = month === 12 ? year + 1 : year
    if (ny > now.getFullYear() || (ny === now.getFullYear() && nm > now.getMonth() + 1)) return
    setYear(ny); setMonth(nm)
  }
  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth() + 1

  // Show what was just saved, also when its date is in another month.
  const save = async (values, photo) => {
    await saveExpense(values, photo, editing.id && editing)
    toast.success(t('fin_saved'))
    const [y, m] = values.date.split('-').map(Number)
    if (y === year && m === month) fetchExpenses(y, m)
    else { setYear(y); setMonth(m) }
  }
  const viewReceipt = async (exp) => {
    try { setReceipt(await receiptUrl(exp.receipt_path)) } catch { toast.error(t('fin_receipt_failed')) }
  }

  const exportCSV = () => {
    const rows = [
      ['Tarikh', 'Jenis', 'Kategori/Peringkat', 'Penerangan', 'Amaun (RM)'],
      ...paidJobs.map(j => [
        jobDay(j),
        'Pendapatan', j.stage || '',
        `${j.plate} — ${j.owner}`,
        jobNet(j).toFixed(2),
      ]),
      ...expenses.map(e => [
        e.date, isCost(e) ? 'Perbelanjaan' : 'Bukan kos', t(catKey(e)),
        e.description || '',
        `-${Number(e.amount).toFixed(2)}`,
      ]),
    ]
    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
    const url  = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url
    a.download = `akaun_${monthKey}.csv`
    a.click(); URL.revokeObjectURL(url)
  }

  // Only the expenses table. Payment tables and gateway settings come from
  // supabase/migrations; an older copy here re-created the insecure versions.
  const SQL_MIGRATION = `-- Run this once in Supabase SQL editor

-- Expenses table
CREATE TABLE IF NOT EXISTS expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id uuid REFERENCES workshops(id) ON DELETE CASCADE,
  date date NOT NULL DEFAULT CURRENT_DATE,
  category text NOT NULL DEFAULT 'other',
  description text,
  amount numeric(10,2) NOT NULL,
  created_at timestamptz DEFAULT now()
);
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owners_manage_expenses" ON expenses
  FOR ALL USING (
    workshop_id IN (SELECT id FROM workshops WHERE owner_id = auth.uid())
  );`

  // The yearly view lives in the address, so the phone's back button leaves it.
  const taxOf = Number(params.get('cukai'))
  if (taxOf > 2000) return (
    <TaxYear year={taxOf} months={MONTHS} onYear={y => setParams({ cukai: y }, { replace: true })}
      onMonth={m => { setYear(taxOf); setMonth(m); setTab('expenses'); setParams({}) }} />
  )
  // Until the June deadline, the year to work on is last year's.
  const taxNext = isCurrentMonth && month <= 6 ? year - 1 : year

  return (
    <div className="app-page">
      <PageHeader title={t('nav_finance')} description={t('ui_finance_sub')} actions={
        <Stepper data-tour="finance-month" label={t('fin_month')} onPrev={prevMonth} onNext={nextMonth} last={isCurrentMonth}>{MONTHS[month - 1]} {year}</Stepper>
      } />

      {/* Migration notice */}
      {needsMigration && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-amber-800">{t('fin_migration_title')}</p>
              <p className="text-xs text-amber-700 mt-0.5">{t('fin_migration_sub')}</p>
            </div>
          </div>
          <pre className="bg-surface-dark text-on-dark text-xs rounded-lg p-3 overflow-x-auto leading-relaxed">{SQL_MIGRATION}</pre>
        </div>
      )}

      {/* Profit & loss for the month: what came in, what went out, what's left */}
      <section data-tour="finance-totals" aria-label={t('nav_finance')} className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <Stat icon={TrendingUp} tone="green" label={t('fin_revenue')} value={fmt(monthRevenue)} className="fin-stat" />
        <Stat icon={TrendingDown} tone="red" label={t('fin_expenses_total')} value={fmt(totalExpenses)} className="fin-stat" />
        <Stat icon={Wallet} tone={isProfit ? 'blue' : 'red'} label={isProfit ? t('fin_profit') : t('fin_loss')} className="fin-stat col-span-2 sm:col-span-1"
          value={<span className={isProfit ? 'text-badge-success' : 'text-red-700'}>{isProfit ? '' : '−'}{fmt(profit)}</span>} />
      </section>

      <Link to={`/finance?cukai=${taxNext}`} data-tour="finance-tax" className="card flex items-center gap-3.5 p-4 transition-colors hover:bg-surface-bone sm:px-5">
        <AppIcon icon={FileText} tone="indigo" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink">{t('tax_title', { year: taxNext })}</span>
          <span className="block text-xs text-mute">{t('tax_sub')}</span>
        </span>
        <ChevronRight className="h-4 w-4 flex-shrink-0 text-mute" aria-hidden="true" />
      </Link>

      <div className="segmented" role="group" aria-label={t('nav_finance')}>
        {[
          { key: 'expenses', label: t('fin_tab_expenses'), n: expenses.length },
          { key: 'revenue',  label: t('fin_tab_revenue'),  n: paidJobs.length },
        ].map(({ key, label, n }) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}
            className={`segmented-item ${tab === key ? 'segmented-item-on' : ''}`}>
            {label} <span className="segmented-count">{n}</span>
          </button>
        ))}
      </div>

      {/* Expenses tab */}
      {tab === 'expenses' && (
        <div className="space-y-3">
          <div className="flex items-center justify-end sm:justify-between">
            <p className="hidden text-xs text-mute font-medium sm:block">{t('fin_expenses_total')}: <span className="font-bold text-red-700">{fmt(totalExpenses)}</span></p>
            <div className="flex items-center gap-2">
              <button onClick={exportCSV}
                className="flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full bg-surface-card px-4 text-xs font-semibold text-primary transition-colors hover:bg-surface-bone">
                <Download className="w-3.5 h-3.5" /> {t('fin_export')}
              </button>
              <button data-tour="finance-add" onClick={() => setEditing({})}
                className="flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full bg-primary px-4 text-xs font-semibold text-white transition-colors hover:bg-primary-deep">
                <Plus className="w-3.5 h-3.5" /> {t('fin_add_expense')}
              </button>
            </div>
          </div>

          {loading ? (
            <div className="text-center py-10 text-mute text-sm">{t('loading')}</div>
          ) : error ? (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-xs text-red-700">{error}</div>
          ) : expenses.length === 0 ? (
            <div className="ui-empty text-ash">
              <Receipt className="w-8 h-8 mx-auto mb-2 opacity-30" />
              <p className="font-semibold text-charcoal">{t('fin_no_expenses')}</p>
              <p className="text-xs mt-1">{t('fin_no_expenses_sub')}</p>
            </div>
          ) : (
            <div className="card overflow-hidden">
              {expenses.map((exp, i) => {
                const name = exp.description || t(catKey(exp))
                // Wages posted by the payroll page are changed there, not here.
                const Row = exp.payroll_run_id ? 'div' : 'button'
                return (
                  <div key={exp.id} className={`flex items-center gap-1 pr-2 ${i < expenses.length - 1 ? 'border-b border-hairline' : ''}`}>
                    <Row {...(!exp.payroll_run_id && { type: 'button', onClick: () => setEditing(exp) })} className="flex min-w-0 flex-1 items-center gap-3 py-3.5 pl-4 text-left">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">{name}</span>
                        <span className="mt-0.5 block text-xs text-mute">
                          {[shortDate(exp.date), exp.description && t(catKey(exp)), exp.payroll_run_id && t('fin_from_payroll'), !isCost(exp) && t('fin_not_cost')].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <span className={`flex-shrink-0 text-sm font-bold ${isCost(exp) ? 'text-red-700' : 'text-charcoal'}`}>−{fmt(exp.amount)}</span>
                    </Row>
                    {exp.receipt_path && (
                      <button type="button" onClick={() => viewReceipt(exp)} aria-label={`${t('fin_receipt_view')}: ${name}`} className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-primary transition-colors hover:bg-surface-bone">
                        <Receipt className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                    <button type="button" onClick={async () => {
                      if (!(await confirm({ title: t('confirm_delete_title', { name }), message: `${shortDate(exp.date)} · ${fmt(exp.amount)}`, confirmLabel: t('delete'), tone: 'danger' }))) return
                      try { await deleteExpense(exp) } catch (e) { toast.error(e.message) }
                    }} aria-label={`${t('delete')}: ${name}`} className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-mute transition-colors hover:bg-red-50 hover:text-red-700">
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Revenue tab */}
      {tab === 'revenue' && (
        <div className="space-y-3">
          <p className="text-xs text-mute font-medium">{t('fin_revenue')}: <span className="font-bold text-badge-success">{fmt(monthRevenue)}</span></p>
          {paidJobs.length === 0 ? (
            <div className="ui-empty text-ash">
              <TrendingUp className="w-8 h-8 mx-auto mb-2 opacity-30" />
              <p className="font-semibold text-charcoal">{t('fin_no_revenue')}</p>
            </div>
          ) : (
            <div className="card overflow-hidden">
              {paidJobs.map((j, i) => (
                <div key={j.id}
                  className={`flex items-center gap-3 px-4 py-3.5 ${i < paidJobs.length - 1 ? 'border-b border-hairline' : ''}`}>
                  <div className="flex-1 min-w-0">
                    <p className="plate text-[13px] mb-1">{j.plate}</p>
                    <p className="text-xs text-mute truncate">{j.owner} · {j.car}</p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-sm font-bold text-badge-success">
                      RM {jobNet(j).toFixed(2)}
                    </p>
                    <p className="text-xs text-mute">{shortDate(jobDay(j))}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {editing && <ExpenseSheet expense={editing.id ? editing : null} date={isCurrentMonth ? now.toLocaleDateString('en-CA') : `${monthKey}-01`}
        onSave={save} onView={viewReceipt} onClose={() => setEditing(null)} />}
      {receipt && <Lightbox src={receipt} alt={t('fin_receipt')} onClose={() => setReceipt(null)} />}
    </div>
  )
}
