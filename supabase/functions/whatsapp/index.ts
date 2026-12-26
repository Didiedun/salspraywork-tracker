import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.117.1'
import { handleWhatsApp } from './handler.ts'
import { secretKey } from '../_shared/keys.ts'

const env = (key: string) => Deno.env.get(key)
serve(req => handleWhatsApp(req, createClient(env('SUPABASE_URL')!, secretKey(env)), env))
