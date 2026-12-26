import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.117.1'
import { handleCallback } from './handler.ts'
import { secretKey } from '../_shared/keys.ts'

serve(req => handleCallback(req, createClient(
  Deno.env.get('SUPABASE_URL')!,
  secretKey(key => Deno.env.get(key)),
), key => Deno.env.get(key)))
