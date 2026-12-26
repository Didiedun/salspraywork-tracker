import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

// ponytail: asks again every few seconds while the page is on screen. Supabase Realtime if
// workshops ever keep this open all day and the requests add up.
function useEvery(ms, run) {
  useEffect(() => {
    const look = () => { if (document.visibilityState === 'visible') run() }
    look()
    const timer = setInterval(look, ms)
    document.addEventListener('visibilitychange', look)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', look) }
  }, [ms, run])
}

// How many chats have something unread, for the menu.
export function useUnread(workshopId) {
  const [count, setCount] = useState(0)
  const look = useCallback(async () => {
    if (!workshopId) return setCount(0)
    const { count: n, error } = await supabase.from('whatsapp_chats')
      .select('phone', { count: 'exact', head: true }).eq('workshop_id', workshopId).gt('unread', 0)
    if (!error) setCount(n || 0)
  }, [workshopId])
  useEvery(60_000, look)
  useEffect(() => { window.addEventListener('chats-changed', look); return () => window.removeEventListener('chats-changed', look) }, [look])
  return count
}

export function useChats(workshopId, phone) {
  const [chats, setChats]       = useState(null)
  const [thread, setThread]     = useState({ phone: null, messages: null })
  const [used, setUsed]         = useState(0)
  const [error, setError]       = useState(false)

  const loadChats = useCallback(async () => {
    if (!workshopId) return
    const [list, count] = await Promise.all([
      supabase.from('whatsapp_chats').select('*').eq('workshop_id', workshopId).order('last_at', { ascending: false }).limit(200),
      supabase.rpc('whatsapp_used', { ws: workshopId }),
    ])
    setError(!!list.error)
    if (!list.error) setChats(list.data)
    if (!count.error) setUsed(count.data || 0)
  }, [workshopId])

  const loadMessages = useCallback(async () => {
    if (!workshopId || !phone) return
    // The latest 100; anything older is still in WhatsApp.
    const { data } = await supabase.from('whatsapp_messages')
      .select('id, from_me, via, kind, body, media_type, status, sent_at')
      .eq('workshop_id', workshopId).eq('phone', phone).neq('kind', 'removed').order('sent_at', { ascending: false }).limit(100)
    if (data) setThread({ phone, messages: data.reverse() })
  }, [workshopId, phone])

  const reload = useCallback(() => Promise.all([loadChats(), loadMessages()]), [loadChats, loadMessages])
  useEvery(10_000, reload)

  const change = async (number, updates, save) => {
    setChats(list => list?.map(c => c.phone === number ? { ...c, ...updates } : c))
    const { data, error: failed } = await save
    if (failed || data === false) { loadChats(); throw failed || new Error('not saved') }
    window.dispatchEvent(new Event('chats-changed')) // the number in the menu
  }

  const markRead = (number) => change(number, { unread: 0 },
    supabase.from('whatsapp_chats').update({ unread: 0 }).eq('workshop_id', workshopId).eq('phone', number))
  const hide = (number) => change(number, { hidden: true }, supabase.rpc('whatsapp_hide', { ws: workshopId, p: number }))

  // Resolves to null when sent, or to the reason it was not.
  const send = async (id, number, text) => {
    const { data, error: failed } = await supabase.functions.invoke('whatsapp', { body: { action: 'send', id, phone: number, text } })
    await reload()
    return failed ? 'failed' : data?.error || null
  }

  return { chats, messages: thread.phone === phone ? thread.messages : null, used, error, reload, markRead, hide, send }
}
