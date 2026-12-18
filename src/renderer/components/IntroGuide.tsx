import { IconArrow, IconFile, IconSeat, IconShield, IconUpload } from './Icons'
import { LogoMark } from './Logo'

interface IntroGuideProps {
  close: () => void
  dismissed: boolean
  fromHelp?: boolean
  onDismissForever: () => void
}

const STEPS = [
  {
    icon: IconUpload,
    title: '成绩导入',
    desc: '上传 Excel、粘贴表格或载入示例，自动校验并支持撤销。'
  },
  {
    icon: IconFile,
    title: '学情报告',
    desc: '本地计算事实与趋势，AI 补充原因和建议，可编辑后导出 PDF。'
  },
  {
    icon: IconSeat,
    title: '座位编排',
    desc: '点击学生选中再点另一名学生交换，支持一键随机分配。'
  }
]

export function IntroGuide({ close, dismissed, fromHelp = false, onDismissForever }: IntroGuideProps) {
  return (
    <div className="intro-guide">
      <div className="intro-hero" data-modal-reveal>
        <span className="intro-logo">
          <LogoMark size={52} />
        </span>
        <div>
          <h3>ClassWorkbench 教师工作台</h3>
          <p>把成绩导入、学情报告和座位编排，收进一张清爽的工作台。</p>
        </div>
      </div>

      <div className="intro-steps" data-modal-reveal>
        {STEPS.map((step, index) => {
          const Icon = step.icon
          return (
            <div key={step.title} className="intro-step">
              <div className="intro-step-head">
                <span className="intro-step-icon">
                  <Icon size={18} />
                </span>
                <span className="intro-step-num">0{index + 1}</span>
              </div>
              <b>{step.title}</b>
              <p>{step.desc}</p>
            </div>
          )
        })}
      </div>

      <div className="intro-notes" data-modal-reveal>
        <div>
          <IconShield size={17} />
          <span>数据默认保存在本机；在线体验版请使用虚构数据。</span>
        </div>
        <div>
          <IconArrow size={17} />
          <span>座位页点击学生即可选中，再点另一名学生直接交换；点喇叭标记爱讲话，随机分配会尽量分开。</span>
        </div>
      </div>

      <div className="intro-actions" data-modal-reveal>
        {!dismissed ? (
          <button className="btn" type="button" onClick={onDismissForever}>
            不再显示
          </button>
        ) : (
          <span className="intro-dismissed-note">已设置不再自动显示，可从左下角“使用帮助”再次打开。</span>
        )}
        <button className="btn btn-primary" type="button" onClick={close} autoFocus>
          {fromHelp ? '知道了' : '开始使用'}
        </button>
      </div>
    </div>
  )
}
