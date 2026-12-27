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

// Everyone who wrote, newest first as the server sends them. "waiting" = theirs is the last message.
export const listChats = (chats, jobs) => chats.filter(chat => !chat.hidden).map(chat => {
  const cars = jobsOf(chat.phone, jobs)
  return { ...chat, cars, title: cars.find(c => c.owner)?.owner || chat.name || prettyPhone(chat.phone),
    waiting: !!chat.last_in_at && Date.parse(chat.last_in_at) >= Date.parse(chat.last_at) }
})

// What a quotation started from a chat already knows. With several cars the owner types the
// plate: a guess could put the wrong one on the price.
export const quoteStart = ({ phone, name, cars }) => {
  const car = new Set(cars.map(c => c.plate)).size === 1 ? cars[0] : null
  return { customer_name: cars.find(c => c.owner)?.owner || name || '', customer_phone: prettyPhone(phone), plate: car?.plate || '', car: car?.car || '' }
}

// Why a reply cannot go out from here, or null when it can.
export function replyBlock(chat, used, planEnded = false) {
  if (planEnded) return 'plan'
  if (used >= FREE_REPLIES) return 'limit'
  return chat.last_in_at && Date.now() - Date.parse(chat.last_in_at) < WINDOW ? null : 'closed'
}
