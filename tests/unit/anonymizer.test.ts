import { describe, expect, it } from 'vitest'
import { AnonymizationError, createAnonymizer } from '../../src/shared/anonymizer'

describe('云端匿名化（AC-11）', () => {
  const anonymizer = createAnonymizer({
    students: [
      { name: '张明远', studentNo: '01' },
      { name: '李思琪', studentNo: '02' },
      { name: '王浩宇', studentNo: '03' }
    ],
    className: '高一(3)班',
    schoolName: '示例中学'
  })

  it('替换姓名、学号、班级名、学校名，并在本地还原', () => {
    const input =
      '学生张明远（学号 01）与李思琪（学号：02）在班级高一(3)班，学校示例中学。张明远近期作业完成度下降。日期 2026-01-01，分数 101。'
    const res = anonymizer.anonymize(input)
    expect(res.text).not.toContain('张明远')
    expect(res.text).not.toContain('李思琪')
    expect(res.text).not.toContain('高一(3)班')
    expect(res.text).not.toContain('示例中学')
    expect(res.text).not.toContain('学号 01')
    expect(res.text).toContain('S01')
    expect(res.text).toContain('S02')
    expect(res.text).toContain('班级A')
    expect(res.text).toContain('学校A')
    // 日期与分数不被误替换
    expect(res.text).toContain('2026-01-01')
    expect(res.text).toContain('101')
    const restored = anonymizer.restore(res.text, res.restoreMap)
    expect(restored).toBe(input)
  })

  it('长姓名优先替换，避免部分替换', () => {
    const a = createAnonymizer({
      students: [
        { name: '张明', studentNo: '01' },
        { name: '张明远', studentNo: '02' }
      ]
    })
    const res = a.anonymize('张明远和张明是两名学生')
    expect(res.text).not.toContain('张明')
    expect(res.text).not.toContain('张明远')
    expect(a.restore(res.text, res.restoreMap)).toBe('张明远和张明是两名学生')
  })

  it('教师备注中的本班学生姓名也被替换', () => {
    const note = '张明远上周缺交作业 2 次，李思琪课堂专注度较好。'
    const res = anonymizer.anonymize(note)
    expect(res.text).not.toMatch(/张明远|李思琪/)
    expect(res.text).toContain('S01')
    expect(res.text).toContain('S02')
  })

  it('校验函数在检测到未替换的真实姓名时抛出错误', () => {
    expect(() => anonymizer.verify('这里还有张明远的名字')).toThrow(AnonymizationError)
    expect(() => anonymizer.verify('全部是代号 S01 与 S02')).not.toThrow()
  })
})
