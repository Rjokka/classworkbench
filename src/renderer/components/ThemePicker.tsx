import { useEffect, useRef, useState } from 'react'
import { DEFAULT_ACCENT, THEME_PRESETS, getSavedAccent, saveAccentColor } from '../theme'
import { IconPalette } from './Icons'

export function ThemeSwatches({ compact = false }: { compact?: boolean }) {
  const [color, setColor] = useState(() => getSavedAccent())

  const choose = (next: string) => {
    setColor(saveAccentColor(next))
  }

  return (
    <div className={`theme-swatches ${compact ? 'compact' : ''}`}>
      <div className="theme-swatch-row">
        {THEME_PRESETS.map((p) => (
          <button
            key={p.color}
            type="button"
            className={`theme-swatch ${color.toLowerCase() === p.color.toLowerCase() ? 'active' : ''}`}
            style={{ background: p.color }}
            title={p.name}
            aria-label={`主题色：${p.name}`}
            onClick={() => choose(p.color)}
          >
            {color.toLowerCase() === p.color.toLowerCase() && <span className="theme-swatch-check" />}
          </button>
        ))}
      </div>
      <label className="theme-custom">
        <span>自定义</span>
        <input
          type="color"
          value={color}
          onChange={(e) => choose(e.target.value)}
          aria-label="自定义主题色"
        />
        <code>{color.toUpperCase()}</code>
        {color.toLowerCase() !== DEFAULT_ACCENT && (
          <button className="link-btn" type="button" onClick={() => choose(DEFAULT_ACCENT)}>
            恢复默认
          </button>
        )}
      </label>
    </div>
  )
}

export function ThemePicker() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="theme-picker" ref={ref}>
      <button
        type="button"
        className={`icon-btn theme-trigger ${open ? 'active' : ''}`}
        title="主题色"
        aria-label="主题色"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <IconPalette size={17} />
      </button>
      {open && (
        <div className="theme-popover">
          <div className="theme-popover-title">主题色</div>
          <ThemeSwatches compact />
        </div>
      )}
    </div>
  )
}
