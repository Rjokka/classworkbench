import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import type { ClassRoom, Exam, SecurityInfo, WorkbenchApi, WorkbenchState } from '@shared/types'
import { getApi } from './electronApi'
import { LogoMark } from './components/Logo'
import { ModalHost } from './components/ModalHost'
import { ToastHost } from './components/ToastHost'
import { IntroGuide } from './components/IntroGuide'

const INTRO_DISMISSED_KEY = 'classworkbench.intro.dismissed.v1'

function readIntroDismissed(): boolean {
  try {
    return localStorage.getItem(INTRO_DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

export type PageKey = 'home' | 'grades' | 'reports' | 'seating' | 'settings'
export type GradesTab = 'sheet' | 'import' | 'students' | 'batches'
export type SettingsTab = 'models' | 'appearance' | 'rules' | 'security' | 'about'

export interface ModalOptions {
  title: string
  subtitle?: string
  size?: 'sm' | 'md' | 'lg' | 'xl'
  body: ReactNode | ((close: () => void) => ReactNode)
  onClose?: () => void
}

export interface ToastItem {
  id: number
  message: string
  kind: 'info' | 'success' | 'error'
}

interface AppContextValue {
  api: WorkbenchApi
  state: WorkbenchState
  security: SecurityInfo
  warnings: string[]
  refresh: () => Promise<void>
  page: PageKey
  setPage: (page: PageKey) => void
  gradesTab: GradesTab
  setGradesTab: (tab: GradesTab) => void
  settingsTab: SettingsTab
  setSettingsTab: (tab: SettingsTab) => void
  currentClassId: string | null
  setCurrentClassId: (id: string | null) => void
  currentExamId: string | null
  setCurrentExamId: (id: string | null) => void
  currentClass: ClassRoom | null
  currentExam: Exam | null
  focusStudentId: string | null
  setFocusStudentId: (id: string | null) => void
  toast: (message: string, kind?: ToastItem['kind']) => void
  showModal: (options: ModalOptions) => void
  showIntro: (fromHelp?: boolean) => void
  closeModal: () => void
  confirmAction: (options: {
    title: string
    message: ReactNode
    confirmText?: string
    cancelText?: string
    danger?: boolean
  }) => Promise<boolean>
  busy: boolean
}

const AppContext = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('AppContext 未初始化')
  return ctx
}

export function AppProvider({ children }: { children: ReactNode }) {
  const api = useMemo(() => getApi(), [])
  const [state, setState] = useState<WorkbenchState | null>(null)
  const [security, setSecurity] = useState<SecurityInfo | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [page, setPage] = useState<PageKey>('home')
  const [gradesTab, setGradesTab] = useState<GradesTab>('sheet')
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('models')
  const [currentClassId, setCurrentClassIdState] = useState<string | null>(null)
  const [currentExamId, setCurrentExamIdState] = useState<string | null>(null)
  const [focusStudentId, setFocusStudentId] = useState<string | null>(null)
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [modal, setModal] = useState<ModalOptions | null>(null)
  const [busy, setBusy] = useState(false)
  const [fatalError, setFatalError] = useState<string | null>(null)
  const [introDismissed, setIntroDismissed] = useState(readIntroDismissed)
  const autoIntroRef = useRef(false)
  const toastId = useRef(1)
  const confirmResolver = useRef<((value: boolean) => void) | null>(null)

  const toast = useCallback((message: string, kind: ToastItem['kind'] = 'info') => {
    const id = toastId.current++
    setToasts((list) => [...list, { id, message, kind }])
  }, [])

  const dismissToast = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id))
  }, [])

  const refresh = useCallback(async () => {
    const data = await api.getBootstrap()
    setState(data.state)
    setSecurity(data.security)
    setWarnings(data.warnings)
    setCurrentClassIdState((prev) => {
      if (prev && data.state.classes.some((c) => c.id === prev)) return prev
      const def = data.state.config.defaultClassId
      if (def && data.state.classes.some((c) => c.id === def)) return def
      const firstActive = data.state.classes.find((c) => c.status === 'active')
      return firstActive?.id ?? data.state.classes[0]?.id ?? null
    })
    setCurrentExamIdState((prev) => {
      const prevExam = prev ? data.state.exams.find((e) => e.id === prev) : null
      if (prevExam && !prevExam.isArchived) return prev
      const def = data.state.config.defaultExamId
      const defExam = def ? data.state.exams.find((e) => e.id === def && !e.isArchived) : null
      if (defExam) return defExam.id
      const classId = data.state.config.defaultClassId
      const list = data.state.exams
        .filter((e) => !e.isArchived && (!classId || e.classId === classId))
        .sort((a, b) => (a.examDate < b.examDate ? 1 : -1))
      return list[0]?.id ?? null
    })
  }, [api])

  useEffect(() => {
    let mounted = true
    setBusy(true)
    api
      .getBootstrap()
      .then((data) => {
        if (!mounted) return
        setState(data.state)
        setSecurity(data.security)
        setWarnings(data.warnings)
        const def = data.state.config.defaultClassId
        const cls = data.state.classes.find((c) => c.id === def) ?? data.state.classes.find((c) => c.status === 'active') ?? data.state.classes[0]
        setCurrentClassIdState(cls?.id ?? null)
        const exams = data.state.exams.filter((e) => !e.isArchived && (!cls || e.classId === cls.id)).sort((a, b) => (a.examDate < b.examDate ? 1 : -1))
        const defExam = data.state.exams.find((e) => e.id === data.state.config.defaultExamId && !e.isArchived)
        setCurrentExamIdState(defExam?.id ?? exams[0]?.id ?? null)
      })
      .catch((err) => {
        if (mounted) setFatalError(err instanceof Error ? err.message : String(err))
      })
      .finally(() => {
        if (mounted) setBusy(false)
      })
    return () => {
      mounted = false
    }
  }, [api])

  const setCurrentClassId = useCallback(
    (id: string | null) => {
      setCurrentClassIdState(id)
      if (!id) return
      const exams = state?.exams.filter((e) => e.classId === id && !e.isArchived).sort((a, b) => (a.examDate < b.examDate ? 1 : -1)) ?? []
      setCurrentExamIdState((prev) => {
        if (prev && exams.some((e) => e.id === prev)) return prev
        const def = state?.config.defaultExamId
        if (def && exams.some((e) => e.id === def)) return def
        return exams[0]?.id ?? null
      })
      void api.setDefaultClass(id).catch(() => undefined)
    },
    [api, state]
  )

  const setCurrentExamId = useCallback(
    (id: string | null) => {
      setCurrentExamIdState(id)
      if (id) void api.setDefaultExam(id).catch(() => undefined)
    },
    [api]
  )

  const showModal = useCallback((options: ModalOptions) => {
    setModal(options)
  }, [])

  const showIntro = useCallback(
    (fromHelp = false) => {
      setModal({
        title: fromHelp ? '使用说明' : '欢迎使用 ClassWorkbench',
        subtitle: fromHelp ? '随时可以从左下角“使用帮助”再次打开。' : '先花一分钟了解三条主线。',
        size: 'lg',
        body: (close) => (
          <IntroGuide
            close={close}
            dismissed={introDismissed}
            fromHelp={fromHelp}
            onDismissForever={() => {
              try {
                localStorage.setItem(INTRO_DISMISSED_KEY, '1')
              } catch {
                /* ignore */
              }
              setIntroDismissed(true)
              close()
            }}
          />
        )
      })
    },
    [introDismissed]
  )

  // 首次加载自动展示项目介绍；选择“不再显示”后不再自动弹出。
  useEffect(() => {
    if (!state || !security || autoIntroRef.current) return
    autoIntroRef.current = true
    if (!readIntroDismissed()) {
      showIntro(false)
    }
  }, [state, security, showIntro])

  const closeModal = useCallback(() => {
    setModal((prev) => {
      prev?.onClose?.()
      return null
    })
    if (confirmResolver.current) {
      confirmResolver.current(false)
      confirmResolver.current = null
    }
  }, [])

  const confirmAction = useCallback(
    (options: {
      title: string
      message: ReactNode
      confirmText?: string
      cancelText?: string
      danger?: boolean
    }) =>
      new Promise<boolean>((resolve) => {
        confirmResolver.current = resolve
        setModal({
          title: options.title,
          size: 'sm',
          body: (close) => (
            <div className="confirm-body">
              <div className="confirm-message">{options.message}</div>
              <div className="modal-actions">
                <button
                  className="btn"
                  type="button"
                  onClick={() => {
                    confirmResolver.current?.(false)
                    confirmResolver.current = null
                    close()
                  }}
                >
                  {options.cancelText ?? '取消'}
                </button>
                <button
                  className={`btn ${options.danger ? 'btn-danger' : 'btn-primary'}`}
                  type="button"
                  onClick={() => {
                    confirmResolver.current?.(true)
                    confirmResolver.current = null
                    close()
                  }}
                >
                  {options.confirmText ?? '确认'}
                </button>
              </div>
            </div>
          ),
          onClose: () => {
            if (confirmResolver.current) {
              confirmResolver.current(false)
              confirmResolver.current = null
            }
          }
        })
      }),
    []
  )

  const currentClass = useMemo(
    () => state?.classes.find((c) => c.id === currentClassId) ?? null,
    [state, currentClassId]
  )
  const currentExam = useMemo(
    () => state?.exams.find((e) => e.id === currentExamId) ?? null,
    [state, currentExamId]
  )

  const value = useMemo<AppContextValue | null>(() => {
    if (!state || !security) return null
    return {
      api,
      state,
      security,
      warnings,
      refresh,
      page,
      setPage,
      gradesTab,
      setGradesTab,
      settingsTab,
      setSettingsTab,
      currentClassId,
      setCurrentClassId,
      currentExamId,
      setCurrentExamId,
      currentClass,
      currentExam,
      focusStudentId,
      setFocusStudentId,
      toast,
      showModal,
      showIntro,
      closeModal,
      confirmAction,
      busy
    }
  }, [
    api,
    state,
    security,
    warnings,
    refresh,
    page,
    gradesTab,
    settingsTab,
    currentClassId,
    setCurrentClassId,
    currentExamId,
    setCurrentExamId,
    currentClass,
    currentExam,
    focusStudentId,
    toast,
    showModal,
    showIntro,
    closeModal,
    confirmAction,
    busy
  ])

  if (fatalError) {
    return (
      <div className="fatal-screen">
        <div className="fatal-card">
          <h1>无法启动工作台</h1>
          <p>{fatalError}</p>
          <button className="btn btn-primary" type="button" onClick={() => location.reload()}>
            重新加载
          </button>
        </div>
      </div>
    )
  }

  if (!value) {
    return (
      <div className="loading-screen">
        <span className="loading-logo">
          <LogoMark size={44} />
        </span>
        <div>正在打开本地工作台…</div>
      </div>
    )
  }

  return (
    <AppContext.Provider value={value}>
      {children}
      {modal && <ModalHost modal={modal} onClose={closeModal} />}
      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </AppContext.Provider>
  )
}
