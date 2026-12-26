// A before/after picture the workshop can post: 1080×1350, Instagram's portrait size.
// Drawn on the phone itself, so it costs nothing and no photo leaves the device.
const W = 1080, H = 1350, BAR = 190, GAP = 6
const FONT = '-apple-system, system-ui, "Segoe UI", Roboto, sans-serif'

// The part of a picture that fills a box, cropped evenly (like CSS object-fit: cover).
export function cover(iw, ih, w, h) {
  const scale = Math.max(w / iw, h / ih)
  return [(iw - w / scale) / 2, (ih - h / scale) / 2, w / scale, h / scale]
}

// Side by side for upright photos, stacked for wide ones: whichever crops less.
export function boxes(images) {
  const area = H - BAR
  const stacked = [[0, 0, W, (area - GAP) / 2], [0, (area + GAP) / 2, W, (area - GAP) / 2]]
  const beside  = [[0, 0, (W - GAP) / 2, area], [(W + GAP) / 2, 0, (W - GAP) / 2, area]]
  const kept = (layout) => images.reduce((sum, { width, height }, i) => {
    const ratio = (width / height) / (layout[i][2] / layout[i][3])
    return sum + Math.min(ratio, 1 / ratio)
  }, 0)
  return kept(beside) > kept(stacked) ? beside : stacked
}

const load = (src) => new Promise((resolve, reject) => {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => resolve(img)
  img.onerror = () => reject(new Error('image'))
  img.src = src
})

export async function makePoster({ before, after, labels, name, logo, line }) {
  const photos = await Promise.all([load(before), load(after)])
  const mark = logo ? await load(logo).catch(() => null) : null
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H })
  const c = canvas.getContext('2d')
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H)
  c.textBaseline = 'middle'

  boxes(photos).forEach(([x, y, w, h], i) => {
    c.drawImage(photos[i], ...cover(photos[i].width, photos[i].height, w, h), x, y, w, h)
    c.font = `700 34px ${FONT}`
    const pill = c.measureText(labels[i]).width + 48
    c.fillStyle = i ? '#0B5E78' : 'rgba(20,27,31,.78)'
    c.beginPath(); c.roundRect(x + 28, y + 28, pill, 64, 32); c.fill()
    c.fillStyle = '#ffffff'; c.fillText(labels[i], x + 52, y + 61)
  })

  const mid = H - BAR / 2
  c.save(); c.beginPath(); c.arc(100, mid, 56, 0, Math.PI * 2); c.clip()
  c.fillStyle = '#0B5E78'; c.fillRect(44, mid - 56, 112, 112)
  if (mark) c.drawImage(mark, ...cover(mark.width, mark.height, 112, 112), 44, mid - 56, 112, 112)
  c.restore()
  if (!mark) {
    c.fillStyle = '#ffffff'; c.font = `700 52px ${FONT}`; c.textAlign = 'center'
    c.fillText((name || 'D')[0].toUpperCase(), 100, mid + 3); c.textAlign = 'left'
  }
  // The last argument squeezes a long name instead of letting it run off the picture.
  c.fillStyle = '#141B1F'; c.font = `700 44px ${FONT}`; c.fillText(name, 184, mid - 24, 850)
  c.fillStyle = '#56626A'; c.font = `400 30px ${FONT}`; c.fillText(line, 184, mid + 30, 600)
  c.fillStyle = '#7A868D'; c.font = `400 24px ${FONT}`; c.textAlign = 'right'; c.fillText('digitaldepot.my', W - 44, mid + 31)

  return new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('image'))), 'image/jpeg', 0.9))
}
