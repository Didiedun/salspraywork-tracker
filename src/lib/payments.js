const DAY = 86400000

// ToyyibPay's confirmation can get lost on the way: a workshop paid for its plan and the
// app kept saying it had not. So the app also asks, once per visit, about payments that
// are still open. Returns the total confirmed just now (0 = nothing new, or no answer).
export async function confirmOpenPayments(supabase, now = Date.now()) {
  const { count } = await supabase.from('payments').select('id', { count: 'exact', head: true })
    .eq('status', 'pending').not('gateway_ref', 'is', null)
    .gte('created_at', new Date(now - 90 * DAY).toISOString())
  if (!count) return 0
  const { data } = await supabase.functions.invoke('check-payment', { body: {} })
  return (data?.settled ?? []).reduce((sum, amount) => sum + Number(amount), 0)
}
