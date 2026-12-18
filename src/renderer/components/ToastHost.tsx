import { useEffect, useRef } from 'react'
import { createTimeline, type Timeline } from 'animejs'
import type { ToastItem } from '../state'
import { EASE_OUT, prefersReducedMotion } from '../animations/motion'

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const tlRef = useRef<Timeline | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    if (prefersReducedMotion()) {
      const timer = window.setTimeout(() => onDismiss(item.id), 3600)
      return () => window.clearTimeout(timer)
    }

    const enter = createTimeline({ autoplay: false, defaults: { ease: EASE_OUT } })
    enter.add(el, { opacity: [0, 1], x: [18, 0], duration: 280 }, 0).play()
    tlRef.current = enter

    const timer = window.setTimeout(() => {
      const exit = createTimeline({
        autoplay: false,
        defaults: { ease: 'inCubic' },
        onComplete: () => onDismiss(item.id)
      })
      exit.add(el, { opacity: 0, x: 14, duration: 180 }, 0).play()
      tlRef.current = exit
    }, 3200)

    return () => {
      window.clearTimeout(timer)
      tlRef.current?.cancel()
    }
  }, [item.id, onDismiss])

  return (
    <div ref={ref} className={`toast toast-${item.kind}`}>
      {item.message}
    </div>
  )
}

export function ToastHost({ toasts, onDismiss }: { toasts: ToastItem[]; onDismiss: (id: number) => void }) {
  return (
    <div className="toast-root" aria-live="polite">
      {toasts.map((t) => (
        <ToastCard key={t.id} item={t} onDismiss={onDismiss} />
      ))}
    </div>
  )
}
