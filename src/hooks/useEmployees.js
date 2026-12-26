import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'

// `everyone` includes people who have left; `employees` is who is still working (and paid).
// `changes` is the change log, or null until 20261226150000_staff_records.sql has been run.
// The contract, last-day, staff-number and photo columns come in the same update, so the
// page hides those too while it is null.
export function useEmployees(workshopId) {
  const [everyone,       setEveryone]       = useState([])
  const [changes,        setChanges]        = useState(null)
  const [loading,        setLoading]        = useState(true)
  const [error,          setError]          = useState('')
  const [needsMigration, setNeedsMigration] = useState(false)

  const fetchChanges = useCallback(async () => {
    const { data, error } = await supabase.from('employee_changes').select('*')
      .eq('workshop_id', workshopId).order('created_at', { ascending: false }).limit(200)
    setChanges(error ? null : data || [])
  }, [workshopId])

  const fetch = useCallback(async () => {
    if (!workshopId) return
    setLoading(true); setError('')
    const [{ data, error }] = await Promise.all([
      supabase.from('employees').select('*').eq('workshop_id', workshopId).order('name'),
      fetchChanges(),
    ])
    // 42P01 = Postgres "relation does not exist"; PGRST205 = PostgREST "table not
    // found in schema cache" (what Supabase actually returns for a missing table).
    if (error?.code === '42P01' || error?.code === 'PGRST205') setNeedsMigration(true)
    else if (error) setError(error.message)
    else setEveryone(data || [])
    setLoading(false)
  }, [workshopId, fetchChanges])

  useEffect(() => { fetch() }, [fetch])

  const addEmployee = async (emp) => {
    const { data, error } = await supabase
      .from('employees')
      .insert({ ...emp, workshop_id: workshopId })
      .select().single()
    if (error) throw error
    setEveryone(prev => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)))
    fetchChanges()
    return data
  }

  const updateEmployee = async (id, updates) => {
    const { data, error } = await supabase
      .from('employees').update(updates).eq('id', id).select().single()
    if (error) throw error
    setEveryone(prev => prev.map(e => e.id === id ? data : e))
    fetchChanges()
    return data
  }

  return { everyone, employees: everyone.filter(e => e.status !== 'inactive'), changes, loading, error, needsMigration, addEmployee, updateEmployee, refetch: fetch }
}
