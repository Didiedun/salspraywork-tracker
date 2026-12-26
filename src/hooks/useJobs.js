import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { removeAttachmentFiles } from '../lib/storage'

const lsKey = (wid) => `jobs_${wid}`
function lsLoad(wid) {
  try { return JSON.parse(localStorage.getItem(lsKey(wid)) || '[]') } catch { return [] }
}
function lsSave(wid, jobs) { localStorage.setItem(lsKey(wid), JSON.stringify(jobs)) }
function uid() { return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}` }

async function deductStockForServices(services) {
  if (!services?.length) return services
  const result = services.map(s => ({ ...s }))
  for (const svc of result) {
    if (!svc.inventory_item_id) continue
    const newTotal = (parseFloat(svc.qty) || 1) * (parseFloat(svc.qty_per_service) || 1)
    // already = what was previously deducted from stock for this line
    const already = svc.qty_deducted != null
      ? parseFloat(svc.qty_deducted)
      : svc.stock_deducted
        ? parseFloat(svc.qty_per_service) || 1   // old record before qty was added
        : 0
    const delta = newTotal - already
    if (Math.abs(delta) < 0.001) continue        // nothing changed
    const { data: item } = await supabase.from('inventory').select('quantity').eq('id', svc.inventory_item_id).single()
    if (item) {
      await supabase.from('inventory').update({
        quantity: Math.max(0, (item.quantity || 0) - delta),
      }).eq('id', svc.inventory_item_id)
    }
    svc.qty_deducted  = newTotal
    svc.stock_deducted = true
  }
  return result
}

const OPTIONAL_COLS = ['est_completion', 'next_service_date', 'assigned_to', 'payment_method', 'discount']

// Columns an older DB schema might lack. On a "column not found" error we strip
// ONLY the column(s) the error actually names — not every optional column — so a
// single missing column (e.g. assigned_to) can't silently discard the others
// (e.g. discount).
function missingCols(error) {
  return error?.message ? OPTIONAL_COLS.filter(c => error.message.includes(c)) : []
}
function omit(payload, cols) {
  return Object.fromEntries(Object.entries(payload).filter(([k]) => !cols.includes(k)))
}

async function safeInsert(payload) {
  let { data, error } = await supabase.from('jobs').insert([payload]).select('*, job_attachments(*)').single()
  const miss = missingCols(error)
  if (error && miss.length) {
    ;({ data, error } = await supabase.from('jobs').insert([omit(payload, miss)]).select('*, job_attachments(*)').single())
  }
  if (error) throw error
  return data
}

async function safeUpdate(id, payload) {
  let { data, error } = await supabase.from('jobs').update(payload).eq('id', id).select('*, job_attachments(*)').single()
  const miss = missingCols(error)
  if (error && miss.length) {
    ;({ data, error } = await supabase.from('jobs').update(omit(payload, miss)).eq('id', id).select('*, job_attachments(*)').single())
  }
  if (error) throw error
  return data
}

export function useJobs(workshopId) {
  const [jobs, setJobs]       = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState(null)
  const [offline, setOffline] = useState(false)

  // Always start from the latest list. Two saves can overlap (photos still uploading while
  // the stage is moved), and starting from an older copy made one of them vanish on screen.
  const patchJobs = (change) => setJobs(current => {
    const next = change(current); lsSave(workshopId, next); return next
  })

  const fetchJobs = useCallback(async () => {
    if (!workshopId) { setLoading(false); return }
    setLoading(true); setError(null)
    const { data, error: err } = await supabase
      .from('jobs').select('*, job_attachments(*)')
      .eq('workshop_id', workshopId)
      .order('created_at', { ascending: false })
    if (err) {
      setOffline(true); setJobs(lsLoad(workshopId))
      if (err.code !== 'FETCH_ERROR') setError(err.message)
    } else {
      setOffline(false); setJobs(data || []); lsSave(workshopId, data || [])
    }
    setLoading(false)
  }, [workshopId])

  useEffect(() => {
    fetchJobs()
    window.addEventListener('payments-confirmed', fetchJobs)
    return () => window.removeEventListener('payments-confirmed', fetchJobs)
  }, [fetchJobs])

  const addJob = async (jobData) => {
    const services = await deductStockForServices(jobData.services)
    const payload = { ...jobData, services, workshop_id: workshopId }
    if (offline) {
      const j = { ...payload, id: uid(), created_at: new Date().toISOString(), job_attachments: [] }
      const next = [j, ...lsLoad(workshopId)]; lsSave(workshopId, next); setJobs(next); return j
    }
    const data = await safeInsert(payload)
    patchJobs(list => [data, ...list]); return data
  }

  const updateJob = async (id, updates) => {
    const payload = { ...updates }
    if (updates.services !== undefined) {
      payload.services = await deductStockForServices(updates.services)
    }
    if (offline) {
      const next = lsLoad(workshopId).map(j => j.id === id ? { ...j, ...payload } : j)
      lsSave(workshopId, next); setJobs(next); return next.find(j => j.id === id)
    }
    const data = await safeUpdate(id, payload)
    patchJobs(list => list.map(j => j.id === id ? data : j)); return data
  }

  // Re-read one job the server changed, e.g. after an online payment was confirmed.
  const refreshJob = async (id) => {
    const { data, error: err } = await supabase.from('jobs').select('*, job_attachments(*)').eq('id', id).single()
    if (err) throw err
    patchJobs(list => list.map(j => j.id === id ? data : j)); return data
  }

  const deleteJob = async (id) => {
    if (offline) {
      const next = lsLoad(workshopId).filter(j => j.id !== id)
      lsSave(workshopId, next); setJobs(next); return
    }
    const job = jobs.find(j => j.id === id)
    // Delete the job FIRST (cascades to job_attachments + refunds). .select() so an
    // RLS block (which deletes 0 rows with no error) surfaces as a visible failure
    // instead of a row that silently reappears on refresh.
    const { data: deleted, error: err } = await supabase.from('jobs').delete().eq('id', id).select('id')
    if (err) throw err
    if (!deleted || deleted.length === 0) throw new Error('tiada kebenaran memadam (RLS) atau rekod tidak wujud')
    // Then remove its files (photos and payment receipts): the bucket is public, so a
    // file stays reachable by its link until it is gone. Best effort, never blocks the delete.
    await removeAttachmentFiles(supabase.storage.from('attachments'), (job?.job_attachments || []).map(a => a.url))
    patchJobs(list => list.filter(j => j.id !== id))
  }

  const addAttachment = async (jobId, url, type, caption = '', stage = '') => {
    if (offline) {
      const a = { id: uid(), job_id: jobId, url, type, caption, stage, created_at: new Date().toISOString() }
      const next = lsLoad(workshopId).map(j =>
        j.id === jobId ? { ...j, job_attachments: [...(j.job_attachments || []), a] } : j)
      lsSave(workshopId, next); setJobs(next); return a
    }
    const { data, error: err } = await supabase
      .from('job_attachments').insert([{ job_id: jobId, url, type, caption, stage }]).select().single()
    if (err) throw err
    patchJobs(list => list.map(j =>
      j.id === jobId ? { ...j, job_attachments: [...(j.job_attachments || []), data] } : j))
    return data
  }

  const deleteAttachment = async (jobId, attachmentId) => {
    if (offline) {
      const next = lsLoad(workshopId).map(j =>
        j.id === jobId ? { ...j, job_attachments: j.job_attachments.filter(a => a.id !== attachmentId) } : j)
      lsSave(workshopId, next); setJobs(next); return
    }
    const url = jobs.find(j => j.id === jobId)?.job_attachments?.find(a => a.id === attachmentId)?.url
    // .select() so a blocked delete fails visibly instead of removing the file of a
    // photo that is still listed.
    const { data: deleted, error: err } = await supabase.from('job_attachments').delete().eq('id', attachmentId).select('id')
    if (err) throw err
    if (!deleted || deleted.length === 0) throw new Error('tiada kebenaran memadam (RLS) atau rekod tidak wujud')
    if (url) await removeAttachmentFiles(supabase.storage.from('attachments'), [url])
    patchJobs(list => list.map(j =>
      j.id === jobId ? { ...j, job_attachments: j.job_attachments.filter(a => a.id !== attachmentId) } : j))
  }

  return { jobs, loading, error, offline, fetchJobs, addJob, updateJob, refreshJob, deleteJob, addAttachment, deleteAttachment }
}
