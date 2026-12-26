// Supabase retires SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY in early 2027. Their
// replacements hold JSON keyed by name, e.g. {"default":"sb_secret_…"}.
// ponytail: the old variables are only a fallback; drop them once the legacy keys are off.
type Env = (key: string) => string | undefined

const read = (env: Env, name: string, legacy: string): string => {
  let key: string | undefined
  try { key = JSON.parse(env(name) || '{}').default } catch { /* unreadable: use the old key */ }
  key ||= env(legacy)
  if (!key) throw new Error(`No Supabase key in ${name} or ${legacy}`)
  return key
}

export const publishableKey = (env: Env) => read(env, 'SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY')
export const secretKey = (env: Env) => read(env, 'SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY')
