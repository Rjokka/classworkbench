import type { WorkbenchApi } from '@shared/types'

function cleanIpcError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err)
  const cleaned = raw
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^Error:\s*/i, '')
    .trim()
  return new Error(cleaned || '操作失败')
}

export function createElectronApi(): WorkbenchApi {
  const bridge = window.classworkbench
  if (!bridge) throw new Error('Electron 预加载桥接不可用')
  const call = async <T>(method: string, ...args: unknown[]): Promise<T> => {
    try {
      return (await bridge.invoke(method, ...args)) as T
    } catch (err) {
      throw cleanIpcError(err)
    }
  }
  return {
    mode: 'electron',
    getBootstrap: () => call('getBootstrap'),
    createClass: (input) => call('createClass', input),
    updateClass: (id, patch) => call('updateClass', id, patch),
    archiveClass: (id) => call('archiveClass', id),
    unarchiveClass: (id) => call('unarchiveClass', id),
    deleteClass: (id) => call('deleteClass', id),
    setDefaultClass: (id) => call('setDefaultClass', id),
    createStudent: (classId, input) => call('createStudent', classId, input),
    updateStudent: (id, patch) => call('updateStudent', id, patch),
    setStudentStatus: (id, status) => call('setStudentStatus', id, status),
    deleteStudent: (id) => call('deleteStudent', id),
    createSubject: (name) => call('createSubject', name),
    createExam: (classId, input) => call('createExam', classId, input),
    updateExam: (id, patch) => call('updateExam', id, patch),
    setExamSubjects: (examId, subjects) => call('setExamSubjects', examId, subjects),
    archiveExam: (id) => call('archiveExam', id),
    deleteExam: (id) => call('deleteExam', id),
    setDefaultExam: (id) => call('setDefaultExam', id),
    updateScoreCell: (examId, subjectId, studentId, input) =>
      call('updateScoreCell', examId, subjectId, studentId, input),
    getGradeSheet: (examId) => call('getGradeSheet', examId),
    parseImportFile: (fileName, bytes) => call('parseImportFile', fileName, bytes),
    parseClipboard: (text) => call('parseClipboard', text),
    validateImport: (input) => call('validateImport', input),
    commitImport: (input) => call('commitImport', input),
    undoImport: (batchId) => call('undoImport', batchId),
    listImportBatches: (classId) => call('listImportBatches', classId),
    listReports: (examId) => call('listReports', examId),
    getReport: (reportId) => call('getReport', reportId),
    generateDataReports: (input) => call('generateDataReports', input),
    generateAIReport: (input) => call('generateAIReport', input),
    rewriteReportSection: (input) => call('rewriteReportSection', input),
    cancelAI: (requestId) => call('cancelAI', requestId),
    updateReport: (reportId, input) => call('updateReport', reportId, input),
    confirmReport: (reportId) => call('confirmReport', reportId),
    unlockReport: (reportId) => call('unlockReport', reportId),
    deleteReport: (reportId) => call('deleteReport', reportId),
    getAnonymizedPreview: (reportId, anonymize) => call('getAnonymizedPreview', reportId, anonymize),
    exportReportPdf: (reportId) => call('exportReportPdf', reportId),
    saveModel: (input) => call('saveModel', input),
    deleteModel: (id) => call('deleteModel', id),
    setDefaultModel: (id) => call('setDefaultModel', id),
    testModel: (input) => call('testModel', input),
    listOllamaModels: (baseUrl) => call('listOllamaModels', baseUrl),
    saveRules: (input) => call('saveRules', input),
    resetRules: () => call('resetRules'),
    createPlan: (classId, input) => call('createPlan', classId, input),
    copyPlan: (planId, name) => call('copyPlan', planId, name),
    renamePlan: (planId, name) => call('renamePlan', planId, name),
    deletePlan: (planId) => call('deletePlan', planId),
    setActivePlan: (planId) => call('setActivePlan', planId),
    updateLayout: (planId, input) => call('updateLayout', planId, input),
    saveSeats: (planId, seats) => call('saveSeats', planId, seats),
    getPlanDetail: (planId) => call('getPlanDetail', planId),
    exportSeatingPng: (input) => call('exportSeatingPng', input),
    exportSeatingPdf: (input) => call('exportSeatingPdf', input),
    getSecurityInfo: () => call('getSecurityInfo'),
    openDataDir: () => call('openDataDir'),
    clearCache: () => call('clearCache'),
    clearAllData: () => call('clearAllData'),
    completeOnboarding: (input) => call('completeOnboarding', input),
    checkUpdate: () => call('checkUpdate'),
    openExternal: (url) => call('openExternal', url),
    loadSampleData: () => call('loadSampleData'),
    logEvent: (module, message) => call('logEvent', module, message)
  }
}

let cached: WorkbenchApi | null = null

export function getApi(): WorkbenchApi {
  if (cached) return cached
  if (typeof window !== 'undefined' && window.classworkbench?.mode === 'electron') {
    cached = createElectronApi()
  } else {
    cached = createWebApiLazy()
  }
  return cached
}

// 延迟导入，避免 Electron 构建把 web 适配器作为首屏依赖时产生循环引用问题
import { createWebApi } from './webApi'
function createWebApiLazy(): WorkbenchApi {
  return createWebApi()
}
