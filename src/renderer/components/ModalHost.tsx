import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import type { Timeline } from 'animejs'
import type { ModalOptions } from '../state'
import { playModalEnter, playModalExit, prefersReducedMotion } from '../animations/motion'

/**
 * 弹窗宿主：统一处理入场卡片展开 + 文字 65ms 依次出现，以及退场动画。
 * 关闭动作先播放 Timeline，结束后再通知状态层卸载弹窗。
 */
export function ModalHost({ modal, onClose }: { modal: ModalOptions; onClose: () => void }) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const cardRef = useRef<HTMLDivElement | null>(null)
  const enterTlRef = useRef<Timeline | null>(null)
  const exitTlRef = useRef<Timeline | null>(null)
  const closingRef = useRef(false)

  const requestClose = useCallback(() => {
    if (closingRef.current) return
    closingRef.current = true
    enterTlRef.current?.cancel()
    const root = rootRef.current
    const card = cardRef.current
    if (!root || !card || prefersReducedMotion()) {
      onClose()
      return
    }
    root.classList.add('is-closing')
    exitTlRef.current = playModalExit(root, card, () => {
      root.classList.remove('is-closing')
      onClose()
    })
  }, [onClose])

  useLayoutEffect(() => {
    const root = rootRef.current
    const card = cardRef.current
    if (!root || !card) return
    closingRef.current = false
    root.classList.remove('is-closing')
    enterTlRef.current?.cancel()
    exitTlRef.current?.cancel()

    if (prefersReducedMotion()) {
      root.classList.remove('is-entering')
      return
    }
    root.classList.add('is-entering')
    enterTlRef.current = playModalEnter({ root, card })

    return () => {
      enterTlRef.current?.cancel()
      exitTlRef.current?.cancel()
      root.classList.remove('is-entering', 'is-closing')
    }
  }, [modal])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        requestClose()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [requestClose])

  return (
    <div ref={rootRef} className="modal-root" role="dialog" aria-modal="true">
      <div className="modal-backdrop" onClick={requestClose} />
      <div ref={cardRef} className={`modal-card modal-${modal.size ?? 'md'}`}>
        <div className="modal-head">
          <div>
            <h3>{modal.title}</h3>
            {modal.subtitle && <p>{modal.subtitle}</p>}
          </div>
          <button className="modal-close" type="button" aria-label="关闭" onClick={requestClose}>
            ×
          </button>
        </div>
        <div className="modal-body">{typeof modal.body === 'function' ? modal.body(requestClose) : modal.body}</div>
      </div>
    </div>
  )
}
