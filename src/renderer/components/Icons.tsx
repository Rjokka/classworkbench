import type { ReactNode, SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement> & { size?: number }

function Base({ size = 18, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  )
}

export const IconHome = (p: IconProps) => (
  <Base {...p}>
    <path d="M3.5 10.5 12 3.8l8.5 6.7" />
    <path d="M5.5 9.5v10h13v-10" />
    <path d="M9.5 19.5v-6h5v6" />
  </Base>
)
export const IconUpload = (p: IconProps) => (
  <Base {...p}>
    <path d="M12 15V4" />
    <path d="m7.5 8.5 4.5-4.5 4.5 4.5" />
    <path d="M4 14.5v4.2c0 .7.6 1.3 1.3 1.3h13.4c.7 0 1.3-.6 1.3-1.3v-4.2" />
  </Base>
)
export const IconFile = (p: IconProps) => (
  <Base {...p}>
    <path d="M6 3.5h9l3 3v14H6z" />
    <path d="M15 3.5v3h3" />
    <path d="M9 12.5h6M9 16h4M9 9h2" />
  </Base>
)
export const IconSeat = (p: IconProps) => (
  <Base {...p}>
    <rect x="3.5" y="4" width="7" height="6" rx="1.4" />
    <rect x="13.5" y="4" width="7" height="6" rx="1.4" />
    <rect x="3.5" y="14" width="7" height="6" rx="1.4" />
    <rect x="13.5" y="14" width="7" height="6" rx="1.4" />
  </Base>
)
export const IconSettings = (p: IconProps) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
  </Base>
)
export const IconShield = (p: IconProps) => (
  <Base {...p}>
    <path d="M12 3.5 5 6.5v5.2c0 4.1 2.9 7.6 7 8.8 4.1-1.2 7-4.7 7-8.8V6.5l-7-3Z" />
    <path d="m9 12 2.1 2.1L15.2 10" />
  </Base>
)
export const IconLock = (p: IconProps) => (
  <Base {...p}>
    <rect x="5" y="10.5" width="14" height="10" rx="2.2" />
    <path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7" />
    <path d="M12 14.5v2.5" />
  </Base>
)
export const IconUnlock = (p: IconProps) => (
  <Base {...p}>
    <rect x="5" y="10.5" width="14" height="10" rx="2.2" />
    <path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 6.6-1.6" />
    <path d="M12 14.5v2.5" />
  </Base>
)
export const IconCheck = (p: IconProps) => (
  <Base {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Base>
)
export const IconArrow = (p: IconProps) => (
  <Base {...p}>
    <path d="M5 12h14" />
    <path d="m13 6 6 6-6 6" />
  </Base>
)
export const IconPlus = (p: IconProps) => (
  <Base {...p}>
    <path d="M12 5v14M5 12h14" />
  </Base>
)
export const IconSearch = (p: IconProps) => (
  <Base {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4 4" />
  </Base>
)
export const IconTrash = (p: IconProps) => (
  <Base {...p}>
    <path d="M4.5 7h15M9 7V4.5h6V7M6.5 7l.8 12.2c.1.7.6 1.3 1.4 1.3h6.6c.8 0 1.3-.6 1.4-1.3L17.5 7" />
    <path d="M10 11v5.5M14 11v5.5" />
  </Base>
)
export const IconEdit = (p: IconProps) => (
  <Base {...p}>
    <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3Z" />
    <path d="m13.5 7.5 3 3" />
  </Base>
)
export const IconCopy = (p: IconProps) => (
  <Base {...p}>
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
  </Base>
)
export const IconUndo = (p: IconProps) => (
  <Base {...p}>
    <path d="M9 7 4.5 11.5 9 16" />
    <path d="M5 11.5h8.5a5 5 0 0 1 0 10H11" />
  </Base>
)
export const IconRedo = (p: IconProps) => (
  <Base {...p}>
    <path d="m15 7 4.5 4.5L15 16" />
    <path d="M19 11.5h-8.5a5 5 0 0 0 0 10H13" />
  </Base>
)
export const IconDownload = (p: IconProps) => (
  <Base {...p}>
    <path d="M12 4v11" />
    <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
    <path d="M4 19.5h16" />
  </Base>
)
export const IconSparkles = (p: IconProps) => (
  <Base {...p}>
    <path d="M4.5 6.5h15v9.5h-9l-4 3v-3h-2V6.5Z" />
    <path d="M8.5 10h7M8.5 13h4.5" />
  </Base>
)
export const IconPalette = (p: IconProps) => (
  <Base {...p}>
    <path d="M12 3.8a8.2 8.2 0 1 0 0 16.4c1.4 0 2.3-.9 2.3-2.1 0-.8-.3-1.3-.3-1.9 0-.9.7-1.6 1.7-1.6h1.9c1.6 0 2.7-1.1 2.7-2.7C20.3 7.3 16.6 3.8 12 3.8Z" />
    <circle cx="8.2" cy="10" r=".9" fill="currentColor" stroke="none" />
    <circle cx="12" cy="7.7" r=".9" fill="currentColor" stroke="none" />
    <circle cx="15.8" cy="10" r=".9" fill="currentColor" stroke="none" />
  </Base>
)
export const IconInfo = (p: IconProps) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5M12 7.8v.2" />
  </Base>
)
export const IconX = (p: IconProps) => (
  <Base {...p}>
    <path d="m6 6 12 12M18 6 6 18" />
  </Base>
)
export const IconChevron = (p: IconProps) => (
  <Base {...p}>
    <path d="m6 9 6 6 6-6" />
  </Base>
)
export const IconUsers = (p: IconProps) => (
  <Base {...p}>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3.5 19c.4-3.2 2.5-5 5.5-5s5.1 1.8 5.5 5" />
    <path d="M15.5 5.4a3 3 0 0 1 0 5.5M17 14.3c2 .5 3.2 2.1 3.5 4.7" />
  </Base>
)
export const IconCalendar = (p: IconProps) => (
  <Base {...p}>
    <rect x="3.5" y="5" width="17" height="15" rx="2" />
    <path d="M8 3v4M16 3v4M3.5 10h17" />
  </Base>
)
export const IconBook = (p: IconProps) => (
  <Base {...p}>
    <path d="M4 6.5c2.6-.8 5.2-.6 8 1 2.8-1.6 5.4-1.8 8-1v11c-2.6-.8-5.2-.6-8 1-2.8-1.6-5.4-1.8-8-1v-11Z" />
    <path d="M12 7.5v11" />
  </Base>
)
export const IconAlert = (p: IconProps) => (
  <Base {...p}>
    <path d="M12 4 3.5 19.5h17L12 4Z" />
    <path d="M12 9.5v4.5M12 16.8v.2" />
  </Base>
)
export const IconEye = (p: IconProps) => (
  <Base {...p}>
    <path d="M2.5 12s3.4-6 9.5-6 9.5 6 9.5 6-3.4 6-9.5 6-9.5-6-9.5-6Z" />
    <circle cx="12" cy="12" r="2.6" />
  </Base>
)
export const IconRefresh = (p: IconProps) => (
  <Base {...p}>
    <path d="M20 11a8 8 0 0 0-14.5-4.5L4 8" />
    <path d="M4 4v4h4" />
    <path d="M4 13a8 8 0 0 0 14.5 4.5L20 16" />
    <path d="M20 20v-4h-4" />
  </Base>
)
export const IconGrid = (p: IconProps) => (
  <Base {...p}>
    <rect x="4" y="4" width="7" height="7" rx="1.2" />
    <rect x="13" y="4" width="7" height="7" rx="1.2" />
    <rect x="4" y="13" width="7" height="7" rx="1.2" />
    <rect x="13" y="13" width="7" height="7" rx="1.2" />
  </Base>
)
export const IconCube = (p: IconProps) => (
  <Base {...p}>
    <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
    <path d="m4 7.5 8 4.5 8-4.5M12 12v9" />
  </Base>
)
export const IconStar = (p: IconProps) => (
  <Base {...p}>
    <path d="m12 4 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4-3.9-3.8 5.4-.8L12 4Z" />
  </Base>
)
export const IconClock = (p: IconProps) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 1.8" />
  </Base>
)
export const IconExternal = (p: IconProps) => (
  <Base {...p}>
    <path d="M14 4h6v6" />
    <path d="M20 4 11 13" />
    <path d="M18 14v4.5c0 .8-.7 1.5-1.5 1.5h-11C4.7 20 4 19.3 4 18.5v-11C4 6.7 4.7 6 5.5 6H10" />
  </Base>
)
export const IconSave = (p: IconProps) => (
  <Base {...p}>
    <path d="M5 4.5h11l3 3v12H5v-15Z" />
    <path d="M8 4.5v5h7v-5M8 19.5v-6h8v6" />
  </Base>
)
export const IconTarget = (p: IconProps) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="4.5" />
    <circle cx="12" cy="12" r="1" />
  </Base>
)
export const IconChart = (p: IconProps) => (
  <Base {...p}>
    <path d="M4 19.5h16" />
    <path d="M7 16V9M12 16V5M17 16v-4" />
  </Base>
)
export const IconClipboard = (p: IconProps) => (
  <Base {...p}>
    <rect x="5" y="4.5" width="14" height="16" rx="2" />
    <path d="M9 4.5V3h6v1.5M8.5 10h7M8.5 13.5h7M8.5 17h4" />
  </Base>
)
export const IconSheet = (p: IconProps) => (
  <Base {...p}>
    <rect x="3.5" y="4" width="17" height="16" rx="2" />
    <path d="M3.5 9.5h17M3.5 14.5h17M9 4v16M15 4v16" />
  </Base>
)
export const IconLockMini = (p: IconProps) => (
  <Base {...p}>
    <rect x="6" y="10.5" width="12" height="9" rx="2" />
    <path d="M9 10.5V8a3 3 0 0 1 6 0v2.5" />
  </Base>
)
export const IconCamera = (p: IconProps) => (
  <Base {...p}>
    <path d="M4 8.5h3l1.2-2h7.6L17 8.5h3v10H4z" />
    <circle cx="12" cy="13.2" r="3.2" />
  </Base>
)

