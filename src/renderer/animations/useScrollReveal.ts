import { useLayoutEffect, type DependencyList, type RefObject } from 'react'
import { createTimeline, onScroll, type Timeline } from 'animejs'
import { EASE_OUT, prefersReducedMotion } from './motion'

const REVEAL_SELECTOR = [
  '[data-scroll-reveal]',
  '.page-stage .page-head',
  '.page-stage .hero-card',
  '.page-stage .journey-card',
  '.page-stage .panel',
  '.page-stage .empty-card',
  '.page-stage .plan-bar',
  '.page-stage .tab-bar',
  '.page-stage .report-layout',
  '.page-stage .seating-layout'
].join(', ')

function isVisible(el: HTMLElement): boolean {
  const style = window.getComputedStyle(el)
  return style.display !== 'none' && style.visibility !== 'hidden'
}

function collectTargets(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(REVEAL_SELECTOR)).filter(isVisible)
  // 只保留最外层目标，避免父子容器同时位移/淡入。
  return candidates.filter((el) => {
    let parent = el.parentElement
    while (parent && parent !== container) {
      if (candidates.includes(parent)) return false
      parent = parent.parentElement
    }
    return true
  })
}

interface RevealEntry {
  tl: Timeline
  el: HTMLElement
}

/**
 * 使用 Anime.js v4 的 ScrollObserver（onScroll）为页面区块绑定滚动触发 Timeline。
 * - 高级阈值：目标顶部进入容器 92% 处触发，目标底部离开容器 8% 处暂停；
 * - 回调：onEnter / onLeave / onUpdate 同步滚动状态；
 * - 所有动画由 createTimeline 创建，离开页面时统一 revert 清理。
 */
export function useScrollReveal(containerRef: RefObject<HTMLElement | null>, deps: DependencyList) {
  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container || prefersReducedMotion()) return

    const entries: RevealEntry[] = []
    const processed = new WeakSet<HTMLElement>()

    const register = (el: HTMLElement) => {
      processed.add(el)
      el.classList.add('scroll-reveal')
      const tl = createTimeline({
        autoplay: onScroll({
          container,
          target: el,
          axis: 'y',
          enter: { target: 'top+=12%', container: '92%' },
          leave: { target: 'bottom-=8%', container: '8%' },
          sync: 'play pause',
          onEnter: () => {
            el.dataset.scrollState = 'entered'
          },
          onLeave: () => {
            el.dataset.scrollState = 'left'
          },
          onUpdate: (self) => {
            const progress = Math.round(self.progress * 100) / 100
            if (el.dataset.scrollProgress !== String(progress)) {
              el.dataset.scrollProgress = String(progress)
              el.style.setProperty('--reveal-progress', String(progress))
            }
          }
        }),
        defaults: { ease: EASE_OUT }
      })

      tl.label('reveal', 0).add(
        el,
        {
          opacity: [0, 1],
          y: [18, 0],
          scale: [0.988, 1],
          duration: 560,
          ease: EASE_OUT
        },
        'reveal'
      )
      entries.push({ tl, el })
    }

    for (const el of collectTargets(container)) register(el)

    // 页面内容异步加载或切换标签后，为新出现的区块补上滚动动画。
    let scheduled = 0
    const observeNew = () => {
      if (scheduled) return
      scheduled = window.requestAnimationFrame(() => {
        scheduled = 0
        if (!container.isConnected) return
        for (const el of collectTargets(container)) {
          if (!processed.has(el)) register(el)
        }
      })
    }

    const mutationObserver = new MutationObserver(observeNew)
    mutationObserver.observe(container, { childList: true, subtree: true })

    return () => {
      if (scheduled) window.cancelAnimationFrame(scheduled)
      mutationObserver.disconnect()
      for (const { tl, el } of entries) {
        tl.revert()
        el.classList.remove('scroll-reveal')
        el.style.removeProperty('--reveal-progress')
        delete el.dataset.scrollState
        delete el.dataset.scrollProgress
      }
    }
  }, deps)
}
