import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { parseClipboardWorkbook, parseWorkbookBytes } from '../../src/shared/importParser'

describe('导入文件解析（AC-05：xlsx / csv / 粘贴）', () => {
  it('解析多工作表 xlsx，并保留行号与标题行', () => {
    const wb = XLSX.utils.book_new()
    const ws1 = XLSX.utils.aoa_to_sheet([
      ['学号', '姓名', '语文', '数学', '总分'],
      ['01', '张三', 120, 130, 250],
      ['02', '李四', '缺考', 98, 98]
    ])
    const ws2 = XLSX.utils.aoa_to_sheet([
      ['学号', '姓名', '英语'],
      ['01', '张三', 110]
    ])
    XLSX.utils.book_append_sheet(wb, ws1, '成绩')
    XLSX.utils.book_append_sheet(wb, ws2, '英语')
    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
    const parsed = parseWorkbookBytes('月考.xlsx', new Uint8Array(out))
    expect(parsed.sourceType).toBe('xlsx')
    expect(parsed.sheets).toHaveLength(2)
    expect(parsed.sheets[0].name).toBe('成绩')
    expect(parsed.sheets[0].rows[0]).toEqual(['学号', '姓名', '语文', '数学', '总分'])
    expect(parsed.sheets[0].rows[1]).toEqual(['01', '张三', '120', '130', '250'])
    expect(parsed.sheets[0].rows[2][2]).toBe('缺考')
    expect(parsed.sheets[1].name).toBe('英语')
  })

  it('解析 csv（含 BOM 与引号）', () => {
    const csv = '\uFEFF学号,姓名,语文\n01,"张,三",120\n02,李四,缺考\n'
    const bytes = new TextEncoder().encode(csv)
    const parsed = parseWorkbookBytes('成绩.csv', bytes)
    expect(parsed.sourceType).toBe('csv')
    expect(parsed.sheets[0].rows).toEqual([
      ['学号', '姓名', '语文'],
      ['01', '张,三', '120'],
      ['02', '李四', '缺考']
    ])
  })

  it('解析从 Excel 粘贴的 TSV 与 HTML 表格', () => {
    const tsv = parseClipboardWorkbook('学号\t姓名\t语文\n01\t张三\t120')
    expect(tsv.sourceType).toBe('clipboard')
    expect(tsv.sheets[0].rows[1]).toEqual(['01', '张三', '120'])
    const html = parseClipboardWorkbook('<table><tr><th>学号</th><th>姓名</th></tr><tr><td>01</td><td>张三</td></tr></table>')
    expect(html.sheets[0].rows[1]).toEqual(['01', '张三'])
  })

  it('拒绝空文件、.xls 与超大文件', () => {
    expect(() => parseWorkbookBytes('a.xlsx', new Uint8Array())).toThrow(/为空/)
    expect(() => parseWorkbookBytes('old.xls', new Uint8Array([1, 2, 3]))).toThrow(/另存为/)
    expect(() => parseWorkbookBytes('big.csv', new Uint8Array(20 * 1024 * 1024 + 1))).toThrow(/过大/)
    expect(() => parseClipboardWorkbook('   ')).toThrow(/为空/)
  })
})
