export interface ThemePreset {
  name: string
  color: string
}

export const DEFAULT_ACCENT = '#3b82f6'

export const THEME_PRESETS: ThemePreset[] = [
  { name: '晴空蓝', color: '#3b82f6' },
  { name: '湖水蓝', color: '#0ea5e9' },
  { name: '靛青', color: '#4f6ef7' },
  { name: '紫藤', color: '#7c6cf2' },
  { name: '玫瑰', color: '#ec6f9e' },
  { name: '暖杏', color: '#f08a5d' }
]

const STORAGE_KEY = 'classworkbench.accentColor'

function clamp(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)))
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)]
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => clamp(v).toString(16).padStart(2, '0')).join('')}`
}

function mix(a: string, b: string, ratioA: number): string {
  const [r1, g1, b1] = hexToRgb(a)
  const [r2, g2, b2] = hexToRgb(b)
  return rgbToHex(r1 * ratioA + r2 * (1 - ratioA), g1 * ratioA + g2 * (1 - ratioA), b1 * ratioA + b2 * (1 - ratioA))
}

export function normalizeHex(input: string): string | null {
  const value = String(input ?? '').trim()
  if (/^#[0-9a-fA-F]{6}$/.test(value)) return value.toLowerCase()
  if (/^#[0-9a-fA-F]{3}$/.test(value)) {
    return `#${value
      .slice(1)
      .split('')
      .map((c) => c + c)
      .join('')}`.toLowerCase()
  }
  return null
}

export function getSavedAccent(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return (saved && normalizeHex(saved)) || DEFAULT_ACCENT
  } catch {
    return DEFAULT_ACCENT
  }
}

export function applyAccentColor(color: string): string {
  const hex = normalizeHex(color) ?? DEFAULT_ACCENT
  const [r, g, b] = hexToRgb(hex)
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  const root = document.documentElement
  const vars: Record<string, string> = {
    '--primary': hex,
    '--primary-dark': mix(hex, '#0f1b33', 0.82),
    '--primary-soft': mix(hex, '#ffffff', 0.1),
    '--primary-soft-2': mix(hex, '#ffffff', 0.19),
    '--primary-line': mix(hex, '#ffffff', 0.3),
    '--primary-line-strong': mix(hex, '#ffffff', 0.5),
    '--primary-rgb': `${r}, ${g}, ${b}`,
    '--on-primary': luminance > 0.62 ? '#0f1b33' : '#ffffff',
    '--bg': mix(hex, '#f5f8fd', 0.055),
    '--bg-2': mix(hex, '#edf3fb', 0.1),
    '--surface-soft': mix(hex, '#ffffff', 0.035),
    '--line': mix(hex, '#e3eaf3', 0.1),
    '--ink': '#172335',
    '--ink-2': '#35465c',
    '--muted': '#5e7088',
    '--muted-2': '#8494a8'
  }
  for (const [key, value] of Object.entries(vars)) root.style.setProperty(key, value)
  return hex
}

export function saveAccentColor(color: string): string {
  const hex = applyAccentColor(color)
  try {
    localStorage.setItem(STORAGE_KEY, hex)
  } catch {
    /* ignore */
  }
  return hex
}
