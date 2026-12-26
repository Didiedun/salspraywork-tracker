// "Maybank · 5140 1234 5678 · Nama Pemilik", or '' while no account number is saved.
export const bankLine = (w) =>
  w?.bank_account ? [w.bank_name, w.bank_account, w.bank_holder].filter(Boolean).join(' · ') : ''

// What the owner typed, as an https address, or null when it isn't one. It becomes a
// link on the customer page, so nothing but https may get through.
export function webLink(typed) {
  const text = (typed || '').trim()
  if (!text) return null
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text.replace(/^http:/i, 'https:') : `https://${text}`)
    return url.protocol === 'https:' && url.hostname.includes('.') ? url.href : null
  } catch { return null }
}

export const isAccountNumber = (text) => /^[0-9][0-9 -]{4,29}$/.test(text)
