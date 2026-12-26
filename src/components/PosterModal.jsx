import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader, Share2, X } from 'lucide-react'
import { makePoster } from '../lib/poster'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { useLang } from '../context/LanguageContext'
import { useNotify } from '../context/NotifyContext'

export function PosterModal({ job, photos, workshop, onClose }) {
  const { t } = useLang()
  const { toast } = useNotify()
  const ref = useDialogFocus(onClose)
  const [ordered] = useState(() => [...photos].sort((a, b) => (a.created_at || '').localeCompare(b.created_at || '')))
  const [side, setSide] = useState('after')
  const [pick, setPick] = useState({ before: ordered[0], after: ordered[ordered.length - 1] })
  const [poster, setPoster] = useState(null) // { blob, url }

  useEffect(() => {
    let live = true, url
    setPoster(null)
    makePoster({
      before: pick.before.url, after: pick.after.url,
      labels: [t('poster_before'), t('poster_after')],
      name: workshop?.name || '', logo: workshop?.logo_url,
      line: [job.car, workshop?.phone].filter(Boolean).join(' · '),
    }).then(blob => {
      if (!live) return
      url = URL.createObjectURL(blob)
      setPoster({ blob, url })
    }, () => live && toast.error(t('poster_error')))
    return () => { live = false; if (url) URL.revokeObjectURL(url) }
  }, [pick, job.car, workshop, t, toast])

  const share = async () => {
    const file = new File([poster.blob], `${job.plate || 'poster'}.jpg`, { type: 'image/jpeg' })
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }) }
      catch (e) { if (e.name !== 'AbortError') toast.error(t('poster_error')) }
      return
    }
    Object.assign(document.createElement('a'), { href: poster.url, download: file.name }).click()
  }

  return createPortal(
    <div className="sheet-backdrop fixed inset-0 z-50 flex items-end justify-center bg-ink/40 pt-16 sm:items-center sm:p-4">
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="poster-title"
        className="sheet flex max-h-[calc(100dvh-4rem)] w-full flex-col rounded-t-2xl bg-surface-card shadow-xl sm:max-w-md sm:rounded-2xl">
        <div className="flex flex-shrink-0 items-center justify-between border-b border-hairline px-5 py-3">
          <h3 id="poster-title" className="font-display font-bold text-ink">{t('poster_title')}</h3>
          <button onClick={onClose} aria-label={t('ui_close')} className="flex h-11 w-11 items-center justify-center rounded-full text-mute hover:bg-canvas">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <div className="mx-auto flex aspect-[4/5] max-h-[45dvh] items-center justify-center overflow-hidden rounded-xl bg-canvas">
            {poster
              ? <img src={poster.url} alt={t('poster_title')} className="h-full w-full object-contain" />
              : <Loader className="h-6 w-6 animate-spin text-mute" aria-hidden="true" />}
          </div>

          <div className="segmented">
            {['before', 'after'].map(s => (
              <button key={s} type="button" aria-pressed={side === s} onClick={() => setSide(s)}
                className={`segmented-item ${side === s ? 'segmented-item-on' : ''}`}>{t(`poster_${s}`)}</button>
            ))}
          </div>
          <div className="grid grid-cols-5 gap-2">
            {ordered.map((p, i) => (
              <button key={p.id} type="button" aria-pressed={pick[side].id === p.id} aria-label={`${t(`poster_${side}`)}: ${i + 1}`}
                onClick={() => setPick(old => ({ ...old, [side]: p }))}
                className={`overflow-hidden rounded-lg border-2 ${pick[side].id === p.id ? 'border-primary' : 'border-transparent'}`}>
                <img src={p.url} alt="" loading="lazy" decoding="async" className="aspect-square w-full object-cover" />
              </button>
            ))}
          </div>
          <p className="text-xs text-mute">{t('poster_hint')}</p>
        </div>

        <div className="flex-shrink-0 border-t border-hairline px-5 pb-5 pt-3">
          <button onClick={share} disabled={!poster}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-primary py-3 text-sm font-semibold text-white transition-colors hover:bg-primary-deep disabled:opacity-50">
            <Share2 className="h-4 w-4" aria-hidden="true" /> {t('poster_share')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
