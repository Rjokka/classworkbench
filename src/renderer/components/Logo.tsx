import type { SVGProps } from 'react'

type LogoMarkProps = Omit<SVGProps<SVGSVGElement>, 'children'> & { size?: number }

/** 正式 Logo 图形：蓝色圆角方块 + 打开的书本。 */
export function LogoMark({ size = 40, ...rest }: LogoMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      role="img"
      aria-label="ClassWorkbench"
      {...rest}
    >
      <defs>
        <linearGradient id="cw-logo-mark-blue" x1="8" y1="4" x2="56" y2="62" gradientUnits="userSpaceOnUse">
          <stop stopColor="#4F97FF" />
          <stop offset="1" stopColor="#2F6FE4" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill="url(#cw-logo-mark-blue)" />
      <rect x="1" y="1" width="62" height="62" rx="17" stroke="#ffffff" strokeOpacity="0.18" strokeWidth="1.2" />
      <path d="M13.5 22.8c5.6-1.8 11.4-1.2 17.3 1.9v21.6c-5.9-3.1-11.7-3.7-17.3-1.9V22.8Z" fill="#ffffff" />
      <path d="M50.5 22.8c-5.6-1.8-11.4-1.2-17.3 1.9v21.6c5.9-3.1 11.7-3.7 17.3-1.9V22.8Z" fill="#ffffff" />
      <g stroke="#3B82F6" strokeWidth="1.8" strokeLinecap="round">
        <path d="M18.2 29.2h8.4" />
        <path d="M18.2 33.8h8.4" />
        <path d="M18.2 38.4h5.6" />
        <path d="M37.4 29.2h8.4" />
        <path d="M37.4 33.8h8.4" />
        <path d="M40.2 38.4h5.6" />
      </g>
    </svg>
  )
}

/** 侧边栏 / 首次进入页品牌组合：图形 + 字标。 */
export function BrandLockup({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand-lockup ${compact ? 'compact' : ''}`}>
      <span className="brand-mark">
        <LogoMark size={compact ? 40 : 44} />
      </span>
      <div className="brand-text">
        <div className="brand-name">ClassWorkbench</div>
        <div className="brand-sub">教师工作台</div>
      </div>
    </div>
  )
}
