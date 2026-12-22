/** Host 侧的 HTTP 接口：本包 Client 通过同源 fetch 调用同一套业务方法。 */

import { stat } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { createReadStream, readdirSync } from 'node:fs'

const RPC_PATH = '/api/daily-question/rpc'
const PING_PATH = '/api/daily-question/ping'
const MATHJAX_PATH = '/api/daily-question/vendor/mathjax-4.1.3'
const MAX_BODY_BYTES = 60 * 1024 * 1024

const MATHJAX_FILES = new URL('../vendor/mathjax/', import.meta.url)
const UI_FONT_PATH = '/api/daily-question/vendor/lxgw-wenkai-regular-v1.530.woff2'
const UI_FONT_FILE = new URL('../vendor/lxgw-wenkai/LXGWWenKai-Regular.woff2', import.meta.url)

const errorStatuses = new Map([
  ['INVALID_ARGUMENT', 400], ['NOT_FOUND', 404], ['BODY_TOO_LARGE', 413],
  ['ATTEMPT_CONFLICT', 409], ['STATE_CONFLICT', 409], ['DATA_BUSY', 409],
  ['MEMORY_PREFERENCE_CHANGED', 409], ['TASK_TIMEOUT', 504],
])

function json(status, body) {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
}

function replyStream(run, describeError) {
  const encoder = new TextEncoder()
  let disconnected = false
  return new Response(new ReadableStream({
    async start(controller) {
      const send = (event) => {
        if (!disconnected) controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'))
      }
      try {
        const result = await run((text) => send({ type: 'delta', text }))
        send({ type: 'result', result })
      } catch (error) {
        send({ type: 'error', error: describeError(error) })
      } finally {
        if (!disconnected) controller.close()
      }
    },
    cancel() { disconnected = true },
  }), { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' } })
}

async function readBody(request) {
  if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) return null
  if (!request.body) return ''
  const reader = request.body.getReader()
  const chunks = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) return Buffer.concat(chunks, size).toString('utf8')
      size += value.byteLength
      if (size > MAX_BODY_BYTES) return null
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
}

/**
 * 注册路由。
 * @param {{fetch: {register: Function}}} connection ctx.connection
 * @param {import('./service.js').DailyQuestionService} service
 * @returns {() => Promise<void>} 注销函数
 */