export const IconImage = (p: IconProps) => (
  <Base {...p}>
    <rect x="3.5" y="5" width="17" height="14" rx="2.5" />
    <circle cx="8.5" cy="10" r="1.5" />
    <path d="m5 17 4.5-4 3.5 3 2.5-2 3.5 3" />
  </Base>
)

export const IconTalk = (p: IconProps) => (
  <Base {...p}>
    <path d="M4 10.5v3l3.2.4L12 18V6L7.2 10.1 4 10.5Z" />
    <path d="M15.5 9.2a4.2 4.2 0 0 1 0 5.6" />
    <path d="M18 6.8a7.6 7.6 0 0 1 0 10.4" />
  </Base>
)

export const IconHelp = (p: IconProps) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M9.6 9.4a2.5 2.5 0 1 1 3.9 2.1c-.9.6-1.5 1-1.5 2" />
    <path d="M12 16.8h.01" />
  </Base>
)

export const IconLeaf = (p: IconProps) => (
  <Base {...p}>
    <path d="M19.5 4.5c-8 0-13 3.6-13 9.2 0 1.8.6 3.3 1.6 4.5 2.9-4.6 6.2-7.4 9.7-9.1-3.2 2.2-6 5.1-8.4 9.2 1.3.8 2.8 1.2 4.4 1.2 5.1 0 8.7-4.6 8.7-11.2 0-1.4-.1-2.7-.3-3.8Z" />
  </Base>
)
export const IconFlower = (p: IconProps) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="2.2" />
    <path d="M12 9.8c0-2.2.8-3.8 0-5.3-.8 1.5 0 3.1 0 5.3ZM14.2 12c2.2 0 3.8-.8 5.3 0-1.5.8-3.1 0-5.3 0ZM12 14.2c0 2.2-.8 3.8 0 5.3.8-1.5 0-3.1 0-5.3ZM9.8 12c-2.2 0-3.8.8-5.3 0 1.5-.8 3.1 0 5.3 0Z" />
  </Base>
)
