import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { leadIsDue, leadState } from '../lib/leads'

const table = () => supabase.from('leads')

// A lead that became a quotation or a job: called from those pages, after the save.
export async function closeLead(id, fields) {
  const { error } = await table().update(fields).eq('id', id)
  if (error) throw error
}

// How many people need a message today (dashboard). 0 when it can't be read.
export function useDueLeads(workshopId) {
  const [count, setCount] = useState(0)
  useEffect(() => {
    if (!workshopId) return
    table().select('status, created_at, contacted_at, quotations(status)').eq('workshop_id', workshopId).in('status', ['new', 'contacted'])
      .then(({ data }) => setCount((data || []).filter(l => leadIsDue(l, leadState(l, l.quotations))).length), () => {})
  }, [workshopId])
  return count
}

export function useLeads(workshopId) {
  const [leads, setLeads]     = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState(null)

  const fetchLeads = useCallback(async () => {
    if (!workshopId) return
    let result
    try {
      result = await table().select('*').eq('workshop_id', workshopId).order('created_at', { ascending: false }).limit(500)
    } catch (error) { result = { error } }
    setError(result.error?.message || null)
    if (!result.error) setLeads(result.data || [])
    setLoading(false)
  }, [workshopId])

  // New enquiries arrive while the page is open, so look again whenever the owner comes back to it
  // (from WhatsApp, usually).
  useEffect(() => {
    fetchLeads()
    const again = () => { if (document.visibilityState === 'visible') fetchLeads() }
    document.addEventListener('visibilitychange', again)
    return () => document.removeEventListener('visibilitychange', again)
  }, [fetchLeads])

  const addLead = async (fields) => {
    const { data, error: err } = await table().insert([{ ...fields, workshop_id: workshopId }]).select().single()
    if (err) throw err
    setLeads(list => [data, ...list])
    return data
  }
  const updateLead = async (id, fields) => {
    const { data, error: err } = await table().update(fields).eq('id', id).select().single()
    if (err) throw err
    setLeads(list => list.map(l => l.id === id ? data : l))
  }
  const deleteLead = async (id) => {
    // .select() so an RLS block (0 rows, no error) shows up as a failure.
    const { data, error: err } = await table().delete().eq('id', id).select('id')
    if (err) throw err
    if (!data?.length) throw new Error('Not deleted')
    setLeads(list => list.filter(l => l.id !== id))
  }
  return { leads, loading, error, fetchLeads, addLead, updateLead, deleteLead }
}
