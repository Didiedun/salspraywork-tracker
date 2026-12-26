// Rules for the chat page. The server applies the same limits again before anything is sent
// (whatsapp_book in 20261227200000_whatsapp_inbox.sql).
export const FREE_REPLIES = 1000
const WINDOW = (23 * 60 + 55) * 60_000

// 012-345 6789, +60 12-345 6789 and 60123456789 are one person.
export const phoneKey = (phone) => (phone || '').replace(/\D/g, '').replace(/^60/, '').replace(/^0+/, '')

export const prettyPhone = (digits) =>
  /^601\d{8,9}$/.test(digits) ? `0${digits.slice(2, 4)}-${digits.slice(4, 7)} ${digits.slice(7)}` : `+${digits}`

// Cars still in the workshop first, then the newest.
export const jobsOf = (phone, jobs) => {
  const key = phoneKey(phone)
  return key.length < 8 ? [] : jobs.filter(job => phoneKey(job.phone) === key)
    .sort((a, b) => a.archived - b.archived || Date.parse(b.created_at) - Date.parse(a.created_at))
}

// Customers have something saved or a car here; anyone else is only a number until they are added.
export function sortChats(chats, jobs) {
  const customers = [], strangers = []
  for (const chat of chats) {
    const cars = jobsOf(chat.phone, jobs)
    if (chat.last_kind || cars.length) customers.push({ ...chat, cars, title: cars.find(c => c.owner)?.owner || chat.name || prettyPhone(chat.phone) })
    else if (!chat.hidden) strangers.push({ ...chat, cars, title: chat.name || prettyPhone(chat.phone) })
  }
  return { customers, strangers }
}

// Why a reply cannot go out from here, or null when it can.
export function replyBlock(chat, used, now = Date.now()) {
  if (used >= FREE_REPLIES) return 'limit'
  return chat.last_in_at && now - Date.parse(chat.last_in_at) < WINDOW ? null : 'closed'
}
