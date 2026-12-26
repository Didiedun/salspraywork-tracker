import { corsHeaders, corsResponse } from '../_shared/cors.ts'
import { sandboxAllowed, workshopSandbox } from '../_shared/toyyibpay.ts'
import { blockSandboxPayment, confirmAndSettle } from '../_shared/settle.ts'

// Owner-only "check payment status". If ToyyibPay's callback never arrived, the
// owner can ask the server to look the job's pending bills up with ToyyibPay
// directly; verified payments settle exactly as they would from the callback.
// Without a job_id it checks the owner's whole workshop, plan payments included: the app
// does that by itself when the owner opens it.
export async function handleCheck(req: Request, deps: {
  userClient: (authHeader: string) => any
  serviceClient: any
  env: (key: string) => string | undefined
  fetcher?: typeof fetch
}) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return corsResponse({ error: 'Method Not Allowed' }, 405)

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return corsResponse({ error: 'Unauthorized' }, 401)
    const { data: { user }, error: authError } = await deps.userClient(authHeader).auth.getUser()
    if (authError || !user) return corsResponse({ error: 'Unauthorized' }, 401)

    const { job_id } = await req.json()
    if (job_id !== undefined && (typeof job_id !== 'string' || !job_id)) return corsResponse({ error: 'Invalid job_id' }, 400)

    const service = deps.serviceClient
    let job: { id: string; workshop_id: string } | null = null
    if (job_id) {
      job = (await service.from('jobs').select('id, workshop_id').eq('id', job_id).single()).data
      if (!job) return corsResponse({ error: 'Job not found' }, 404)
    }
    const { data: workshop } = await service.from('workshops').select('id, owner_id, toyyibpay_sandbox')
      .eq(job ? 'id' : 'owner_id', job ? job.workshop_id : user.id).maybeSingle()
    if (!workshop || workshop.owner_id !== user.id) return corsResponse({ error: 'Forbidden' }, 403)

    // Newest first; a job rarely has more than one or two open links.
    let query = service.from('payments')
      .select('id, purpose, gateway_ref, amount_original, currency, gateway_sandbox, jobs(paid)')
      .eq('provider', 'toyyibpay').eq('status', 'pending').not('gateway_ref', 'is', null)
    query = job ? query.eq('job_id', job.id).eq('purpose', 'job') : query.eq('workshop_id', workshop.id)
    const { data: open, error: listError } = await query.order('created_at', { ascending: false }).limit(10)
    if (listError) throw new Error('Could not load payments')
    // A job already marked paid may have been entered by hand from the same payment. Only
    // the owner's own check on that job may add to it.
    const pending = (open ?? []).filter((p: any) => job || p.purpose !== 'job' || p.jobs?.paid === false)

    const settled: number[] = []
    let unavailable = false
    for (const payment of pending) {
      const sandbox = payment.gateway_sandbox ?? (job || payment.purpose === 'job'
        ? workshopSandbox(workshop) : deps.env('PLATFORM_TOYYIBPAY_SANDBOX') === 'true')
      if (sandbox && !sandboxAllowed(deps.env)) {
        await blockSandboxPayment(service, payment.id)
        continue
      }
      const result = await confirmAndSettle(service, payment, sandbox,
        { source: 'status_check', checked_by: user.id }, deps.fetcher)
      if (result === 'settled') settled.push(Number(payment.amount_original))
      if (result === 'unavailable') unavailable = true
    }
    return corsResponse({ checked: pending.length, settled, unavailable })
  } catch {
    // No provider payloads or secrets in logs.
    console.error('Payment status check failed')
    return corsResponse({ error: 'Could not check the payment status. Please try again.' }, 500)
  }
}
