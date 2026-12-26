// Emails a customer when their car reaches a new stage. The database trigger calls this
// with nothing but a job id (20261226160000_customer_email.sql). There is no login or key to
// check, so nothing in the request is trusted: who is emailed, and what it says, comes from
// the database, and job_emails allows one email per job and stage. Anyone else who calls it
// can at most cause the email the customer was due anyway.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/

const esc = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

type Env = (key: string) => string | undefined

export function customerEmail(job: any, workshop: any, env: Env) {
  const stages = Array.isArray(workshop.stages) ? workshop.stages : []
  const stage = stages.find((s: any) => s.value === job.stage)?.label ?? job.stage
  const link = `${env('PUBLIC_APP_URL') ?? 'https://digitaldepot.my'}/w/${encodeURIComponent(workshop.slug)}`
  // FROM_DOMAIN may be a full address or just the domain.
  const from = env('FROM_DOMAIN')?.trim() || 'digitaldepot.my'
  const ready = job.est_completion && new Date(job.est_completion)
    .toLocaleDateString('ms-MY', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' })
  return {
    from: `${String(workshop.name).replace(/[<>"\r\n]/g, '').trim() || 'Digital Depot'} <${from.includes('@') ? from : `status@${from}`}>`,
    to: [job.customer_email.trim()],
    subject: `${job.plate}: ${stage}`.replace(/[\r\n]+/g, ' '),
    html: `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#F5F5F7;color:#1D1D1F">
  <p style="margin:0 0 12px;font-size:16px;font-weight:700">${esc(workshop.name)}</p>
  <div style="background:#fff;border-radius:22px;padding:24px;text-align:center">
    <p style="margin:0 0 12px;display:inline-block;background:#1D1D1F;color:#fff;border-radius:6px;padding:4px 12px;font-size:20px;font-weight:700;letter-spacing:.04em">${esc(job.plate)}</p>
    <p style="margin:0;font-size:13px;color:#67676C">Peringkat sekarang</p>
    <p style="margin:4px 0 0;font-size:22px;font-weight:700;color:#0068D6">${esc(stage)}</p>
    ${ready ? `<p style="margin:12px 0 0;font-size:13px;color:#67676C">Dijangka siap: ${esc(ready)}</p>` : ''}
    <a href="${esc(link)}" style="display:block;margin-top:20px;background:#0068D6;color:#fff;border-radius:999px;padding:13px;font-size:15px;font-weight:600;text-decoration:none">Semak status penuh</a>
  </div>
  <p style="margin:16px 0 0;font-size:12px;color:#67676C;text-align:center">Dihantar oleh ${esc(workshop.name)} melalui Digital Depot.${workshop.phone ? `<br>Hubungi bengkel: ${esc(workshop.phone)}` : ''}</p>
</div>`,
  }
}

export async function handleNotify(req: Request, client: any, env: Env, fetcher: typeof fetch = fetch) {
  // The same answer whether or not an email goes out, so the reply tells a stranger nothing.
  const done = () => new Response('OK')
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 })
  try {
    const id = (await req.json().catch(() => null))?.job_id
    if (typeof id !== 'string' || !UUID.test(id)) return new Response('Invalid job_id', { status: 400 })

    const { data: job } = await client.from('jobs')
      .select('id, plate, stage, est_completion, archived, customer_email, workshops(name, slug, stages, phone)')
      .eq('id', id).maybeSingle()
    if (!job?.workshops || !job.stage || job.archived || !EMAIL.test(job.customer_email?.trim() ?? '')) return done()

    // Claim this stage first: two calls at once must not send two emails.
    const { error: claimError } = await client.from('job_emails').insert({ job_id: job.id, stage: job.stage })
    if (claimError?.code === '23505') return done()
    if (claimError) throw new Error('Could not record the email')

    const response = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(customerEmail(job, job.workshops, env)),
      signal: AbortSignal.timeout(15000),
    }).catch(() => null)
    if (!response?.ok) {
      // Not sent, so give the stage back: the next move to it may try again.
      await client.from('job_emails').delete().eq('job_id', job.id).eq('stage', job.stage)
      console.error('Customer email refused by Resend:', response?.status ?? 'no answer')
    }
    return done()
  } catch {
    // No customer details in logs.
    console.error('Customer email failed')
    return new Response('Internal Server Error', { status: 500 })
  }
}
