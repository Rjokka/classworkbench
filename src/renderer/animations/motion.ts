import { createTimeline, type Timeline } from 'animejs'

/** 弹窗文字依次出现的固定间隔（毫秒）。 */
export const MODAL_TEXT_STAGGER = 65

/** 先快后慢的缓动曲线（Anime.js v4 内置 ease 名称）。 */
export const EASE_OUT = 'outQuart'
export const EASE_OUT_STRONG = 'outExpo'
export const EASE_OUT_SOFT = 'outCubic'

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function isRenderable(el: Element): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false
  const style = window.getComputedStyle(el)
  return style.display !== 'none' && style.visibility !== 'hidden'
}

/**
 * 收集弹窗中需要依次出现的标题、说明与正文块。
 * 优先使用显式标记 `data-modal-reveal`，否则按标题 + 正文顶层块推断。
 */
export function collectModalRevealTargets(card: HTMLElement): HTMLElement[] {
  const explicit = Array.from(card.querySelectorAll<HTMLElement>('[data-modal-reveal]')).filter(isRenderable)
  if (explicit.length > 0) return explicit

  const head = Array.from(card.querySelectorAll<HTMLElement>('.modal-head h3, .modal-head p')).filter(isRenderable)
  const body = card.querySelector<HTMLElement>('.modal-body')
  if (!body) return head

  let blocks = Array.from(body.children).filter(isRenderable)
  // 若正文只有一个包装层（如 .ai-modal / .confirm-body / 表单），向下展开一层，
  // 让字段、提示与操作区依次出现，而不是整块一起淡入。
  let guard = 0
  while (blocks.length === 1 && guard < 4) {
    const inner = Array.from(blocks[0].children).filter(isRenderable)
    if (inner.length <= 1) break
    blocks = inner
    guard += 1
  }
  return [...head, ...blocks]
}

export interface ModalEnterOptions {
  root: HTMLElement
  card: HTMLElement
  onComplete?: () => void
}

/** 弹窗入场：卡片展开 + 文字以 65ms 间隔依次出现，全部由 Timeline 统一编排。 */
export function playModalEnter({ root, card, onComplete }: ModalEnterOptions): Timeline | null {
  if (prefersReducedMotion()) {
    onComplete?.()
    return null
  }
  const backdrop = root.querySelector<HTMLElement>('.modal-backdrop')
  const targets = collectModalRevealTargets(card)
  // 清除上一次弹窗可能残留的内联样式，确保 .is-entering 初始态生效。
  if (backdrop) {
    backdrop.style.opacity = ''
    backdrop.style.transform = ''
  }
  card.style.opacity = ''
  card.style.transform = ''
  targets.forEach((el) => {
    el.style.opacity = ''
    el.style.transform = ''
    el.setAttribute('data-modal-reveal-item', 'true')
  })

  const tl = createTimeline({
    autoplay: false,
    defaults: { ease: EASE_OUT },
    onComplete: () => {
      root.classList.remove('is-entering')
      targets.forEach((el) => el.removeAttribute('data-modal-reveal-item'))
      onComplete?.()
    }
  })

  tl.label('backdrop', 0)
    .label('card', 0)
    .label('text', 90)
  if (backdrop) {
    tl.add(backdrop, { opacity: [0, 1], duration: 220, ease: 'outQuad' }, 'backdrop')
  }
  tl.add(
    card,
    { opacity: [0, 1], y: [14, 0], scale: [0.94, 1], duration: 380, ease: EASE_OUT_STRONG },
    'card'
  )

  targets.forEach((el, index) => {
    tl.add(
      el,
      { opacity: [0, 1], y: [8, 0], duration: 300, ease: EASE_OUT_SOFT },
      `text+=${index * MODAL_TEXT_STAGGER}`
    )
  })

  tl.play()
  return tl
}

/** 弹窗退场：卡片轻微收拢并淡出。 */
export function playModalExit(root: HTMLElement, card: HTMLElement, onComplete: () => void): Timeline | null {
  if (prefersReducedMotion()) {
    onComplete()
    return null
  }
  const backdrop = root.querySelector<HTMLElement>('.modal-backdrop')
  const tl = createTimeline({
    autoplay: false,
    defaults: { ease: 'inCubic' },
    onComplete
  })
  if (backdrop) {
    tl.add(backdrop, { opacity: 0, duration: 180 }, 0)
  }
  tl.add(card, { opacity: 0, y: 10, scale: 0.96, duration: 190 }, 0)
  tl.play()
  return tl
}