export function registerRoutes(connection, service, logger = console) {
  const ops = {
    bootstrap: (args) => service.bootstrap({ practiceOnly: args.practiceOnly === true, includeToday: args.includeToday === true }),
    managementData: (args) => service.managementData(args),
    practiceCounts: () => service.practiceCounts(),
    studyStats: () => service.studyStats(),
    getStudyMemory: (args) => service.getStudyMemory(args),
    saveMemoryPreferences: (args) => service.saveMemoryPreferences(args),
    saveMemoryNote: (args) => service.saveMemoryNote(args),
    analyzeStudyMemory: (args) => service.analyzeStudyMemory(args),
    suggestMemoryMerges: (args) => service.suggestMemoryMerges(args),
    applyMemoryMerges: (args) => service.applyMemoryMerges(args),
    exportBackup: () => service.exportBackup(),
    questionExportOptions: () => service.questionExport.options(),
    previewQuestionExport: (args) => service.questionExport.preview(args),
    startQuestionExport: (args) => service.questionExport.start(args),
    questionExportStatus: (args) => service.questionExport.status(args),
    recoveryPoints: () => service.store.recoveryPoints(),
    deleteRecoveryPoint: (args) => service.deleteRecoveryPoint(args),
    restoreBackup: (args) => service.restoreBackup(args),
    checkUpdates: (args) => service.checkUpdates(args),
    cancelTask: (args) => service.cancelTask(args),
    saveSettings: (args) => service.saveSettings(args),
    addSubject: (args) => service.addSubject(args),
    removeSubject: (args) => service.removeSubject(args),
    ensureDaily: (args) => service.ensureDaily(args?.subjectId, { manual: args?.manual === true, date: args?.date }),
    dailyProgress: (args) => service.dailyProgress(args?.subjectId),
    setDailySkip: (args) => service.setDailySkip(args),
    listQuestions: (args) => service.listQuestions(args),
    getQuestion: (args) => service.getQuestion(args),
    reveal: (args) => service.reveal(args),
    judge: (args) => service.judge(args),
    undoReviewRemoval: (args) => service.undoReviewRemoval(args),
    favorite: (args) => service.favorite(args),
    removeFromWrongBook: (args) => service.removeFromWrongBook(args),
    bulkQuestions: (args) => service.bulkQuestions(args),
    revise: (args) => service.revise(args),
    confirmRevision: (args) => service.confirmRevision(args),
    discardRevision: (args) => service.discardRevision(args),
    followup: (args) => service.followup(args),
    clearThread: (args) => service.clearThread(args),
    importSyllabus: (args) => service.previewStudyImport({ ...args, document: 'syllabus' }),
    removeSyllabus: (args) => service.removeSyllabus(args),
    importPastPaper: (args) => service.previewStudyImport({ ...args, document: 'pastPaper' }),
    commitStudyImport: (args) => service.commitStudyImport(args),
    removePastPaper: (args) => service.removePastPaper(args),
    importBank: (args) => service.importBank(args),
    commitBank: (args) => service.commitBank(args),
    deleteBank: (args) => service.deleteBank(args),
    refreshExamDate: (args) => service.refreshExamDate(args),
    examState: async () => {
      const { examInfo, countdown } = await service.examState()
      return { ok: true, examInfo, countdown }
    },
  }

  const disposeRpc = connection.fetch.register({
    path: RPC_PATH,
    methods: ['POST'],
    requestBody: 'streaming',
    fetch: async (request) => {
      let payload
      try {
        const body = await readBody(request)
        if (body === null) return json(413, { ok: false, error: { message: '请求体过大', code: 'BODY_TOO_LARGE' } })
        payload = JSON.parse(body)
      } catch (error) {
        return json(400, { ok: false, error: { message: `请求体解析失败：${error.message}`, code: 'BAD_BODY' } })
      }
      const op = typeof payload?.op === 'string' ? payload.op : ''
      if (!Object.hasOwn(ops, op)) {
        return json(400, { ok: false, error: { message: `未知操作：${op}`, code: 'UNKNOWN_OP' } })
      }
      if (op === 'startQuestionExport' && payload.args?.customDirectory != null) {
        const contentType = request.headers.get('content-type')?.split(';')[0].trim()
        const fetchSite = request.headers.get('sec-fetch-site')
        if (contentType !== 'application/json' || fetchSite === 'cross-site' || fetchSite === 'same-site') {
          return json(403, { ok: false, error: { message: '请在插件内选择文件夹后重新导出', code: 'EXPORT_DIRECTORY_FORBIDDEN' } })
        }
      }
      const started = Date.now()
      const describeError = (error) => {
        const message = error?.message || String(error)
        logger.warn?.(`daily-question: ${op} 失败（${Date.now() - started}ms）：${message}`)
        return {
          message,
          code: error?.code || error?.name || 'ERROR',
          details: error?.details ? { issues: error.details.trail } : undefined,
        }
      }
      if (op === 'followup' && request.headers.get('accept') === 'application/x-ndjson') {
        return replyStream((onDelta) => service.followup(payload.args || {}, onDelta), describeError)
      }
      try {
        const result = await ops[op](payload.args || {})
        return json(200, { ok: true, result })
      } catch (error) {
        return json(errorStatuses.get(error?.code) ?? 500, {
          ok: false,
          error: describeError(error),
        })
      }
    },
  })

  const disposePing = connection.fetch.register({
    path: PING_PATH,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async () => json(200, { ok: true, plugin: 'daily-question', version: 1 }),
  })

  // 只注册随包分发的资源，不接受请求指定文件路径。
  const assets = ['tex-svg.js', 'a11y/assistive-mml.js']
  for (const dir of ['newcm/svg/dynamic/', 'input/tex/extensions/']) {
    for (const file of readdirSync(new URL(dir, MATHJAX_FILES))) {
      if (file.endsWith('.js')) assets.push(dir + file)
    }
  }
  const vendorRoutes = assets.map((asset) => [MATHJAX_PATH + '/' + asset, new URL(asset, MATHJAX_FILES), 'text/javascript; charset=utf-8'])
  vendorRoutes.push([UI_FONT_PATH, UI_FONT_FILE, 'font/woff2'])
  const disposeVendor = vendorRoutes.map(([path, file, contentType]) => connection.fetch.register({
    path,
    methods: ['GET', 'HEAD'],
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        const { size, mtimeMs } = await stat(file)
        const etag = 'W/"' + size + '-' + mtimeMs + '"'
        const headers = { etag, 'cache-control': 'private, max-age=31536000, immutable' }
        const matches = request.headers.get('if-none-match')?.split(',').map(value => value.trim())
        if (matches?.includes(etag) || matches?.includes('*')) return new Response(null, { status: 304, headers })
        const body = request.method === 'HEAD' ? null
          : Readable.toWeb(createReadStream(file), { strategy: { highWaterMark: 1 } })
        return new Response(body, { headers: { ...headers, 'content-type': contentType, 'content-length': String(size) } })
      } catch (error) {
        logger.warn?.(`daily-question: 内置资源不可用（${path}：${error.message}）`)
        return new Response(request.method === 'HEAD' ? null : 'Asset not bundled', { status: 404 })
      }
    },
  }))

  logger.info?.(`daily-question: 接口已就绪 ${RPC_PATH}`)
  return async () => {
    await Promise.all([disposeRpc(), disposePing(), ...disposeVendor.map((dispose) => dispose())])
  }
}
