// Dates are plain YYYY-MM-DD strings, so they compare as text and no time zone can shift them.
export const today = () => new Date().toLocaleDateString('en-CA')

export function addMonths(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m + n, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, lastDay))).toISOString().slice(0, 10)
}

// Counted from the day the car goes back to the customer, never from a date already past.
export const warrantyEnd = (months, estCompletion, now = today()) =>
  addMonths(estCompletion > now ? estCompletion : now, months)

export const underWarranty = (job, now = today()) => !!job?.warranty_until && job.warranty_until >= now
