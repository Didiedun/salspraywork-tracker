import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL      = import.meta.env.VITE_SUPABASE_URL
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in environment')
}

// The demo workshop (demo.js) is chosen by address, for this tab only. Its login, data and
// requests all stay in the browser. The public pages end it, so signing up is always real.
export const isDemo = (() => {
  const at = window.location.pathname.replace(/\/$/, ''), here = ['/demo', '/w/contoh-demo'].includes(at)
  try {
    if (here) sessionStorage.setItem('demo', '1')
    else if (['', '/login', '/register'].includes(at)) sessionStorage.removeItem('demo')
    return sessionStorage.getItem('demo') === '1'
  } catch { return here }
})()
const demo = () => import('./demo')

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, isDemo ? {
  global: { fetch: async (...request) => (await demo()).demoFetch(...request) },
  auth: { storageKey: 'demo', autoRefreshToken: false, detectSessionInUrl: false,
    storage: { getItem: async (key) => key === 'demo' ? (await demo()).demoSession : null, setItem() {}, removeItem() {} } },
} : undefined)
