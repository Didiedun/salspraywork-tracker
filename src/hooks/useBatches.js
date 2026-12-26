import { useCallback, useState } from 'react'

// Long lists: draw the first batch, then more as the end comes near. Drawing every job card
// at once froze phones on the finished-jobs tab and on every search keystroke.
// Render <div key={shown.length} ref={endRef} /> after the list while hasMore is true.
// resetKey: any string that changes when the list should start from the top again.
export function useBatches(items, resetKey, size = 20) {
  const [state, setState] = useState({ key: resetKey, n: size })
  const n = state.key === resetKey ? state.n : size
  const endRef = useCallback((node) => {
    if (!node) return
    const seen = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setState({ key: resetKey, n: n + size })
    }, { rootMargin: '1000px' })
    seen.observe(node)
    return () => seen.disconnect()
  }, [resetKey, n, size])
  return { shown: items.slice(0, n), hasMore: items.length > n, endRef }
}
