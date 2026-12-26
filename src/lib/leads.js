import { waNumber } from './quotations.js'

export const LEAD_SOURCES = ['instagram', 'tiktok', 'facebook', 'google', 'whatsapp', 'page', 'other']
const HOUR = 3600_000

// Where a lead stands. Once it has a quotation, the quotation decides.
export function leadState(lead, quote) {
  if (lead.status === 'won' || lead.status === 'lost') return lead.status
  if (quote) return quote.status === 'accepted' ? 'won' : quote.status === 'rejected' ? 'lost' : 'quoted'
  return lead.status
}

export const LEAD_GROUPS = { waiting: ['new'], follow: ['contacted', 'quoted'], done: ['won', 'lost'] }

// Unanswered for an hour, or answered two days ago with nothing since: time to act.
export function leadIsLate(lead, state, now = Date.now()) {
  if (state === 'new') return now - Date.parse(lead.created_at) >= HOUR
  if (state === 'contacted' || state === 'quoted') return now - Date.parse(lead.contacted_at || lead.created_at) >= 48 * HOUR
  return false
}

// Needs the owner now: never answered, or gone quiet.
export const leadIsDue = (lead, state, now) => state === 'new' || leadIsLate(lead, state, now)

// Earlier jobs of the same person, found by phone number however it was typed.
export function pastJobs(lead, jobs) {
  const number = waNumber(lead.phone)
  return number ? jobs.filter(j => waNumber(j.phone) === number) : []
}

export const enquiryUrl = (origin, slug, source) => `${origin}/w/${slug}/tanya${source ? `?dari=${source}` : ''}`
