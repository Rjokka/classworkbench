export interface AnonymizeContext {
  students: { name: string; studentNo: string }[]
  className?: string
  schoolName?: string
}

export interface AnonymizeResult {
  text: string
  restoreMap: Record<string, string>
  changed: boolean
}

export class AnonymizationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AnonymizationError'
  }
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

/**
 * 构造云端匿名化器：把学生姓名、学号、班级名、学校名替换为代号。
 * 映射表仅保存在内存中，不写日志、不写数据库；还原只在本地进行。
 * 学号仅在“学号 01 / 编号：01 / 01号”等上下文替换，避免误伤日期与分数。
 */
export function createAnonymizer(ctx: AnonymizeContext): {
  anonymize: (text: string) => AnonymizeResult
  restore: (text: string, restoreMap: Record<string, string>) => string
  verify: (text: string) => void
} {
  const students = ctx.students
    .slice()
    .sort((a, b) => String(a.studentNo).localeCompare(String(b.studentNo), 'zh-CN', { numeric: true }))

  const nameEntries: { from: string; to: string }[] = []
  const noEntries: { from: string; to: string }[] = []
  const usedNames = new Set<string>()
  students.forEach((s, idx) => {
    const code = `S${pad2(idx + 1)}`
    const name = String(s.name ?? '').trim()
    if (name.length >= 2 && !usedNames.has(name)) {
      nameEntries.push({ from: name, to: code })
      usedNames.add(name)
    }
    const no = String(s.studentNo ?? '').trim()
    if (no.length >= 1) {
      noEntries.push({ from: no, to: `N${pad2(idx + 1)}` })
    }
  })
  nameEntries.sort((a, b) => b.from.length - a.from.length)
  noEntries.sort((a, b) => b.from.length - a.from.length)

  const classEntries: { from: string; to: string }[] = []
  if (ctx.className && ctx.className.trim().length >= 2) {
    classEntries.push({ from: ctx.className.trim(), to: '班级A' })
  }
  if (ctx.schoolName && ctx.schoolName.trim().length >= 2) {
    classEntries.push({ from: ctx.schoolName.trim(), to: '学校A' })
  }
  classEntries.sort((a, b) => b.from.length - a.from.length)

  const realNames = nameEntries.map((e) => e.from)
  const realNos = noEntries.map((e) => e.from)
  const realClassNames = classEntries.map((e) => e.from)

  function noPattern(no: string): RegExp {
    const esc = escapeRegExp(no)
    return new RegExp(`((?:学号|编号|考号|学籍号)\\s*[:：]?\\s*)${esc}(?!\\d)|(?<!\\d)${esc}(?=\\s*号)`, 'g')
  }

  function anonymize(input: string): AnonymizeResult {
    let text = String(input ?? '')
    const restoreMap: Record<string, string> = {}
    const original = text

    for (const e of nameEntries) {
      if (text.includes(e.from)) {
        text = text.split(e.from).join(e.to)
        restoreMap[e.to] = e.from
      }
    }
    for (const e of noEntries) {
      const re = noPattern(e.from)
      let hit = false
      text = text.replace(re, (match, prefix?: string) => {
        hit = true
        if (prefix) return `${prefix}${e.to}`
        return e.to
      })
      if (hit) restoreMap[e.to] = e.from
    }
    for (const e of classEntries) {
      if (text.includes(e.from)) {
        text = text.split(e.from).join(e.to)
        restoreMap[e.to] = e.from
      }
    }

    // 校验：不得残留真实姓名、班级名、学校名；学号不得以学号上下文残留
    for (const name of realNames) {
      if (name.length >= 2 && text.includes(name)) {
        throw new AnonymizationError('匿名化校验失败：检测到未替换的姓名，已中止发送')
      }
    }
    for (const cn of realClassNames) {
      if (cn.length >= 2 && text.includes(cn)) {
        throw new AnonymizationError('匿名化校验失败：检测到未替换的班级或学校名称，已中止发送')
      }
    }
    for (const no of realNos) {
      if (noPattern(no).test(text)) {
        throw new AnonymizationError('匿名化校验失败：检测到未替换的学号，已中止发送')
      }
    }

    return { text, restoreMap, changed: text !== original }
  }

  function restore(text: string, restoreMap: Record<string, string>): string {
    let out = String(text ?? '')
    const entries = Object.entries(restoreMap).sort((a, b) => b[0].length - a[0].length)
    for (const [code, original] of entries) {
      out = out.split(code).join(original)
    }
    return out
  }

  function verify(text: string): void {
    for (const name of realNames) {
      if (name.length >= 2 && text.includes(name)) {
        throw new AnonymizationError('匿名化校验失败：文本中仍包含真实姓名')
      }
    }
  }

  return { anonymize, restore, verify }
}
