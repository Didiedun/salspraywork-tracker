import { calcContributions } from './payroll'

// Plain rules for the staff page; no screen code here so they can be tested.
export const STAFF_STATUSES = ['permanent', 'contract', 'probation', 'left']
export const ENDING_DAYS = 60

const toDate = (s) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d) }

export const statusOf = (e) => e.status === 'inactive' ? 'left' : e.employment_status || 'permanent'

export const daysUntil = (date, now = new Date()) =>
  Math.round((toDate(date) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000)

// Whole years and months worked, up to the last day for someone who has left.
export function tenure(start, end, now = new Date()) {
  if (!start) return null
  const a = toDate(start), b = end ? toDate(end) : now
  const months = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0)
  return months < 0 ? null : { years: Math.floor(months / 12), months: months % 12 }
}

// Days left on a contract or probation; negative once it has passed. null = nothing to watch.
export const endsIn = (e, now) =>
  ['contract', 'probation'].includes(statusOf(e)) && e.contract_end ? daysUntil(e.contract_end, now) : null

// What still has to be filled in before pay and the EPF/SOCSO files are complete.
export function missingFields(e) {
  const need = ['ic_number', 'phone', 'position', 'start_date', 'bank_name', 'bank_account']
  if (e.is_epf !== false) need.push('epf_number')
  if (e.is_socso !== false) need.push('socso_number')
  if (['contract', 'probation'].includes(e.employment_status)) need.push('contract_end')
  const missing = need.filter(k => !String(e[k] ?? '').trim())
  return Number(e.basic_salary) > 0 ? missing : ['basic_salary', ...missing]
}

export function employerShare(e) {
  const c = calcContributions(Number(e.basic_salary) || 0, e.is_epf !== false, e.is_socso !== false, e.is_eis !== false)
  return c.epf_employer + c.socso_employer + c.eis_employer
}

export function staffSummary(all, now) {
  const active = all.filter(e => statusOf(e) !== 'left')
  const ending = active.map(e => ({ e, days: endsIn(e, now) })).filter(x => x.days !== null && x.days <= ENDING_DAYS)
    .sort((a, b) => a.days - b.days)
  const salary = active.reduce((sum, e) => sum + (Number(e.basic_salary) || 0), 0)
  const share = active.reduce((sum, e) => sum + employerShare(e), 0)
  return { active: active.length, incomplete: active.filter(e => missingFields(e).length).length, ending, salary, share, total: salary + share }
}

// Logins that still work although everyone they belong to has left. One login can sit on
// several records; it stays open while any of those people still works here.
export const openLogins = (all, members) => members
  .map(({ user_id }) => ({ user_id, people: all.filter(e => e.user_id === user_id) }))
  .filter(({ people }) => people.length > 0 && people.every(e => statusOf(e) === 'left'))

export function matchesStaff(e, query) {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const digits = q.replace(/\D/g, '')
  return [e.name, e.staff_no, e.position].some(v => v?.toLowerCase().includes(q))
    || (digits.length > 2 && [e.phone, e.ic_number].some(v => v?.replace(/\D/g, '').includes(digits)))
}

// A small square photo, kept in the staff record itself instead of public file storage.
export async function staffPhoto(file, size = 192) {
  const img = await createImageBitmap(file)
  const side = Math.min(img.width, img.height)
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size })
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size)
  // Slightly above the middle: faces are, in portrait photos.
  ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 3, side, side, 0, 0, size, size)
  img.close?.()
  return canvas.toDataURL('image/jpeg', 0.8)
}
