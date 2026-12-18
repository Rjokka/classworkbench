import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type DependencyList,
  type FocusEvent,
  type PointerEvent,
  type RefObject
} from 'react'
import { createTimeline, type Timeline } from 'animejs'
import { EASE_OUT, prefersReducedMotion } from './motion'

interface SlidingHighlightOptions {
  /** 可跟随的选项选择器（如 .nav-item）。 */
  itemSelector: string
  /** 当前激活项选择器（如 .nav-item.active）。 */
  activeSelector: string
}

interface SlidingHighlightResult<T extends HTMLElement> {
  containerRef: RefObject<T | null>
  gliderRef: RefObject<HTMLSpanElement | null>
  onPointerMove: (e: PointerEvent<T>) => void
  onPointerLeave: () => void
  onPointerCancel: () => void
  onFocus: (e: FocusEvent<T>) => void
  onBlur: (e: FocusEvent<T>) => void
}

/**
 * 导航背景悬浮跟随 + 离开时吸附回当前激活项。
 * 所有位移/尺寸/透明度变化均由 Anime.js Timeline 统一控制。
 */
export function useSlidingHighlight<T extends HTMLElement>(
  options: SlidingHighlightOptions,
  deps: DependencyList
): SlidingHighlightResult<T> {
  const containerRef = useRef<T | null>(null)
  const gliderRef = useRef<HTMLSpanElement | null>(null)
  const timelineRef = useRef<Timeline | null>(null)
  const hoveredRef = useRef<HTMLElement | null>(null)
  const initializedRef = useRef(false)

  const getActive = useCallback((): HTMLElement | null => {
    return containerRef.current?.querySelector<HTMLElement>(options.activeSelector) ?? null
  }, [options.activeSelector])

  const measure = useCallback((item: HTMLElement) => {
    const container = containerRef.current
    if (!container) return null
    const containerRect = container.getBoundingClientRect()
    const itemRect = item.getBoundingClientRect()
    return {
      x: itemRect.left - containerRect.left + container.scrollLeft,
      y: itemRect.top - containerRect.top + container.scrollTop,
      width: itemRect.width,
      height: itemRect.height
    }
  }, [])

  const placeImmediately = useCallback(
    (item: HTMLElement | null) => {
      const glider = gliderRef.current
      if (!glider) return
      if (!item) {
        glider.style.opacity = '0'
        return
      }
      const rect = measure(item)
      if (!rect) return
      glider.style.opacity = '1'
      glider.style.width = `${rect.width}px`
      glider.style.height = `${rect.height}px`
      glider.style.transform = `translate3d(${rect.x}px, ${rect.y}px, 0)`
    },
    [measure]
  )

  const animateTo = useCallback(
    (item: HTMLElement | null, duration: number, ease: string, show = true) => {
      const glider = gliderRef.current
      if (!glider) return
      timelineRef.current?.cancel()

      if (prefersReducedMotion()) {
        placeImmediately(show ? item : null)
        return
      }

      const tl = createTimeline({ autoplay: false, defaults: { ease } })
      if (!item || !show) {
        tl.add(glider, { opacity: 0, duration: 140 }, 0)
      } else {
        const rect = measure(item)
        if (!rect) return
        tl.add(
          glider,
          {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
            opacity: 1,
            duration
          },
          0
        )
      }
      tl.play()
      timelineRef.current = tl
    },
    [measure, placeImmediately]
  )

  // 激活项变化 / 布局变化时定位；首次渲染立即落位，之后平滑滑动。
  useLayoutEffect(() => {
    const active = getActive()
    if (!initializedRef.current) {
      placeImmediately(active)
      initializedRef.current = true
      return
    }
    hoveredRef.current = null
    animateTo(active, 300, EASE_OUT, Boolean(active))
  }, deps)

  // 容器尺寸变化（如导航角标数量变化）时重新贴合。
  useEffect(() => {
    const container = containerRef.current
    if (!container || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      const target = hoveredRef.current ?? getActive()
      timelineRef.current?.cancel()
      placeImmediately(target)
    })
    observer.observe(container)
    Array.from(container.querySelectorAll<HTMLElement>(options.itemSelector)).forEach((item) => observer.observe(item))
    return () => observer.disconnect()
  }, [getActive, options.itemSelector, placeImmediately])

  useEffect(() => {
    return () => {
      timelineRef.current?.cancel()
    }
  }, [])

  const onPointerMove = useCallback(
    (e: PointerEvent<T>) => {
      if (e.pointerType === 'touch') return
      const item = (e.target as HTMLElement).closest<HTMLElement>(options.itemSelector)
      if (!item || !e.currentTarget.contains(item)) return
      if (hoveredRef.current === item) return
      hoveredRef.current = item
      animateTo(item, 180, EASE_OUT)
    },
    [animateTo, options.itemSelector]
  )

  const snapBack = useCallback(() => {
    hoveredRef.current = null
    const active = getActive()
    animateTo(active, 320, 'outExpo', Boolean(active))
  }, [animateTo, getActive])

  const onFocus = useCallback(
    (e: FocusEvent<T>) => {
      const item = (e.target as HTMLElement).closest<HTMLElement>(options.itemSelector)
      if (!item || !e.currentTarget.contains(item)) return
      hoveredRef.current = item
      animateTo(item, 200, EASE_OUT)
    },
    [animateTo, options.itemSelector]
  )

  const onBlur = useCallback(
    (e: FocusEvent<T>) => {
      if (e.relatedTarget && e.currentTarget.contains(e.relatedTarget as Node)) return
      snapBack()
    },
    [snapBack]
  )

  return {
    containerRef,
    gliderRef,
    onPointerMove,
    onPointerLeave: snapBack,
    onPointerCancel: snapBack,
    onFocus,
    onBlur
  }
}
