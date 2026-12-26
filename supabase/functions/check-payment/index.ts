import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.117.1'
import { handleCheck } from './handler.ts'
import { publishableKey, secretKey } from '../_shared/keys.ts'

serve(req => handleCheck(req, {
  userClient: authHeader => createClient(
    Deno.env.get('SUPABASE_URL')!,
    publishableKey(key => Deno.env.get(key)),
    { global: { headers: { Authorization: authHeader } } },
  ),
  serviceClient: createClient(
    Deno.env.get('SUPABASE_URL')!,
    secretKey(key => Deno.env.get(key)),
  ),
  env: key => Deno.env.get(key),
}))
