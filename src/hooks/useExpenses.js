import { useState, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { uploadReceipt } from '../lib/storage'

const receipts = () => supabase.storage.from('receipts')
// Best effort: a leftover picture must never undo or block what the person just did.
const dropReceipt = async (path) => { try { await receipts().remove([path]) } catch { /* ignore */ } }

export function useExpenses(workshopId) {
  const [expenses,       setExpenses]       = useState([])
  const [loading,        setLoading]        = useState(false)
  const [error,          setError]          = useState(null)
  const [needsMigration, setNeedsMigration] = useState(false)
  const latest = useRef(0)

  const fetchExpenses = useCallback(async (year, month) => {
    if (!workshopId) return
    const mine = ++latest.current
    setLoading(true); setError(null)
    const pad      = (n) => String(n).padStart(2, '0')
    const from     = `${year}-${pad(month)}-01`
    const lastDay  = new Date(year, month, 0).getDate()
    const to       = `${year}-${pad(month)}-${lastDay}`
    const { data, error: err } = await supabase
      .from('expenses')
      .select('*')
      .eq('workshop_id', workshopId)
      .gte('date', from)
      .lte('date', to)
      .order('date', { ascending: false })
    if (mine !== latest.current) return // another month was opened meanwhile
    if (err) {
      // 42P01 = table does not exist; PGRST205 = PostgREST "not in schema cache"
      if (err.code === '42P01' || err.code === 'PGRST205' || err.message?.toLowerCase().includes('relation')) {
        setNeedsMigration(true)
      } else {
        setError(err.message)
      }
      setExpenses([])
    } else {
      setNeedsMigration(false)
      setExpenses(data || [])
    }
    setLoading(false)
  }, [workshopId])

  // Adds an expense, or changes `old`. The photo goes up first; if the record then fails,
  // the photo is taken away again. The page re-reads the month afterwards.
  const saveExpense = async (values, photo, old) => {
    const path = photo && await uploadReceipt(receipts(), workshopId, photo)
    const row = { ...values, ...(path && { receipt_path: path }) }
    const table = supabase.from('expenses')
    const { data, error: err } = await (old ? table.update(row).eq('id', old.id) : table.insert([{ ...row, workshop_id: workshopId }])).select().single()
    if (err) { if (path) await dropReceipt(path); throw err }
    if (path && old?.receipt_path) await dropReceipt(old.receipt_path)
    return data
  }

  const deleteExpense = async ({ id, receipt_path }) => {
    const { error: err } = await supabase.from('expenses').delete().eq('id', id)
    if (err) throw err
    setExpenses(prev => prev.filter(e => e.id !== id))
    if (receipt_path) await dropReceipt(receipt_path)
  }

  // The bucket is private, so a picture opens through a link that works for five minutes.
  const receiptUrl = async (path) => {
    const { data, error: err } = await receipts().createSignedUrl(path, 300)
    if (err) throw err
    return data.signedUrl
  }

  return { expenses, loading, error, needsMigration, fetchExpenses, saveExpense, deleteExpense, receiptUrl }
}
