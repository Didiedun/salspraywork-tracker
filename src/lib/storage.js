// Files in the public "attachments" bucket: logos/<workshop_id>/…, photos/<job_id>/…
// and receipts/<job_id>/…. The bucket is public, so a file stays reachable by its link
// until it is removed from storage; deleting only the database row is not enough.
// Callers pass the bucket (supabase.storage.from('attachments')).

const MARKER = '/object/public/attachments/'
const OUR_FOLDERS = ['logos', 'photos', 'receipts']

// Storage path of a file we uploaded, from its public URL. Anything else (an external
// URL, another bucket or folder) is never deleted.
export function attachmentPath(url, folders = OUR_FOLDERS) {
  const i = typeof url === 'string' ? url.indexOf(MARKER) : -1
  if (i === -1) return null
  let path
  try { path = decodeURIComponent(url.slice(i + MARKER.length).split(/[?#]/)[0]) } catch { return null }
  if (!path || path.split('/').includes('..')) return null
  return folders.some(f => path.startsWith(`${f}/`)) ? path : null
}

// Best effort: a failed clean-up must never undo or block the delete that came first.
export async function removeAttachmentFiles(bucket, urls) {
  const paths = [...new Set(urls.map(u => attachmentPath(u)).filter(Boolean))]
  if (paths.length === 0) return []
  try { await bucket.remove(paths) } catch { /* ignore */ }
  return paths
}

// Phone photos arrive at 3–8 MB each and filled the free 1 GB bucket. 1600 px on the
// longest side is still clear full-screen and as before/after proof, at about a tenth
// of the size. scripts/shrink-photos.mjs uses the same limit for older photos.
export const MAX_SIDE = 1600

export function fitWithin(width, height) {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height))
  return [width, height].map(n => Math.max(1, Math.round(n * scale)))
}

// The photo on a canvas, at most MAX_SIDE long. An <img> is used because it applies the
// phone's rotation.
export async function drawSmall(file) {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    // Not img.decode(): Safari can reject it for very large photos.
    await new Promise((ok, fail) => { img.onload = ok; img.onerror = () => fail(new Error('cannot read image')); img.src = url })
    const canvas = document.createElement('canvas')
    ;[canvas.width, canvas.height] = fitWithin(img.naturalWidth, img.naturalHeight)
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally { URL.revokeObjectURL(url) }
}

// Whether every browser can show this picture. Read from its first bytes, because an
// iPhone photo (HEIC, Apple devices only) can carry any name, such as logo.webp.
export async function opensEverywhere(file) {
  const head = String.fromCharCode(...new Uint8Array(await file.slice(0, 12).arrayBuffer()))
  return /^(\xff\xd8\xff|\x89PNG|GIF8|RIFF[^]{4}WEBP)/.test(head)
}

// The photo smaller, as a JPEG, which also drops the camera's hidden data such as GPS
// location (the attachments bucket is public). Fails if this browser can't read it.
export async function toJpeg(file) {
  const canvas = await drawSmall(file)
  const small = await new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.8))
  if (!small) throw new Error('cannot save image')
  return small
}

async function shrinkPhoto(file) {
  const small = await toJpeg(file)
  return small.size < file.size || !await opensEverywhere(file) ? small : file
}

// The smaller photo and its file ending. A file the browser cannot shrink (e.g. HEIC
// outside Safari) is kept as it is: losing the photo is worse.
async function prepare(original, shrink) {
  const file = await shrink(original).catch(() => original)
  return [file, file === original ? (original.name.split('.').pop() || 'jpg').toLowerCase() : 'jpg']
}

// Expense receipts have a bucket of their own, private to the owner: <workshop id>/<random>.
export async function uploadReceipt(bucket, workshopId, original, shrink = shrinkPhoto) {
  const [file, ext] = await prepare(original, shrink)
  const path = `${workshopId}/${crypto.randomUUID()}.${ext}`
  const { error } = await bucket.upload(path, file)
  if (error) throw error
  return path
}

// Upload a job photo or receipt and record it. If recording fails, the file is removed
// again so nothing is left behind that no job points to.
export async function uploadJobFile(bucket, job, original, type, addAttachment, shrink = shrinkPhoto) {
  const [file, ext] = await prepare(original, shrink)
  const path = `${type === 'photo' ? 'photos' : 'receipts'}/${job.id}/${Date.now()}.${ext}`
  const { error: upErr } = await bucket.upload(path, file)
  if (upErr) throw upErr
  const { data: { publicUrl } } = bucket.getPublicUrl(path)
  try {
    return await addAttachment(job.id, publicUrl, type, '', type === 'photo' ? job.stage : '')
  } catch (e) {
    try { await bucket.remove([path]) } catch { /* ignore */ }
    throw e
  }
}

// Uploads one after another (a phone on workshop Wi-Fi copes better than with ten at once).
// One bad photo does not stop the rest; returns the errors.
export async function uploadEach(files, upload, onProgress = () => {}) {
  const errors = []
  for (const [i, file] of files.entries()) {
    onProgress(i + 1, files.length)
    try { await upload(file) } catch (e) { errors.push(e) }
  }
  return errors
}
