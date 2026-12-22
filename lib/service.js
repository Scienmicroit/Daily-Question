import { requestError } from './errors.js'
import { createHash, randomUUID } from 'node:crypto'
import { unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { findSubject, allSubjects, QUESTION_TYPE_LABEL, CHOICE_TYPES, hasChoiceOptions, validChoiceKey, subjectTypes, REFERENCE_EXAMS, migrateSubjectReference } from './subjects.js'
import { addDays, addMonths, computeCountdown, examToday, pad2, parseISODate, resolveExamDate, todayISO, verifyExamDateOnline, yearOptions } from './exam-dates.js'
import { QuestionExport } from './question-export.js'
import { createVerifiedQuestion, DAILY_SAVE_PROGRESS, QuestionGenerationError, reviseAnswer } from './generate.js'
import { answerFollowup, continuedFollowupSuggestions, openingSuggestionsForAttempt, prepareOpeningSuggestions } from './tutor.js'
import { extractBankPdf, importedChoiceKey, isUsableBankItem, parseBankText } from './bank.js'
import { BANK_LOCAL_TEXT_LIMIT, BANK_PDF_BYTES, BANK_TEXT_LIMIT, isMarkdownFile } from './import-limits.js'
import { Store, resolveDataDir, ownerExited } from './store.js'
import { createUpdateChecker, PLUGIN_VERSION } from './updates.js'
import { withTimeout } from './async.js'
import { indexQuestionHistory,findQuestionRepeat } from './generation-history.js'
import { dailyExamReferences } from './reference-cache.js'
import { paperTextForType } from './paper-types.js'
import { readImportPdf } from './pdf-import.js'
import { recognizeBankImport, recognizeStudyImport } from './import-recognition.js'
import { analyzeMemory, MAX_TOPIC_MERGE_LABELS, memoryNoteExcerpt, memoryRows, memoryTopicKey, memoryTopics,
  mergeVocabulary, reinforcementTopics, subjectMemory, suggestTopicMerges, validTopicMerges } from './study-memory.js'

const MAX_STEM_SUMMARY = 140
const IMPORT_TTL_MS = 30 * 60 * 1000
const MAX_STUDY_DOCUMENT_CHARS = 100_000
const MAX_STUDY_DOCUMENT_PDF_BYTES = 16 * 1024 * 1024
const DAILY_TIMEOUT_MS = 15 * 60 * 1000
const MODEL_OUTPUT_IDLE_MS = 3000

function topicMergeContext(data, subject) {
  const saved = subjectMemory(data, subject.id)
  const syllabus = Object.hasOwn(data.syllabuses, subject.id) ? data.syllabuses[subject.id] : undefined
  const references = dailyExamReferences(subject, null, [], syllabus)
  const scope = references.sources[0]?.text || ''
  const version = createHash('sha256').update(JSON.stringify([
    subject.id, data.restoreToken, data.settings.memoryEpoch, saved?.topicAliasRevision, scope,
  ])).digest('hex')
  return { version, scope: scope.slice(0, 12_000), saved, key: memoryTopicKey(subject, saved?.topicAliases) }
}

function studyPdfBytes(base64) {
  if (typeof base64 !== 'string' || base64.length > Math.ceil(MAX_STUDY_DOCUMENT_PDF_BYTES / 3) * 4) {
    throw requestError('请选择不超过 16 MB 的 PDF')
  }
  const bytes = Buffer.from(base64, 'base64')
  if (bytes.length > MAX_STUDY_DOCUMENT_PDF_BYTES || !bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
    throw requestError('请选择不超过 16 MB 的有效 PDF')
  }
  return bytes
}

async function readStudyDocument({kind, text, base64}) {
  if (kind === 'pdf') {
    const result = await extractBankPdf(studyPdfBytes(base64))
    if (result.warnings.length) throw new Error('无法完整提取 PDF 正文，请转成 TXT 或 Markdown 后重试')
    text = result.text
  } else if (kind !== 'md') {
    throw requestError('支持文本型 PDF、TXT 和 Markdown')
  }
  const content = typeof text === 'string' ? text.trim() : ''
  if (content.length < 12 || !/[\p{L}\p{N}]/u.test(content)) throw requestError('未读取到有效正文')
  if (content.length > MAX_STUDY_DOCUMENT_CHARS) throw requestError('文件正文超过 10 万字，请精简后重试', 'BODY_TOO_LARGE')
  return content
}

function nowISO() {
  return new Date().toISOString()
}

function assertReinforcementEnabled(settings, epoch) {
  if (settings.memoryEnabled !== true || settings.memoryReinforce !== true || settings.memoryEpoch !== epoch) {
    throw Object.assign(new Error('补弱设置已变更'), { code: 'MEMORY_PREFERENCE_CHANGED' })
  }
}

function attemptDate(attempt) {
  if (parseISODate(attempt.practiceDate)) return attempt.practiceDate
  for (const stamp of [attempt.revealedAt, attempt.at]) {
    if (typeof stamp !== 'string' || !parseISODate(stamp.slice(0, 10))) continue
    const date = new Date(stamp)
    if (Number.isFinite(date.getTime())) return todayISO(date)
  }
  return ''
}

const isJudged = (attempt) => attempt.result === 'correct' || attempt.result === 'wrong'

function pendingJudgmentDate(attempt) {
  if (!attempt || attempt.mode !== 'done' || attempt.result !== 'pending' || attempt.judgedAt) return ''
  if (parseISODate(attempt.autoJudgeDate)) return attempt.autoJudgeDate
  const date = attempt.fromReview === true ? attemptDate(attempt) : ''
  return date ? addDays(date, 1) : ''
}

function overdueJudgmentDate(attempt, today) {
  const date = pendingJudgmentDate(attempt)
  return date && date <= today ? date : ''
}

function answerForAttempt(question, attempt) {
  const current = question.currentAnswer
  const history = question.answerVersions || []
  if (!attempt) return null
  if (Object.hasOwn(attempt, 'answerVersionId')) {
    const id = attempt.answerVersionId
    if (!id) return null
    return current?.versionId === id ? current : history.find((version) => version.versionId === id)
  }
  if (!history.length) return current
  const time = Date.parse(attempt.revealedAt || attempt.at)
  if (history.some((version) => Date.parse(version.replacedAt) === time)) return undefined
  const matches = [...history, current].filter((version) => version && Date.parse(version.createdAt) <= time
    && (version === current || time < Date.parse(version.replacedAt)))
  return matches.length === 1 ? matches[0] : undefined
}

function gradingKey(question, answer) {
  const key = answer?.answerKey
  if (!validChoiceKey(question.type, key, question.options)) return ''
  if (answer.basis === 'imported' || (question.source?.kind === 'bank' && !answer.verified)) {
    return importedChoiceKey(question.type, answer.answer, key, question.options)
  }
  return key
}

const REVIEW_INTERVALS = [1, 3, 7, 14, 30]
const reviewStamp = (attempt) => attempt.judgedAt || attempt.at
const reviewDate = (attempt) => attempt.judgedAt ? attemptDate({ at: attempt.judgedAt }) : attemptDate(attempt)

function reviewDue(question, attempts) {
  const added = attemptDate({ at: question.wrongBookAddedAt })
  let due = added || ''
  let previous = ''
  let step = 0
  const ordered = [...attempts].sort((a, b) => (reviewStamp(a) || a.practiceDate || '').localeCompare(reviewStamp(b) || b.practiceDate || ''))
  for (const attempt of ordered) {
    const date = reviewDate(attempt)
    if (!date || (added && (date < added || date === added && Date.parse(reviewStamp(attempt)) < Date.parse(question.wrongBookAddedAt)))) continue
    if (attempt.result === 'wrong') {
      step = 0
      previous = date
      due = addDays(date, REVIEW_INTERVALS[0])
    } else if (attempt.result === 'correct' && date !== previous && (!due || date >= due)) {
      step = Math.min(step + 1, REVIEW_INTERVALS.length - 1)
      previous = date
      due = addDays(date, REVIEW_INTERVALS[step])
    }
  }
  return due
}

const searchText = (value) => String(value ?? '').normalize('NFKC').toLowerCase()

function assignedQuestion(data, key, subjectId) {
  const id = data.daily[key]?.questionId
  const question = id && Object.hasOwn(data.questions, id) ? data.questions[id] : null
  return question?.subjectId === subjectId ? question : null
}

function dailyFailure(data, subjectId, date) {
  const failure = Object.hasOwn(data.failures, subjectId) ? data.failures[subjectId] : null
  if (!failure?.message) return null
  const failedDate = failure.date || todayISO(new Date(failure.at))
  return failedDate === date ? failure : null
}

function interruptedReply(message) {
  return message.status === 'pending' && ownerExited(message.ownerPid)
}

function dailyGenerationKey(data, key, subjectId) {
  return JSON.stringify([key, data.settings.dailySchedule[subjectId]?.activation, data.restoreToken])
}

function activeDailyLease(lease, key) {
  return lease?.key === key && lease.expiresAt > Date.now() && !ownerExited(lease.ownerPid)
}

/**
 * 自定义科目的题型：内置键（single/multiple/fill/solution…）和用户自填的文字
 * 都允许，只做去空、去重、限长限量。
 */
function normalizeCustomTypes(value) {
  if (!Array.isArray(value)) return []
  const out = []
  for (const raw of value) {
    if (typeof raw !== 'string') continue
    const type = raw.trim().slice(0, 24)
    if (!type || out.includes(type)) continue
    out.push(type)
  }
  return out.slice(0, 8)
}

function summariseStem(stem) {
  const plain = String(stem || '')
    .replace(/```[\s\S]*?```/g, ' [代码] ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' [公式] ')
    .replace(/\$[^$\n]*\$/g, ' [公式] ')
    .replace(/[#>*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return plain.length > MAX_STEM_SUMMARY ? `${plain.slice(0, MAX_STEM_SUMMARY)}…` : plain
}

function normalizeChoice(value, question) {
  const upper = String(value || '').toUpperCase().replace(/[^A-H]/g, '')
  if (!upper) throw requestError('请先选择一个选项')
  const keys = (question.options || []).map((option) => option.key)
  for (const letter of upper) {
    if (!keys.includes(letter)) throw requestError(`选项 ${letter} 不在本题选项中`)
  }
  if (question.type !== 'multiple' && upper.length !== 1) throw requestError('本题只能选择一个选项')
  if (new Set(upper).size !== upper.length) throw requestError('选项不能重复')
  return upper.split('').sort().join('')
}

function sortLetters(value) {
  return String(value || '').toUpperCase().replace(/[^A-H]/g, '').split('').sort().join('')
}

function purgeQuestionRecords(draft, ids, subjects = new Set()) {
  for (const id of ids) {
    delete draft.questions[id]
    delete draft.threads[id]
  }
  draft.attempts = draft.attempts.filter((attempt) => !ids.has(attempt.questionId))
  for (const [key, record] of Object.entries(draft.daily)) {
    if (ids.has(record.questionId) || subjects.has(record.subjectId)) delete draft.daily[key]
  }
}

/**
 * 考研每日一题的业务服务。
 *
 * 提供方：Host。所有状态写入 Store（单文件 JSON，原子写），
 * Client 通过 /api/daily-question/rpc 调用同一批方法，因此界面操作与
 * 后续可能的 Agent 工具共享同一套业务逻辑。
 */
export class DailyQuestionService {
  constructor(ctx, { taskTimeoutMs, recognizeBank = recognizeBankImport } = {}) {
    this.ctx = ctx
    this.recognizeBank = recognizeBank
    this.store = new Store(resolveDataDir())
    this.inflightDaily = new Map()
    this.inflightFollowups = new Map()
    this.recovery = null
    this.attemptIndexes = new WeakMap()
    this.tasks = new Map()
    this.taskTimeoutMs = taskTimeoutMs
    this.imports = new Map()
    this.checkUpdates = createUpdateChecker()
    this.questionExport = new QuestionExport(this)
  }

  async init() {
    this.scheduleJudgmentCheck()
    await this.data()
  }

  async exportBackup() {
    return { data: await this.data() }
  }

  async deleteRecoveryPoint({ kind, version, confirmed } = {}) {
    if (confirmed !== true) throw requestError('请先确认删除恢复点')
    if (typeof version !== 'string' || !version) throw requestError('请重新选择要删除的恢复点')
    return { points: await this.store.deleteRecoveryPoint(kind, version) }
  }

  async restoreBackup({ data, kind, version, fileName, confirmed } = {}) {
    if (confirmed !== true) throw requestError('请先确认替换当前学习数据')
    if (this.tasks.size || this.questionExport.active || this.restoring) throw requestError('请等待当前任务完成，或取消后再恢复', 'STATE_CONFLICT')
    this.restoring = true
    try {
      const result = await this.store.restore(JSON.stringify(data), kind, { version, fileName })
      this.clearImports()
      this.questionExport.plans.clear()
      this.questionExport.jobs.clear()
      this.recovery = null
      return { ok: true, ...result }
    } finally {
      this.restoring = false
    }
  }

  runTask(key, details, run, onFailure) {
    if (this.disposed) return Promise.reject(new Error('插件已停止'))
    if (this.restoring) return Promise.reject(new Error('正在恢复学习数据，请稍后重试'))
    if (this.tasks.has(key)) return this.tasks.get(key).promise
    const job = { ...details, controller: new AbortController() }
    const execution = details.kind === 'questionExport' ? run(job.controller.signal) : withTimeout(run, { signal: job.controller.signal,
      timeoutMs: this.taskTimeoutMs ?? details.timeoutMs ?? (details.kind === 'daily' ? DAILY_TIMEOUT_MS : details.kind === 'revise' ? 10*60*1000 : 5*60*1000),
      message: '任务超时，已停止本次操作，可以重试',
    })
    job.promise = (onFailure ? execution.catch(onFailure) : execution)
      .finally(() => { if (this.tasks.get(key) === job) this.tasks.delete(key) })
    this.tasks.set(key, job)
    return job.promise
  }

  async cancelTask({ kind, subjectId, qid, clientMessageId, jobId, year }) {
    if (!['daily','revise','followup','importBank','previewStudyImport','refreshExamDate','questionExport'].includes(kind)) {
      throw requestError('不支持取消此类任务')
    }
    const jobs = [...this.tasks.values()].filter(job => {
      if (job.kind !== kind) return false
      if (kind === 'daily') return subjectId && job.subjectId === subjectId
      if (kind === 'questionExport') return jobId && job.jobId === jobId
      if (kind === 'refreshExamDate') return year == null || year === job.year
      if (kind === 'importBank' || kind === 'previewStudyImport') return !subjectId || job.subjectId === subjectId
      return qid && job.qid === qid && (kind !== 'followup' || !clientMessageId || job.clientMessageId === clientMessageId)
    })
    for (const job of jobs) job.controller.abort(Object.assign(new Error('任务已取消，可以重试'), { code:'TASK_CANCELLED' }))
    await Promise.allSettled(jobs.map((job) => job.promise))
    return { ok: true, cancelled: jobs.length }
  }

  dispose() {
    this.disposed = true
    this.clearImports()
    clearTimeout(this.judgmentTimer)
    this.judgmentTimer = null
    for (const job of this.tasks.values()) job.controller.abort(new Error('插件已停止，本次任务已取消'))
  }

  scheduleJudgmentCheck(retry = false) {
    const now = new Date()
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    const timer = setTimeout(async () => {
      let retry = false
      try { await this.data() }
      catch { retry = true }
      if (this.judgmentTimer === timer) this.scheduleJudgmentCheck(retry)
    }, retry ? 60_000 : midnight - now)
    this.judgmentTimer = timer.unref()
  }

  /* ------------------------------ 读取与状态 ------------------------------ */

  async data() {
    if (!this.recovery) {
      this.recovery = (async () => {
        const data = await this.store.read()
        if (Object.values(data.threads).some((thread) => thread.messages?.some(interruptedReply))) {
          await this.store.update((draft) => {
            for (const thread of Object.values(draft.threads)) {
              for (const message of thread.messages || []) if (interruptedReply(message)) message.status = 'failed'
            }
          })
        }
      })().catch((error) => { this.recovery = null; throw error })
    }
    await this.recovery
    const data = await this.store.read()
    const today = todayISO()
    if (this.judgmentCheck?.data === data && this.judgmentCheck.today === today) return data
    if (!data.attempts.some((attempt) => overdueJudgmentDate(attempt, today) && Object.hasOwn(data.questions, attempt.questionId))) {
      this.judgmentCheck = { data, today }
      return data
    }
    this.judgmentRun ??= this.store.update((draft) => this.settlePendingJudgments(draft, today))
      .finally(() => { this.judgmentRun = null })
    await this.judgmentRun
    return this.data()
  }

  async examState(year) {
    const data = await this.data()
    const targetYear = Number(year || data.settings.targetYear)
    const examInfo = resolveExamDate(targetYear, data.examDates)
    const countdown = computeCountdown(targetYear, examInfo)
    return { examInfo, countdown }
  }

  async bootstrap({ practiceOnly = false, includeToday = false } = {}) {
    const now = new Date()
    const today = todayISO(now)
    const nextDayAt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toISOString()
    let data = await this.data()
    const examDay = examToday(now)
    const options = yearOptions(examDay, data.examDates)
    // 旧设置可能落在窗口外（它的初试早已结束）：自动收敛到可选的最早一年
    if (!options.includes(data.settings.targetYear)) {
      await this.store.update((draft) => {
        const available = yearOptions(examDay, draft.examDates)
        if (!available.includes(draft.settings.targetYear)) draft.settings.targetYear = available[0]
        return draft
      }).catch(() => {})
      data = await this.data()
    }
    const examInfo = resolveExamDate(data.settings.targetYear, data.examDates, examDay)
    const countdown = computeCountdown(data.settings.targetYear, examInfo, examDay)
    const todayMap = {}
    for (const subjectId of data.settings.subjects) {
      const record = data.daily[`${today}|${subjectId}`]
      todayMap[subjectId] = record && data.questions[record.questionId]
        ? { questionId: record.questionId }
        : null
    }
    const active = data.settings.subjects.includes(data.settings.activeSubject)
      ? data.settings.activeSubject : data.settings.subjects[0]
    const assigned = includeToday && todayMap[active] && data.questions[todayMap[active].questionId]
    return {
      ok: true,
      dataFile: this.store.file,
      pluginVersion: PLUGIN_VERSION,
      today,
      now: now.toISOString(),
      nextDayAt,
      nextExamDayAt: addDays(examDay, 1) + 'T00:00:00+08:00',
      yearOptions: options,
      settings: data.settings,
      referenceExams: REFERENCE_EXAMS,
      examInfo,
      countdown,
      subjects: this.subjectViews(data, !practiceOnly),
      ...(practiceOnly ? { practiceOnly: true } : {
        customSubjects: data.customSubjects,
        banks: this.bankViews(data),
        syllabuses: this.syllabusViews(data),
        pastPapers: this.pastPaperViews(data),
      }),
      ...(assigned ? { todayQuestion: {
        question: this.questionView(data, assigned, { date: today }),
        thread: this.threadView(data, assigned.id),
      } } : {}),
      todayMap,
      dailyPlans: this.dailyPlans(data, today),
      failures: Object.fromEntries(data.settings.subjects.flatMap((id) => {
        const failure = !todayMap[id] && dailyFailure(data, id, today)
        return failure ? [[id, failure]] : []
      })),
      counts: this.counts(data),
    }
  }

  async managementData({ section }) {
    const data = await this.data()
    switch (section) {
      case 'subjects': return {
        customSubjects: data.customSubjects,
        bankItemCounts: Object.fromEntries(this.subjectViews(data).map(({ id, bankItemCount }) => [id, bankItemCount])),
      }
      case 'banks': return { banks: this.bankViews(data) }
      case 'syllabuses': return { syllabuses: this.syllabusViews(data) }
      case 'past-papers': return { pastPapers: this.pastPaperViews(data) }
      default: throw requestError('未知设置栏目')
    }
  }

  async practiceCounts() {
    return { counts: this.counts(await this.data()) }
  }

  subjectViews(data, withBankCounts = true) {
    const enabled = new Set(data.settings.subjects)
    const deleted = new Set(data.settings.deletedSubjects)
    return allSubjects(data.customSubjects).filter((subject) => !deleted.has(subject.id)).map((subject) => {
      const allowed = new Set(subject.types)
      return {
        id: subject.id,
        name: subject.name,
        code: subject.code || '',
        types: subject.types,
        typeLabels: subject.types.map((type) => QUESTION_TYPE_LABEL[type] || type),
        custom: Boolean(subject.custom),
        referenceSubjectId: subject.referenceSubjectId || '',
        referenceExamName: subject.referenceExamName || '',
        referenceExamCode: subject.referenceExamCode || '',
        enabled: enabled.has(subject.id),
        source: data.settings.subjectSource[subject.id] || 'auto',
        ...(withBankCounts ? { bankItemCount: data.banks.reduce((total, bank) => total
          + (!bank.subjectId || bank.subjectId === subject.id
            ? bank.items.filter((item) => isUsableBankItem(item) && (!item.type || allowed.has(item.type))).length : 0), 0) } : {}),
      }
    })
  }

  bankViews(data) {
    return data.banks.map((bank) => ({
      id: bank.id,
      name: bank.name,
      kind: bank.kind,
      fileName: bank.fileName,
      subjectId: bank.subjectId || '',
      importedAt: bank.importedAt,
      itemCount: bank.items.length,
      usable: bank.items.filter(isUsableBankItem).length,
      pendingAnswers: bank.items.filter((item) => item.answerStatus !== 'verified').length,
    }))
  }

  counts(data, date = todayISO()) {
    const result = Object.create(null)
    for (const id of data.settings.subjects) result[id] = { all: 0, favorite: 0, wrong: 0, review: 0 }
    for(const question of Object.values(data.questions)) {
      if (!question.subjectId) continue
      const count = result[question.subjectId] ??= { all: 0, favorite: 0, wrong: 0, review: 0 }
      count.all++
      if(question.favoriteAt)count.favorite++
      const attempts = this.attemptsOf(data, question.id)
      if (this.isWrong(question, attempts)) {
        count.wrong++
        if (reviewDue(question, attempts) <= date) count.review++
      }
    }
    return { ...result }
  }

  async studyStats() {
    const data = await this.data()
    const today = todayISO()
    const counts = this.counts(data, today)
    const enabled = new Set(data.settings.subjects)
    const newTotals = () => ({ attempts: 0, correct: 0, wrong: 0, pending: 0 })
    const subjects = new Map(allSubjects(data.customSubjects).map(({ id, name }) => [id, name]))
    for (const question of Object.values(data.questions)) {
      if (question.subjectId && !subjects.has(question.subjectId)) {
        subjects.set(question.subjectId, question.subjectName || question.subjectId)
      }
    }
    const rows = new Map([...subjects].filter(([id]) => enabled.has(id) || counts[id]?.all).map(([id, name]) => {
      const { all = 0, favorite = 0, wrong: wrongBook = 0, review = 0 } = counts[id] || {}
      return [id, { id, name, enabled: enabled.has(id), all, favorite, wrongBook, review, attempted: 0, ...newTotals() }]
    }))
    const totals = { ...newTotals(), attempted: 0, favorite: 0, wrongBook: 0, review: 0 }
    const rangeStart = (months) => {
      const { year, month, day } = addMonths(parseISODate(today), -months)
      return addDays(`${year}-${pad2(month)}-${pad2(day)}`, 1)
    }
    const monthStart = rangeStart(1)
    const yearStart = rangeStart(12)
    const days = new Map()
    for (let date = yearStart; date <= today; date = addDays(date, 1)) {
      days.set(date, { date, ...newTotals() })
    }
    const activeDates = new Set()
    const addAttempt = (summary, attempt) => {
      if (isJudged(attempt)) {
        summary.attempts++
        summary[attempt.result]++
      } else {
        summary.pending++
      }
    }
    for (const question of Object.values(data.questions)) {
      const row = rows.get(question.subjectId)
      if (!row) continue
      const attempts = this.attemptsOf(data, question.id)
      if (attempts.some(isJudged)) {
        totals.attempted++
        row.attempted++
      }
      for (const attempt of attempts) {
        addAttempt(totals, attempt)
        addAttempt(row, attempt)
        const date = attemptDate(attempt)
        if (date && date <= today && isJudged(attempt)) activeDates.add(date)
        if (days.has(date)) addAttempt(days.get(date), attempt)
      }
    }
    for (const row of rows.values()) {
      totals.favorite += row.favorite
      totals.wrongBook += row.wrongBook
      totals.review += row.review
    }
    let streak = 0
    let date = activeDates.has(today) ? today : addDays(today, -1)
    while (activeDates.has(date)) {
      streak++
      date = addDays(date, -1)
    }
    let longestStreak = 0
    let run = 0
    let previousDate = ''
    for (const date of [...activeDates].sort()) {
      run = previousDate && addDays(previousDate, 1) === date ? run + 1 : 1
      longestStreak = Math.max(longestStreak, run)
      previousDate = date
    }
    const daily = [...days.values()]
    const monthly = (start) => {
      const result = []
      for (const day of daily) {
        if (day.date < start) continue
        let bucket = result.at(-1)
        if (bucket?.date.slice(0, 7) !== day.date.slice(0, 7)) {
          bucket = { date: day.date, ...newTotals() }
          result.push(bucket)
        }
        bucket.endDate = day.date
        bucket.attempts += day.attempts
        bucket.correct += day.correct
        bucket.wrong += day.wrong
        bucket.pending += day.pending
      }
      return result
    }
    return { today, totals, streak, longestStreak, days: daily.slice(-7),
      ranges: { month: daily.filter((day) => day.date >= monthStart), halfYear: monthly(rangeStart(6)), year: monthly(yearStart) },
      subjects: [...rows.values()]
      .sort((a, b) => Number(b.enabled) - Number(a.enabled) || b.attempts - a.attempts) }
  }

  isWrong(question, attempts) {
    if (question.wrongBookRemoved) return false
    if (question.wrongBookAdded) return true
    return attempts.some((attempt) => attempt.questionId === question.id && attempt.result === 'wrong')
  }

  attemptsOf(data, qid) {
    let index=this.attemptIndexes.get(data)
    if(!index||index.source!==data.attempts||index.length!==data.attempts.length) {
      const byQuestion=new Map()
      for(const attempt of data.attempts) {
        if(!byQuestion.has(attempt.questionId))byQuestion.set(attempt.questionId,[])
        byQuestion.get(attempt.questionId).push(attempt)
      }
      index={source:data.attempts,length:data.attempts.length,byQuestion}
      this.attemptIndexes.set(data,index)
    }
    return index.byQuestion.get(qid)||[]
  }

  /* ------------------------------ 设置 ------------------------------ */

  memoryRows(data, subjectId, date = todayISO()) {
    return memoryRows(data, subjectId, date, {
      attemptsOf: (qid) => this.attemptsOf(data, qid), attemptDate, reviewDue,
      isWrong: (question, attempts) => this.isWrong(question, attempts),
    })
  }

  memorySubject(data, subjectId) {
    const subject = typeof subjectId === 'string' && findSubject(subjectId, data.customSubjects)
    if (!subject || data.settings.deletedSubjects.includes(subjectId)) throw requestError('科目不存在或已删除', 'NOT_FOUND')
    return subject
  }

  async getStudyMemory({ subjectId } = {}) {
    const data = await this.data()
    const enabled = data.settings.memoryEnabled === true
    const settings = { enabled, reinforce: data.settings.memoryReinforce === true }
    if (!enabled || !subjectId) return settings
    const subject = this.memorySubject(data, subjectId)
    const memory = subjectMemory(data, subjectId)
    return { ...settings, rows: this.memoryRows(data, subjectId), analysis: memory?.analysis || null,
      canSuggestMerges: mergeVocabulary(data, subject).length >= 2 }
  }

  async suggestMemoryMerges({ subjectId, offset = 0 } = {}) {
    if (!Number.isSafeInteger(offset) || offset < 0) throw requestError('标签范围无效')
    const data = await this.data()
    if (data.settings.memoryEnabled !== true) throw new Error('请先开启记忆与建议')
    const subject = this.memorySubject(data, subjectId)
    const { version, scope, key } = topicMergeContext(data, subject)
    const labels = mergeVocabulary(data, subject)
    const start = Math.min(offset, Math.max(0, labels.length - 2))
    const sample = labels.slice(start, start + MAX_TOPIC_MERGE_LABELS)
    const summary = { version, start, reviewed: sample.length, total: labels.length }
    if (sample.length < 2) return { ...summary, groups: [] }
    const epoch = data.settings.memoryEpoch
    return this.runTask(`memory-merges:${subjectId}:${version}:${start}`, { kind: 'memory', epoch }, async (signal) => {
      const groups = await suggestTopicMerges(this.ctx, subject, sample, scope, key, signal)
      signal.throwIfAborted()
      return { ...summary, groups }
    })
  }

  async applyMemoryMerges({ subjectId, version, groups } = {}) {
    return this.store.update((draft) => {
      if (draft.settings.memoryEnabled !== true) throw new Error('请先开启记忆与建议')
      const subject = this.memorySubject(draft, subjectId)
      const context = topicMergeContext(draft, subject)
      if (version !== context.version) throw new Error('归并建议已失效，请重新生成')
      if (!Array.isArray(groups) || !groups.length) throw requestError('请选择要应用的归并建议')
      const labels = mergeVocabulary(draft, subject)
      const accepted = validTopicMerges(groups, labels, context.key, context.scope)
      if (accepted.length !== groups.length) throw new Error('归并建议与当前标签不匹配，请重新生成')
      const updates = new Map(accepted.flatMap(({ target, sources }) => sources.map((source) => [source, target])))
      const aliases = new Map(Object.entries(context.saved?.topicAliases || {}))
      for (const [source, target] of aliases) aliases.set(source, updates.get(target) || target)
      for (const [source, target] of updates) aliases.set(source, target)
      draft.studyMemory = { ...draft.studyMemory, [subjectId]: {
        ...context.saved, topicAliases: Object.fromEntries(aliases), topicAliasRevision: randomUUID(),
      } }
      return { rows: this.memoryRows(draft, subjectId), canSuggestMerges: mergeVocabulary(draft, subject).length >= 2 }
    })
  }

  async saveMemoryPreferences({ enabled, reinforce } = {}) {
    if ((enabled !== undefined && typeof enabled !== 'boolean') || (reinforce !== undefined && typeof reinforce !== 'boolean')) {
      throw requestError('记忆设置无效')
    }
    const result = await this.store.update((draft) => {
      const previousEpoch = draft.settings.memoryEpoch
      if (enabled !== undefined && enabled !== draft.settings.memoryEnabled) {
        draft.settings.memoryEnabled = enabled
        draft.settings.memoryEpoch = randomUUID()
      }
      if (reinforce !== undefined) {
        if (draft.settings.memoryEnabled !== true) throw new Error('请先开启记忆与建议')
        draft.settings.memoryReinforce = reinforce
      }
      return { enabled: draft.settings.memoryEnabled === true, reinforce: draft.settings.memoryReinforce === true,
        epoch: draft.settings.memoryEpoch, previousEpoch }
    })
    for (const job of this.tasks.values()) {
      if (result.previousEpoch !== result.epoch && job.kind === 'memory' && job.epoch === result.previousEpoch) {
        job.controller.abort(new Error('记忆设置已变更，已取消这次分析'))
      }
    }
    return { enabled: result.enabled, reinforce: result.reinforce }
  }

  async saveMemoryNote({ subjectId, topic, note } = {}) {
    if (typeof note !== 'string' || note.length > 1000) throw requestError('错因笔记最多 1000 字')
    return this.store.update((draft) => {
      if (draft.settings.memoryEnabled !== true) throw new Error('请先开启记忆与建议')
      this.memorySubject(draft, subjectId)
      if (!this.memoryRows(draft, subjectId).some((row) => row.topic === topic || row.sourceNotes.some((source) => source.topic === topic))) {
        throw requestError('没有找到这个知识点', 'NOT_FOUND')
      }
      const saved = Object.hasOwn(draft.studyMemory, subjectId) ? draft.studyMemory[subjectId] : {}
      const notes = { ...saved?.notes, [topic]: note.trim() }
      if (!notes[topic]) delete notes[topic]
      draft.studyMemory = { ...draft.studyMemory, [subjectId]: { ...saved, notes } }
      return { note: note.trim() }
    })
  }

  async analyzeStudyMemory({ subjectId } = {}) {
    const data = await this.data()
    if (data.settings.memoryEnabled !== true) throw new Error('请先开启记忆与建议')
    const subject = this.memorySubject(data, subjectId)
    const epoch = data.settings.memoryEpoch
    return this.runTask('memory:' + subjectId + ':' + (epoch || ''), { kind: 'memory', epoch }, async (signal) => {
      const analysis = await analyzeMemory(this.ctx, subject, this.memoryRows(data, subjectId), signal)
      return this.store.update((draft) => {
        signal.throwIfAborted()
        if (draft.restoreToken !== data.restoreToken || draft.settings.memoryEnabled !== true || draft.settings.memoryEpoch !== epoch) {
          throw new Error('学习数据或记忆设置已变更，未保存本次分析')
        }
        this.memorySubject(draft, subjectId)
        const saved = Object.hasOwn(draft.studyMemory, subjectId) ? draft.studyMemory[subjectId] : {}
        draft.studyMemory = { ...draft.studyMemory, [subjectId]: { ...saved, analysis } }
        return analysis
      })
    })
  }

  async saveSettings(patch = {}) {
    const requested = patch.deleteSubjectIds === undefined ? [] : patch.deleteSubjectIds
    if (!Array.isArray(requested) || requested.some((id) => typeof id !== 'string' || !id)) throw requestError('待删除科目无效')
    const removedNames = []
    const data = await this.store.update((draft) => {
      const deleted = new Set(draft.settings.deletedSubjects)
      const removing = new Set(requested.filter((id) => !deleted.has(id)))
      for (const id of removing) {
        const subject = findSubject(id, draft.customSubjects)
        if (!subject) throw requestError('待删除科目不存在，请刷新科目管理', 'NOT_FOUND')
        removedNames.push(subject.name)
        deleted.add(id)
        delete draft.settings.subjectSource[id]
        delete draft.settings.dailySchedule[id]
        delete draft.failures[id]
        delete draft.syllabuses[id]
        delete draft.studyMemory[id]
        if (subject.custom) {
          const prefixes = ['auto_', 'independent_'].map((mode) => '['+JSON.stringify(mode+id)+',')
          for (const key of Object.keys(draft.examReferences)) {
            if (prefixes.some((prefix) => key.startsWith(prefix))) delete draft.examReferences[key]
          }
        }
      }
      if (removing.size) {
        draft.pastPapers = draft.pastPapers.filter((paper) => !removing.has(paper.subjectId))
        const ids = new Set(Object.values(draft.questions).filter((q) => removing.has(q.subjectId)).map((q) => q.id))
        purgeQuestionRecords(draft,ids,removing)
      }
      draft.settings.deletedSubjects = [...deleted]
      // 先落自定义科目，后面的 enabled 校验才能识别到它们。
      if (Array.isArray(patch.customSubjects)) {
        if (patch.customSubjects.some((item) => item?.referenceSubjectId === 'independent' && !(typeof item.referenceExamName === 'string' && item.referenceExamName.trim()))) {
          throw requestError('独立参考考试请填写准确的考试名称（院校自命题请包含院校名称）')
        }
        draft.customSubjects = patch.customSubjects
          .filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string')
          .map(migrateSubjectReference)
          .map((item) => ({
            id: item.id.slice(0, 60),
            name: item.name.slice(0, 60),
            code: typeof item.code === 'string' ? item.code.slice(0, 20) : '',
            types: normalizeCustomTypes(item.types),
            outline: Array.isArray(item.outline) ? item.outline.filter((line) => typeof line === 'string')
              .map((line) => line.trim().slice(0,120)).filter(Boolean).slice(0,20) : [],
            guidance: typeof item.guidance === 'string' ? item.guidance : '',
            referenceSubjectId: ['independent','auto'].includes(item.referenceSubjectId) ? item.referenceSubjectId : REFERENCE_EXAMS.find((exam) => exam.id === item.referenceSubjectId)?.id || '',
            referenceExamName: typeof item.referenceExamName === 'string' ? item.referenceExamName.trim().slice(0,100) : '',
            referenceExamCode: typeof item.referenceExamCode === 'string' ? item.referenceExamCode.trim().slice(0,20) : '',
          }))
      }
      if (patch.targetYear !== undefined) {
        const year = Math.trunc(Number(patch.targetYear))
        const allowed = yearOptions(examToday(), draft.examDates)
        if (!Number.isFinite(year) || !allowed.includes(year)) {
          throw requestError(`考研年份只能选 ${allowed[0]}、${allowed[1]}、${allowed[2]}（初试已结束的年份不再提供）`)
        }
        draft.settings.targetYear = year
      }
      draft.customSubjects = draft.customSubjects.filter((subject) => !deleted.has(subject.id))
      const known = new Set(allSubjects(draft.customSubjects).map((subject) => subject.id).filter((id) => !deleted.has(id)))
      const enabled = Array.isArray(patch.subjects) ? patch.subjects : draft.settings.subjects
      const nextEnabled = [...new Set(enabled.filter((id) => known.has(id)))]
      for (const id of nextEnabled) {
        if (!draft.settings.subjects.includes(id)) {
          draft.settings.dailySchedule[id] = { activation: randomUUID(), pendingStart: true }
        }
      }
      for (const id of draft.settings.subjects) {
        if (!nextEnabled.includes(id)) delete draft.settings.dailySchedule[id]
      }
      draft.settings.subjects = nextEnabled
      if (patch.subjectSource && typeof patch.subjectSource === 'object') {
        for (const [id, value] of Object.entries(patch.subjectSource)) {
          if (!known.has(id) || !['online', 'bank', 'auto'].includes(value)) continue
          draft.settings.subjectSource[id] = value
        }
      }
      if (patch.activeSubject !== undefined) {
        draft.settings.activeSubject = typeof patch.activeSubject === 'string' ? patch.activeSubject : null
      }
      if (!draft.settings.subjects.includes(draft.settings.activeSubject)) {
        draft.settings.activeSubject = draft.settings.subjects[0] || null
      }
      return draft
    }, { fields: requested.length ? undefined : ['settings', 'customSubjects', 'examDates'],
      backupBefore: () => removedNames.length ? `删除${removedNames.join('、')}前` : undefined })
    const { examInfo, countdown } = await this.examState()
    return {
      ok: true,
      settings: data.settings,
      customSubjects: data.customSubjects,
      subjects: this.subjectViews(data),
      counts: this.counts(data),
      dailyPlans: this.dailyPlans(data),
      examInfo,
      countdown,
    }
  }

  /* ------------------------------ 每日出题 ------------------------------ */

  dailyPlans(data, today = todayISO()) {
    const tomorrow = addDays(today, 1)
    const todaySkipped = data.settings.dailySkippedDates.includes(today)
    const tomorrowSkipped = data.settings.dailySkippedDates.includes(tomorrow)
    const nextDate = todaySkipped ? (tomorrowSkipped ? addDays(today, 2) : tomorrow) : today
    return Object.fromEntries(data.settings.subjects.map((id) => [id, {
      today, tomorrow, todaySkipped, tomorrowSkipped, nextDate,
      pendingStart: Boolean(data.settings.dailySchedule[id]?.pendingStart),
    }]))
  }

  async setDailySkip({ date, skip } = {}) {
    const data = await this.store.update((draft) => {
      const today = todayISO()
      const tomorrow = addDays(today, 1)
      if (typeof skip !== 'boolean' || (date !== tomorrow && !(date === today && !skip))) {
        throw requestError('出题日期已变化，请重试', 'STATE_CONFLICT')
      }
      const dates = draft.settings.dailySkippedDates.filter((value) => value >= today && value !== date)
      draft.settings.dailySkippedDates = skip ? [...dates, date] : dates
      return draft
    })
    return { dailyPlans: this.dailyPlans(data) }
  }

  async dailyProgress(subjectId) {
    const data = await this.data()
    if (!data.settings.subjects.includes(subjectId)) return { progress: null }
    const key = `${todayISO()}|${subjectId}`
    if (assignedQuestion(data, key, subjectId)) return { progress: { percent: 100, label: '题目已就绪' } }
    const generationKey = dailyGenerationKey(data, key, subjectId)
    const job = this.inflightDaily.get(generationKey)
    let progress = job?.claimed ? job.progress : null
    if (!progress) {
      const file = this.dailyLeaseFile(subjectId)
      const lease = await this.readDailyLease(file)
      if (activeDailyLease(lease, generationKey)) {
        const snapshot = await this.readDailyLease(file + '.progress')
        progress = snapshot?.id === lease.id ? snapshot.progress : lease.progress
      }
    }
    if (!progress) return { progress: null }
    const { percent, label, startedAt, lastOutputAt } = progress
    const now = Date.now()
    const elapsedMs = Number.isFinite(startedAt) ? Math.max(0, now - startedAt) : undefined
    return { progress: { percent, label, startedAt, elapsedMs,
      elapsedSeconds: elapsedMs === undefined ? undefined : Math.floor(elapsedMs / 1000),
      modelState: lastOutputAt === undefined ? undefined
        : lastOutputAt !== null && now - lastOutputAt < MODEL_OUTPUT_IDLE_MS ? 'receiving' : 'waiting',
    } }
  }

  dailyLeaseFile(subjectId) {
    return join(this.store.dir, `.daily-${createHash('sha256').update(subjectId).digest('hex')}.json`)
  }

  async readDailyLease(file) {
    const text = await this.store.readRaw(file)
    try { return JSON.parse(text) }
    catch (error) {
      if (error instanceof SyntaxError) return null
      throw error
    }
  }

  async claimDaily({ subjectId, date, key, generationKey, previousFailureId, manual, file, job }, signal) {
    let joinedId
    const inspect = async () => {
      signal.throwIfAborted()
      const data = await this.store.read()
      if (!data.settings.subjects.includes(subjectId)) throw new Error('该科目已停用')
      if (dailyGenerationKey(data, key, subjectId) !== generationKey) throw new Error('学习数据或科目状态已变更，请重新出题')
      if (date !== todayISO()) return { result: { status: 'date-changed' } }
      if (data.settings.dailySkippedDates.includes(date)) return { result: { status: 'skipped' } }
      const question = assignedQuestion(data, key, subjectId)
      if (question) return { result: { questionId: question.id, created: false, completed: true } }
      const lease = await this.readDailyLease(file)
      const failure = dailyFailure(data, subjectId, date)
      if (failure?.generationId && (failure.generationId === joinedId || failure.generationId !== previousFailureId)) {
        return { result: { status: 'failed', message: failure.message } }
      }
      if (activeDailyLease(lease, generationKey) && failure?.generationId !== lease.id) {
        joinedId = lease.id
        return { waiting: true }
      }
      if (!manual && failure) return { result: { status: 'failed', message: failure.message } }
      if (!manual && data.settings.dailySchedule[subjectId]?.pendingStart) return { result: { status: 'manual' } }
      return { data }
    }
    while (true) {
      let state = await inspect()
      if (state.data) state = await this.store.transaction(async () => {
        const latest = await inspect()
        if (latest.data) {
          signal.throwIfAborted()
          job.claimed = true
          await this.store.persist(JSON.stringify({
            key: generationKey, id: job.id, ownerPid: process.pid,
            expiresAt: Date.now() + (this.taskTimeoutMs ?? DAILY_TIMEOUT_MS),
            progress: job.progress,
          }), file)
        }
        return latest
      })
      if (!state.waiting) return state
      await delay(400, undefined, { signal })
    }
  }

  async ensureDaily(subjectId, { manual = false, date: expectedDate } = {}) {
    const data = await this.data()
    const subject = findSubject(subjectId, data.customSubjects)
    if (!subject) throw requestError(`未知科目：${subjectId}`, 'NOT_FOUND')
    if (!data.settings.subjects.includes(subjectId)) throw requestError('该科目尚未启用', 'STATE_CONFLICT')

    const date = todayISO()
    if (expectedDate && expectedDate !== date) return { ok: true, status: 'date-changed' }
    const key = `${date}|${subjectId}`
    const question = assignedQuestion(data, key, subjectId)
    if (question) {
      return { ok: true, question: this.questionView(data, question), thread: this.threadView(data, question.id), created: false }
    }

    const schedule = data.settings.dailySchedule[subjectId]
    if (data.settings.dailySkippedDates.includes(date)) return { ok: true, status: 'skipped' }
    const generationKey = dailyGenerationKey(data, key, subjectId)
    let job = this.inflightDaily.get(generationKey)
    if (!job) {
      const file = this.dailyLeaseFile(subjectId)
      job = { id: randomUUID(), progress: { percent: 5, label: '正在准备出题资料', startedAt: Date.now() } }
      const progressFile = file + '.progress'
      let syncing
      const release = async () => {
        if (!job.claimed) return
        await syncing
        return this.store.transaction(async () => {
          if ((await this.readDailyLease(file))?.id !== job.id) return
          await unlink(file)
          await unlink(progressFile).catch(() => {})
        }).catch(() => {})
      }
      const checkOwner = async () => {
        const lease = await this.readDailyLease(file)
        if (date !== todayISO()) throw Object.assign(new Error('出题日期已变化'), { code: 'DAILY_DATE_CHANGED' })
        if (lease?.id !== job.id) throw new Error('本次出题已失效，请重试')
      }
      job.promise = this.runTask('daily:' + generationKey, { kind: 'daily', subjectId },
        async (signal) => {
          const previousFailureId = dailyFailure(data, subjectId, date)?.generationId
          const claim = await this.claimDaily({ subjectId, date, key, generationKey, previousFailureId, manual, file, job }, signal)
          signal.throwIfAborted()
          if (claim.result) return claim.result
          let sharedProgress = job.progress
          const sync = setInterval(() => {
            if (signal.aborted || syncing || job.progress === sharedProgress) return
            const progress = job.progress
            // A late snapshot cannot overwrite the lease or impersonate a new generation.
            syncing = this.store.persist(JSON.stringify({ id: job.id, progress }), progressFile, { flush: false })
              .then(() => { sharedProgress = progress })
              .catch(() => {}).finally(() => { syncing = null })
          }, 500)
          signal.addEventListener('abort', () => clearInterval(sync), { once: true })
          try {
            const result = await this.createDaily(findSubject(subjectId, claim.data.customSubjects), date, key, signal, {
              sourceData: claim.data,
              checkOwner,
              onProgress: (percent, label, nextPercent) => {
                if (signal.aborted) return
                const start = Math.max(percent, job.progress.percent)
                job.progress = { percent: start, label, startedAt: Date.now() }
                if (nextPercent === undefined) return
                job.progress.lastOutputAt = null

                // 重试从当前进度继续，按阶段原来的占比使用剩余空间。
                const ceiling = start < DAILY_SAVE_PROGRESS ? DAILY_SAVE_PROGRESS : 99
                const span = (ceiling - start) * (nextPercent - percent) / (DAILY_SAVE_PROGRESS - percent)
                let outputChars = 0
                return (deltaChars) => {
                  if (signal.aborted) return
                  if (!deltaChars) {
                    if (job.progress.lastOutputAt !== null) job.progress = { ...job.progress, lastOutputAt: null }
                    return
                  }
                  outputChars += deltaChars
                  // shortcut: 模型输出总量未知，用已收到的字符估算阶段进度，逼近下一阶段前留出余量。
                  const estimate = start + span * outputChars / (1200 + outputChars)
                  const rounded = Math.floor(estimate * 10) / 10
                  job.progress = { ...job.progress, percent: Math.max(rounded, job.progress.percent), lastOutputAt: Date.now() }
                }
              },
            })
            clearInterval(sync)
            await release()
            return result
          } finally { clearInterval(sync) }
        },
        async (error) => {
          if (!job.claimed) throw error
          if (error?.code === 'DAILY_DATE_CHANGED' || date !== todayISO()) {
            await release()
            return { status: 'date-changed' }
          }
          await this.store.update(async (draft) => {
            await checkOwner()
            if (date === todayISO() && draft.restoreToken === data.restoreToken && draft.settings.subjects.includes(subjectId)
                && draft.settings.dailySchedule[subjectId]?.activation === schedule?.activation
                && !assignedQuestion(draft, key, subjectId)) {
              draft.failures[subjectId] = { date, at: nowISO(), generationId: job.id, message: error?.message || String(error) }
            }
          }).catch(() => {})
          await release()
          throw error
        }).finally(() => this.inflightDaily.delete(generationKey))
      this.inflightDaily.set(generationKey, job)
    }
    const result = await job.promise
    if (result.status) return { ok: true, ...result }
    const fresh = await this.data()
    return { ok: true, question: this.questionView(fresh, fresh.questions[result.questionId]), thread: this.threadView(fresh, result.questionId),
      created: result.created, ...(result.completed ? { completed: true } : {}) }
  }

  async createDaily(subject, date, key, signal, { sourceData, allowReinforcement = true, onProgress, checkOwner } = {}) {
    const data = sourceData || await this.data()
    const activation = data.settings.dailySchedule[subject.id]?.activation
    const source = data.settings.subjectSource[subject.id] || 'auto'
    const examInfo = resolveExamDate(data.settings.targetYear, data.examDates)
    const learningRows = this.memoryRows(data, subject.id, date)
    const followupFocus = learningRows.filter((row) => row.wrong > 0).slice(0, 6)
      .map(({ topic, recent, wrong }) => ({ topic, recent, wrong }))
    const targets = allowReinforcement && data.settings.memoryEnabled === true && data.settings.memoryReinforce === true
      ? reinforcementTopics(data, subject.id, date, learningRows) : []

    try {
      if (source !== 'online') {
        onProgress?.(12, '正在从题库选题')
        const picked = this.pickFromBank(data, subject, date, targets)
        if (picked) {
          onProgress?.(DAILY_SAVE_PROGRESS, '正在保存题目')
          return await this.publishBankQuestion({ ...picked, followupFocus }, subject, date, key, signal, data.restoreToken, activation, data.settings.memoryEpoch, checkOwner)
        }
        if (source === 'bank') {
          throw new Error('题库中没有符合该科目要求的可用题目：请先导入题库，或把该科目的出题来源切换为在线出题')
        }
      }

      const history = Object.values(data.questions).filter((question) => question.subjectId === subject.id)
      const generation = {
        ctx: this.ctx,
        subject,
        examInfo,
        signal,
        onProgress,
        history,
        topicAliases: subjectMemory(data, subject.id)?.topicAliases,
        followupFocus,
        localReferences: dailyExamReferences(subject,examInfo,data.pastPapers,
          Object.hasOwn(data.syllabuses,subject.id) ? data.syllabuses[subject.id] : undefined),
      }
      let target = targets[0]
      let result
      if (target) {
        try { result = await createVerifiedQuestion({ ...generation, reinforcement: { topic: target.topic, note: memoryNoteExcerpt(target) } }) }
        catch (issue) {
          signal?.throwIfAborted()
          if (!(issue instanceof QuestionGenerationError)) throw issue
          target = null
        }
      }
      const { question: generated, verification } = result || await createVerifiedQuestion(generation)
      const qid = `q_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`
      const stamp = nowISO()
      const record = {
        id: qid,
        subjectId: subject.id,
        subjectName: subject.name,
        type: generated.type,
        stem: generated.stem,
        options: generated.options,
        knowledge: generated.knowledge,
        coverageKnowledge: generated.coverageKnowledge,
        followupSuggestions: generated.followupSuggestions,
        coverageTopic:generated.coverageTopic,
        difficulty: generated.difficulty,
        examAlignment: generated.examAlignment,
        source: {
          kind: 'online',
          label: '在线出题（模型生成 + 独立校验）',
          url: '',
          model: verification.model || '',
        },
        assignedDate: date,
        createdAt: stamp,
        updatedAt: stamp,
        assignedCount: 1,
        lastAssignedDate: date,
        seenDates: [date],
        favoriteAt: null,
        answerStatusRaw: 'verified',
        publishVerification: verification,
        currentAnswer: {
          versionId: `v_${randomUUID().slice(0, 8)}`,
          answer: generated.answer,
          answerKey: generated.answerKey,
          explanation: generated.explanation,
          verified: true,
          basis: 'generated',
          verification,
          createdAt: stamp,
          firstShownAt: null,
          source: { kind: 'generated', label: '在线出题' },
        },
        answerVersions: [],
      }

      onProgress?.(DAILY_SAVE_PROGRESS, '正在保存题目')
      return await this.store.update(async (draft) => {
        signal?.throwIfAborted()
        if (draft.restoreToken !== data.restoreToken) throw new Error('学习数据已恢复，已取消这次出题')
        if (!draft.settings.subjects.includes(subject.id)) throw new Error('该科目已停用')
        if (draft.settings.dailySchedule[subject.id]?.activation !== activation) throw new Error('科目已重新启用，请手动开始出题')
        const assigned = assignedQuestion(draft, key, subject.id)
        if (assigned) return { questionId: assigned.id, created: false }
        if (target) assertReinforcementEnabled(draft.settings, data.settings.memoryEpoch)
        const history=Object.values(draft.questions).filter(question=>question.subjectId===subject.id)
        if(findQuestionRepeat(generated,indexQuestionHistory(history)))throw new Error('题目与已发布题目重复，已阻止发布，请重试生成新题')
        await checkOwner?.()
        signal?.throwIfAborted()
        draft.questions[qid] = record
        draft.daily[key] = { date, subjectId: subject.id, questionId: qid, status: 'ready', createdAt: stamp,
          ...(target ? { reinforcementTopic: target.topic } : {}) }
        if (draft.settings.dailySchedule[subject.id]) draft.settings.dailySchedule[subject.id].pendingStart = false
        if (date === todayISO()) delete draft.failures[subject.id]
        return { questionId: qid, created: true }
      })
    } catch (error) {
      if (signal?.aborted) throw signal.reason
      if (error?.code === 'DAILY_DATE_CHANGED') throw error
      if (error?.code === 'MEMORY_PREFERENCE_CHANGED' && allowReinforcement) {
        return this.createDaily(subject, date, key, signal, { sourceData: data, allowReinforcement: false, onProgress, checkOwner })
      }
      const message = error instanceof QuestionGenerationError
        ? error.message
        : `在线出题失败：${error?.message || error}`
      throw new Error(message)
    }
  }

  /** 从题库里挑一道近期没出过的题；只有一道可选时允许重复并标记。 */
  pickFromBank(data, subject, date, targets = []) {
    const candidates = []
    for (const bank of data.banks) {
      if (bank.subjectId && bank.subjectId !== subject.id) continue
      for (const item of bank.items) {
        if (!isUsableBankItem(item)) continue
        const qid = bankQuestionId(bank.id, item.id)
        const existing = data.questions[qid]
        if (existing && existing.subjectId !== subject.id) continue
        if (item.type && !subjectTypes(subject.id, data.customSubjects).includes(item.type)) continue
        candidates.push({ bank, item, qid, lastAssignedDate: existing?.lastAssignedDate || '' })
      }
    }
    if (!candidates.length) return null
    const key = memoryTopicKey(subject, subjectMemory(data, subject.id)?.topicAliases)
    for (const { topic } of targets) {
      const matching = candidates.filter(({ item, lastAssignedDate }) => !lastAssignedDate && memoryTopics(item, key).includes(topic))
      if (matching.length) {
        return { ...matching[Math.floor(Math.random() * matching.length)], repeated: false, reinforcementTopic: topic }
      }
    }
    candidates.sort((a, b) => String(a.lastAssignedDate).localeCompare(String(b.lastAssignedDate)))
    const pool = candidates.filter((candidate) => candidate.lastAssignedDate === candidates[0].lastAssignedDate)
    const chosen = pool[Math.floor(Math.random() * pool.length)]
    const repeated = Boolean(chosen.lastAssignedDate)
    return { ...chosen, repeated }
  }

  async publishBankQuestion(picked, subject, date, key, signal, restoreToken, activation, memoryEpoch, checkOwner) {
    const { bank, item, qid, repeated, reinforcementTopic, followupFocus } = picked
    const stamp = nowISO()
    return this.store.update(async (draft) => {
      await checkOwner?.()
      signal?.throwIfAborted()
      if (draft.restoreToken !== restoreToken) throw new Error('学习数据已恢复，已取消这次出题')
      if (!draft.settings.subjects.includes(subject.id)) throw new Error('该科目已停用')
      if (draft.settings.dailySchedule[subject.id]?.activation !== activation) throw new Error('科目已重新启用，请手动开始出题')
      const assigned = assignedQuestion(draft, key, subject.id)
      if (assigned) return { questionId: assigned.id, created: false }
      if (reinforcementTopic) assertReinforcementEnabled(draft.settings, memoryEpoch)
      const existing = draft.questions[qid]
      if (existing) {
        existing.followupSuggestions = prepareOpeningSuggestions(existing, undefined, followupFocus)
        existing.assignedCount = (existing.assignedCount || 1) + 1
        existing.lastAssignedDate = date
        existing.seenDates = Array.isArray(existing.seenDates) ? [...new Set([...existing.seenDates, date])] : [date]
        existing.updatedAt = stamp
        existing.repeated = repeated || existing.seenDates.length > 1
      } else {
        draft.questions[qid] = {
          id: qid,
          subjectId: subject.id,
          subjectName: subject.name,
          type: item.type,
          stem: item.stem,
          options: item.options || [],
          knowledge: item.knowledge || [],
          followupSuggestions: prepareOpeningSuggestions(item, undefined, followupFocus),
          difficulty: item.difficulty || 3,
          source: {
            kind: 'bank',
            label: `题库《${bank.name}》`,
            bankId: bank.id,
            fileName: bank.fileName || '',
            itemId: item.id,
          },
          assignedDate: date,
          createdAt: stamp,
          updatedAt: stamp,
          assignedCount: 1,
          lastAssignedDate: date,
          seenDates: [date],
          repeated: false,
          favoriteAt: null,
          answerStatusRaw: item.answerStatus === 'missing' ? 'missing' : 'unverified',
          publishVerification: {
            status: item.answerStatus === 'missing' ? 'missing' : 'unverified',
            at: bank.importedAt,
            method: 'import-parse',
            summary: item.answerStatus === 'missing'
              ? '导入题库中没有这道题的参考答案，需要用户补充'
              : '答案来自导入题库，尚未独立核验',
            issues: item.issues || [],
          },
          currentAnswer: {
            versionId: `v_${randomUUID().slice(0, 8)}`,
            answer: item.answer || '',
            answerKey: item.answerKey || '',
            explanation: item.explanation || '',
            verified: false,
            basis: 'imported',
            verification: {
              status: item.answerStatus === 'missing' ? 'missing' : 'unverified',
              at: bank.importedAt,
              method: 'import-parse',
              summary: '导入题库的原始答案与解析，未经独立核验',
              issues: item.issues || [],
            },
            createdAt: stamp,
            firstShownAt: null,
            source: { kind: 'imported', label: `题库《${bank.name}》` },
          },
          answerVersions: [],
        }
      }
      draft.daily[key] = { date, subjectId: subject.id, questionId: qid, status: 'ready', createdAt: stamp,
        ...(reinforcementTopic ? { reinforcementTopic } : {}) }
      if (draft.settings.dailySchedule[subject.id]) draft.settings.dailySchedule[subject.id].pendingStart = false
      if (date === todayISO()) delete draft.failures[subject.id]
      return { questionId: qid, created: true, repeated }
    })
  }

  /* ------------------------------ 题目视图 ------------------------------ */

  questionView(data, question, { attemptId, date = todayISO() } = {}) {
    const attempts = this.attemptsOf(data, question.id)
    const isToday=data.daily[`${date}|${question.subjectId}`]?.questionId===question.id
    const currentAttempts=isToday?attempts.filter(attempt=>attemptDate(attempt)===date):attempts
    const last = (attemptId ? attempts.find((attempt) => attempt.id === attemptId) : currentAttempts[currentAttempts.length - 1]) || null
    const revealed = Boolean(last)
    const answer = answerForAttempt(question, last)
    const isChoice = CHOICE_TYPES.has(question.type)
    const canSelect = isChoice && hasChoiceOptions(question.options)
    return {
      id: question.id,
      subjectId: question.subjectId,
      subjectName: question.subjectName,
      type: question.type,
      typeLabel: QUESTION_TYPE_LABEL[question.type] || question.type,
      /** 完形填空 / 阅读理解按选择题判分，前端据此渲染选项而不是“作答完毕”。 */
      isChoice,
      canSelect,
      stem: question.stem,
      options: question.options || [],
      knowledge: question.knowledge || [],
      difficulty: question.difficulty || 3,
      examAlignment: question.examAlignment ? {
        ...question.examAlignment,
        rationale: revealed ? question.examAlignment.rationale : '',
        warnings: revealed ? question.examAlignment.warnings || [] : [],
        outlineEvidence: revealed ? question.examAlignment.outlineEvidence : [],
        paperEvidence: revealed ? question.examAlignment.paperEvidence : [],
      } : null,
      source: question.source,
      assignedDate: isToday ? date : question.lastAssignedDate || question.assignedDate,
      practiceDate:isToday?date:null,
      todayAttemptCount: isToday ? currentAttempts.filter(isJudged).length : 0,
      createdAt: question.createdAt,
      assignedCount: question.assignedCount || 1,
      repeated: Boolean(question.repeated),
      favorite: Boolean(question.favoriteAt),
      favoriteAt: question.favoriteAt || null,
      attempts: attempts.map((attempt) => ({
        id: attempt.id,
        at: attempt.at,
        result: attempt.result,
        mode: attempt.mode,
        choice: attempt.choice || '',
        judgedAt: attempt.judgedAt || null,
        autoJudged: attempt.autoJudged === true,
        practiceDate:attemptDate(attempt),
        answerVersionId: attempt.answerVersionId,
      })),
      attemptCount: attempts.filter(isJudged).length,
      lastAttempt: last ? { id: last.id, at: last.at, result: last.result, mode: last.mode, choice: last.choice || '',
        autoJudgeDate: pendingJudgmentDate(last) || undefined, autoJudged: last.autoJudged === true } : null,
      openingSuggestions: revealed ? openingSuggestionsForAttempt(question, last) : [],
      answerState: revealed ? 'revealed' : 'locked',
      answerStatus: question.answerStatusRaw || 'verified',
      answerVersionUnknown: revealed && answer === undefined && Boolean(last?.answerVersionId || question.answerVersions?.length),
      historicalAnswer: Boolean(answer && answer !== question.currentAnswer),
      // 校验结论里通常写着答案与关键推导：未作答前只下发状态，不下发结论。
      publishVerification: question.publishVerification
        ? {
          status: question.publishVerification.status,
          at: question.publishVerification.at,
          method: question.publishVerification.method,
          summary: revealed ? (question.publishVerification.summary || '') : '',
          issues: revealed ? (question.publishVerification.issues || []) : [],
          trail: revealed ? (question.publishVerification.trail || []) : [],
        }
        : null,
      answer: revealed && answer
        ? {
          versionId: answer.versionId,
          answer: answer.answer,
          answerKey: canSelect ? gradingKey(question, answer) : '',
          explanation: answer.explanation,
          verified: Boolean(answer.verified),
          basis: answer.basis,
          verification: answer.verification,
          createdAt: answer.createdAt,
          firstShownAt: answer.firstShownAt,
          superseded: (question.answerVersions || []).length,
        }
        : null,
      wrongEver: this.isWrong(question, attempts),
      mastered: currentAttempts.findLast(isJudged)?.result === 'correct',
      pendingRevision: question.pendingRevision
        ? {
          candidateId: question.pendingRevision.candidateId,
          createdAt: question.pendingRevision.createdAt,
          reason: question.pendingRevision.reason || '',
          verification: question.pendingRevision.verification,
          answer: question.pendingRevision.answer,
          explanation: question.pendingRevision.explanation,
        }
        : null,
      threadId: question.id,
    }
  }

  summaryView(data, question) {
    const attempts = this.attemptsOf(data, question.id)
    const last = attempts.findLast(isJudged)
    return {
      id: question.id,
      subjectId: question.subjectId,
      type: question.type,
      typeLabel: QUESTION_TYPE_LABEL[question.type] || question.type,
      summary: summariseStem(question.stem),
      stem: question.stem,
      assignedDate: question.lastAssignedDate || question.assignedDate,
      attemptCount: attempts.filter(isJudged).length,
      favorite: Boolean(question.favoriteAt),
      wrongEver: this.isWrong(question, attempts),
      mastered: last ? last.result === 'correct' : false,
      difficulty: question.difficulty || 3,
      difficultyUnverified: question.examAlignment?.status === 'difficulty-unverified',
      knowledge: question.knowledge || [],
      answerStatus: question.answerStatusRaw || 'verified',
    }
  }

  async listQuestions({ subjectId, kind = 'all', page = 1, pageSize = 50, idsOnly = false, anchorId = '',
    query = '', type = '', mastery = '', topic = '' } = {}) {
    const data = await this.data()
    if (!subjectId) throw requestError('缺少科目')
    if(!['all','favorite','wrong','today','review'].includes(kind))throw requestError('未知题目栏目')
    if (typeof anchorId !== 'string') throw requestError('题目定位无效')
    if (typeof query !== 'string' || query.length > 120 || typeof type !== 'string' || typeof topic !== 'string' || topic.length > 120
        || !['', 'due', 'unmastered', 'mastered'].includes(mastery)) throw requestError('搜索条件无效')
    if(!Number.isInteger(page)||page<1||!Number.isInteger(pageSize)||pageSize<1||pageSize>100)throw requestError('分页参数无效，每页最多100道题')
    let questions = Object.values(data.questions).filter((question) => question.subjectId === subjectId)
    if (kind === 'favorite') questions = questions.filter((question) => question.favoriteAt)
    const dueDates = new Map()
    if (kind === 'wrong' || kind === 'review') {
      const date = todayISO()
      questions = questions.filter((question) => {
        const attempts = this.attemptsOf(data, question.id)
        if (!this.isWrong(question, attempts)) return false
        if (kind === 'wrong') {
          if (mastery === 'due') return reviewDue(question, attempts) <= date
          return !mastery || (attempts.findLast(isJudged)?.result === 'correct') === (mastery === 'mastered')
        }
        const due = reviewDue(question, attempts)
        if (due > date) return false
        dueDates.set(question.id, due || date)
        return true
      })
    }
    if (kind === 'today') {
      const record = data.daily[`${todayISO()}|${subjectId}`]
      questions = questions.filter((question) => question.id === record?.questionId)
    }
    const types = [...new Set(questions.map((q) => q.type))].map((value) => ({ value, label: QUESTION_TYPE_LABEL[value] || value }))
    if (type) questions = questions.filter((q) => q.type === type)
    if (topic) {
      const key = memoryTopicKey(findSubject(subjectId, data.customSubjects), subjectMemory(data, subjectId)?.topicAliases)
      const target = key(topic)
      questions = questions.filter((q) => memoryTopics(q, key).includes(target))
    }
    const terms = searchText(query).trim().split(/\s+/).filter(Boolean)
    if (terms.length) questions = questions.filter((q) => {
      const coverageLabels = Array.isArray(q.coverageKnowledge) ? q.coverageKnowledge : []
      const content = searchText([q.stem, q.coverageTopic, ...(q.knowledge || []), ...coverageLabels, q.type, QUESTION_TYPE_LABEL[q.type]].join(' '))
      return terms.every((term) => content.includes(term))
    })
    questions.sort((a, b) => (kind === 'review' ? dueDates.get(a.id).localeCompare(dueDates.get(b.id)) : 0)
      || String(b.lastAssignedDate || b.assignedDate).localeCompare(String(a.lastAssignedDate || a.assignedDate))
      || String(b.createdAt).localeCompare(String(a.createdAt)) || String(b.id).localeCompare(String(a.id)))
    const total=questions.length,totalPages=Math.max(1,Math.ceil(total/pageSize))
    if(idsOnly===true)return {ok:true,kind,subjectId,total,ids:questions.map(q=>q.id)}
    const anchorIndex = anchorId ? questions.findIndex((question) => question.id === anchorId) : -1
    if (anchorIndex >= 0) page = Math.floor(anchorIndex / pageSize) + 1
    page=Math.min(page,totalPages)
    return {
      ok: true,
      kind,
      subjectId,
      total,page,pageSize,totalPages,
      types,
      items: questions.slice((page-1)*pageSize,page*pageSize).map((question) => ({
        ...this.summaryView(data, question), ...(kind === 'review' ? { reviewDue: dueDates.get(question.id) } : {}),
      })),
    }
  }

  async getQuestion({ qid, attemptId }) {
    const data = await this.data()
    const question = data.questions[qid]
    if (!question) throw requestError('题目不存在或已删除', 'NOT_FOUND')
    const thread = this.threadView(data, qid)
    const date=todayISO()
    const isToday = data.daily[`${date}|${question.subjectId}`]?.questionId === qid
    return { ok: true, question: this.questionView(data, question, { date, attemptId }), thread, isToday,
      reviewRemovalId: attemptId && question.reviewRemovalId === attemptId ? attemptId : null }
  }

  threadView(data, qid) {
    const thread = data.threads[qid]
    const messages = thread?.messages || []
    const reply = messages.findLast((message) => message.role === 'assistant')
    return {
      threadId: qid,
      questionId: qid,
      messages,
      suggestions: messages.length ? continuedFollowupSuggestions(reply?.text, reply?.suggestions) : [],
      updatedAt: thread?.updatedAt || null,
    }
  }

  /* ------------------------------ 作答 ------------------------------ */

  settlePendingJudgments(draft, today) {
    for (const attempt of draft.attempts) {
      const date = overdueJudgmentDate(attempt, today)
      if (!date || !Object.hasOwn(draft.questions, attempt.questionId)) continue
      const question = draft.questions[attempt.questionId]
      const { year, month, day } = parseISODate(date)
      const midnight = new Date(year, month - 1, day).toISOString()
      this.applyJudgment(draft, question, attempt, 'wrong', midnight)
      attempt.autoJudged = true
    }
  }

  applyJudgment(draft, question, attempt, result, stamp) {
    attempt.judgedAt = stamp
    this.recordReviewResult(draft, question, attempt, result)
    attempt.result = result
    if (!question.updatedAt || question.updatedAt < stamp) question.updatedAt = stamp
  }

  recordReviewResult(draft, question, attempt, result) {
    if (result === 'wrong') {
      question.reviewCorrectStreak = 0
      if (question.wrongBookRemoved) {
        question.wrongBookRemoved = false
        question.wrongBookAddedAt = reviewStamp(attempt)
        delete question.reviewRemovalId
      }
      return
    }
    if (!attempt.fromReview || result !== 'correct') return
    const attempts = this.attemptsOf(draft, question.id)
    if (!this.isWrong(question, attempts)) return
    if (reviewDue(question, attempts) <= reviewDate(attempt)) {
      question.reviewCorrectStreak = (question.reviewCorrectStreak || 0) + 1
      if (question.reviewCorrectStreak >= 3) {
        question.wrongBookRemoved = true
        question.reviewRemovalId = attempt.id
      }
    }
  }

  async reveal({ qid, mode = 'submit', choice = '', attemptId, fromReview = false, fromToday = false }) {
    const id = attemptId || randomUUID()
    const duplicated = await this.store.update((draft) => {
      const question = draft.questions[qid]
      if (!question) throw requestError('题目不存在', 'NOT_FOUND')
      const now = new Date()
      const date = todayISO(now)
      this.settlePendingJudgments(draft, date)
      const existing = draft.attempts.find((item) => item.id === id)
      if (existing) {
        if (existing.questionId !== qid) throw requestError('作答 ID 已用于其他题目', 'STATE_CONFLICT')
        if (existing.mode !== mode || (existing.choice || '') !== (mode === 'submit' ? sortLetters(choice) : '')) {
          throw Object.assign(new Error('本轮已保存另一份作答，请查看已保存的结果'), { code: 'ATTEMPT_CONFLICT' })
        }
        return true
      }
      let result = 'pending'
      let normalizedChoice = ''
      if (mode === 'submit') {
        if (!CHOICE_TYPES.has(question.type)) throw requestError('主观题不支持提交选项')
        if (!hasChoiceOptions(question.options)) throw new Error('选项不完整，请使用“作答完毕”查看答案')
        normalizedChoice = normalizeChoice(choice, question)
        const key = gradingKey(question, question.currentAnswer)
        if (key) result = normalizedChoice === sortLetters(key) ? 'correct' : 'wrong'
      } else if (mode === 'giveup') {
        result = 'wrong'
      } else if (mode !== 'done') {
        throw requestError(`未知的作答方式：${mode}`)
      }
      const stamp = now.toISOString()
      if (question.currentAnswer && !question.currentAnswer.versionId) question.currentAnswer.versionId = `v_${randomUUID().slice(0, 8)}`
      const attempt = {
        id, questionId: qid, at: stamp, practiceDate: date,
        type: question.type, mode, choice: normalizedChoice, result,
        revealedAt: stamp, judgedAt: result === 'pending' ? null : stamp,
        answerVersionId: question.currentAnswer?.versionId ?? null,
      }
      if (fromReview === true) attempt.fromReview = true
      if (mode === 'done' && (fromReview === true || fromToday === true)) attempt.autoJudgeDate = addDays(date, 1)
      this.recordReviewResult(draft, question, attempt, result)
      draft.attempts.push(attempt)
      if (question.currentAnswer && !question.currentAnswer.firstShownAt) {
        question.currentAnswer.firstShownAt = stamp
      }
      question.updatedAt = stamp
      return false
    })
    const fresh = await this.data()
    if (!fresh.questions[qid]) throw requestError('题目已删除', 'NOT_FOUND')
    return { ok: true, question: this.questionView(fresh, fresh.questions[qid], { attemptId: id }), duplicated,
      reviewRemovalId: fresh.questions[qid].reviewRemovalId === id ? id : null }
  }

  async judge({ qid, verdict, attemptId }) {
    if (!['correct', 'wrong'].includes(verdict)) throw requestError('判定结果不合法')
    if (typeof attemptId !== 'string' || !attemptId) throw requestError('缺少本次作答ID，请重新打开题目后判定')
    const duplicated=await this.store.update((draft) => {
      const question = draft.questions[qid]
      if (!question) throw requestError('题目不存在', 'NOT_FOUND')
      const target = draft.attempts.find((attempt) => attempt.id === attemptId && attempt.questionId === qid)
      if (!target) throw requestError('本次作答不存在或不属于这道题', 'NOT_FOUND')
      const now = new Date()
      this.settlePendingJudgments(draft, todayISO(now))
      if (target.autoJudged === true && target.result === 'wrong') return true
      if (target.result !== 'pending' || target.judgedAt) {
        if (target.result === verdict && target.judgedAt) return true
        throw requestError('本次作答已判定，不能覆盖或改判其他作答', 'STATE_CONFLICT')
      }
      this.applyJudgment(draft, question, target, verdict, now.toISOString())
      return false
    })
    const data = await this.data()
    return { ok: true, question: this.questionView(data, data.questions[qid], {attemptId}), duplicated,
      reviewRemovalId: data.questions[qid]?.reviewRemovalId === attemptId ? attemptId : null }
  }

  async undoReviewRemoval({ qid, removalId }) {
    await this.store.update((draft) => {
      this.settlePendingJudgments(draft, todayISO())
      const question = draft.questions[qid]
      if (!removalId || !question?.wrongBookRemoved || question.reviewRemovalId !== removalId) {
        throw requestError('这次自动移出已无法撤销', 'STATE_CONFLICT')
      }
      question.wrongBookRemoved = false
      question.reviewCorrectStreak = 0
      delete question.reviewRemovalId
      question.updatedAt = nowISO()
    })
    return { ok: true }
  }

  async favorite({ qid, value }) {
    await this.store.update((draft) => {
      const question = draft.questions[qid]
      if (!question) throw requestError('题目不存在', 'NOT_FOUND')
      question.favoriteAt = value ? nowISO() : null
      question.updatedAt = nowISO()
      return draft
    }, { fields: ['questions'] })
    const data = await this.data()
    return { ok: true, question: this.questionView(data, data.questions[qid]), counts: this.counts(data) }
  }

  async removeFromWrongBook({ qid }) {
    await this.store.update((draft) => {
      this.settlePendingJudgments(draft, todayISO())
      const question = draft.questions[qid]
      if (!question) throw requestError('题目不存在', 'NOT_FOUND')
      question.wrongBookRemoved = true
      question.reviewCorrectStreak = 0
      delete question.reviewRemovalId
      question.updatedAt = nowISO()
      return draft
    })
    const data = await this.data()
    return { ok: true, question: this.questionView(data, data.questions[qid]), counts: this.counts(data) }
  }

  async bulkQuestions({ qids, action, confirmProtected = false }) {
    if (!Array.isArray(qids) || !qids.length || qids.some((id) => typeof id !== 'string' || !id)) {
      throw requestError('请选择需要管理的题目')
    }
    if (!['delete', 'favorite', 'unfavorite', 'wrong', 'unwrong'].includes(action)) throw requestError('未知的批量操作')
    const ids = new Set(qids)
    const result = await this.store.update((draft) => {
      this.settlePendingJudgments(draft, todayISO())
      const questions = [...ids].map((id) => {
        if (!Object.hasOwn(draft.questions, id)) throw requestError('部分题目已不存在，请刷新列表后重试', 'STATE_CONFLICT')
        return draft.questions[id]
      })
      const protectedCount = questions.filter((q) => q.favoriteAt || this.isWrong(q, this.attemptsOf(draft,q.id))).length
      if (action === 'delete' && protectedCount && confirmProtected !== true) {
        return { requiresConfirmation: true, protectedCount }
      }
      const stamp = nowISO()
      if (action === 'delete') purgeQuestionRecords(draft,ids)
      else {
        for (const q of questions) {
          if (action === 'favorite') q.favoriteAt = stamp
          if (action === 'unfavorite') q.favoriteAt = null
          if (action === 'wrong' || action === 'unwrong') {
            const alreadyWrong = this.isWrong(q, this.attemptsOf(draft, q.id))
            if (action === 'wrong' && !alreadyWrong) q.wrongBookAddedAt = stamp
            if (action === 'unwrong' || !alreadyWrong) {
              q.reviewCorrectStreak = 0
              delete q.reviewRemovalId
            }
            q.wrongBookAdded = action === 'wrong'
            q.wrongBookRemoved = action === 'unwrong'
          }
          q.updatedAt = stamp
        }
      }
      return { affected: ids.size }
    })
    return { ok: true, ...result, counts: this.counts(await this.data()) }
  }

  /* ------------------------------ 答案修订 ------------------------------ */

  async revise({ qid, reason = '' }) {
    return this.runTask('revise:'+qid, {kind:'revise',qid}, (signal) => this.createRevision({qid,reason}, signal))
  }

  async createRevision({ qid, reason }, signal) {
    const data = await this.data()
    const question = data.questions[qid]
    if (!question) throw requestError('题目不存在', 'NOT_FOUND')
    const subject = findSubject(question.subjectId, data.customSubjects)
    const examInfo = resolveExamDate(data.settings.targetYear, data.examDates)
    const result = await reviseAnswer({
      ctx: this.ctx,
      subject,
      examInfo,
      question,
      currentAnswer: question.currentAnswer,
      reason,
      signal,
    })
    const candidate = {
      candidateId: `c_${randomUUID().slice(0, 8)}`,
      answer: result.candidate.answer,
      answerKey: result.candidate.answerKey,
      explanation: result.candidate.explanation,
      verification: result.verification,
      createdAt: nowISO(),
      reason,
    }
    await this.store.update((draft) => {
      const target = draft.questions[qid]
      signal.throwIfAborted()
      if (draft.restoreToken !== data.restoreToken) throw new Error('学习数据已恢复，已取消这次修订')
      if (!target) throw requestError('题目不存在', 'NOT_FOUND')
      target.pendingRevision = candidate
      return draft
    })
    const fresh = await this.data()
    return { ok: true, question: this.questionView(fresh, fresh.questions[qid]) }
  }

  async confirmRevision({ qid, candidateId }) {
    const stamp = nowISO()
    await this.store.update((draft) => {
      const question = draft.questions[qid]
      if (!question) throw requestError('题目不存在', 'NOT_FOUND')
      const candidate = question.pendingRevision
      if (!candidate || (candidateId && candidate.candidateId !== candidateId)) {
        throw requestError('候选修订版本不存在或已失效', 'STATE_CONFLICT')
      }
      if (!candidate.verification || candidate.verification.status !== 'passed') {
        throw new Error('候选修订版本没有通过独立校验，不能替换正式答案')
      }
      question.answerVersions = Array.isArray(question.answerVersions) ? question.answerVersions : []
      question.answerVersions.push({
        ...question.currentAnswer,
        replacedAt: stamp,
        replacedBy: candidate.candidateId,
        reason: candidate.reason || '',
      })
      question.currentAnswer = {
        versionId: `v_${randomUUID().slice(0, 8)}`,
        answer: candidate.answer,
        answerKey: candidate.answerKey || '',
        explanation: candidate.explanation,
        verified: true,
        basis: 'revised',
        verification: candidate.verification,
        createdAt: stamp,
        firstShownAt: question.currentAnswer?.firstShownAt || null,
        source: { kind: 'revised', label: '用户请求修订并通过独立校验' },
      }
      question.pendingRevision = null
      question.answerStatusRaw = 'verified'
      question.updatedAt = stamp
      return draft
    })
    const data = await this.data()
    return { ok: true, question: this.questionView(data, data.questions[qid]) }
  }

  async discardRevision({ qid }) {
    await this.store.update((draft) => {
      const question = draft.questions[qid]
      if (!question) throw requestError('题目不存在', 'NOT_FOUND')
      question.pendingRevision = null
      return draft
    })
    const data = await this.data()
    return { ok: true, question: this.questionView(data, data.questions[qid]) }
  }

  /* ------------------------------ 追问 ------------------------------ */

  async followup({ qid, message, clientMessageId, attemptId }, onDelta) {
    const messageId = clientMessageId || randomUUID()
    const key = JSON.stringify([qid, messageId])
    if (this.inflightFollowups.has(key)) return this.inflightFollowups.get(key)
    const executionId = randomUUID()
    const task = this.runTask('followup:'+key, {kind:'followup',qid,clientMessageId:messageId},
      (signal) => this.createFollowup({ qid, message, clientMessageId: messageId, attemptId, executionId, onDelta }, signal))
      .catch(async (error) => {
        await this.store.update((draft) => {
          const target = draft.threads[qid]?.messages.find((item) => item.id === messageId)
          if (target?.executionId !== executionId || target.status !== 'pending') return Store.NO_CHANGE
          target.status = 'failed'
        }, { fields: ['threads'] }).catch(() => {})
        throw error
      }).finally(() => this.inflightFollowups.delete(key))
    this.inflightFollowups.set(key, task)
    return task
  }

  async createFollowup({ qid, message, clientMessageId, attemptId, executionId, onDelta }, signal) {
    const text = String(message || '').trim()
    if (!text) throw requestError('追问内容不能为空')
    if (text.length > 4000) throw requestError('追问内容过长，请精简后再发送')
    const data = await this.data()
    const question = data.questions[qid]
    if (!question) throw requestError('题目不存在', 'NOT_FOUND')

    const existingMessages = data.threads[qid]?.messages || []
    const failed = clientMessageId ? existingMessages.find((item) => item.id === clientMessageId) : null
    if (failed && failed.status !== 'failed') {
      // 同一条消息已经成功入队/作答过：不重复插入。
      return { ok: true, thread: this.threadView(data, qid), duplicated: true }
    }

    const shownAttemptId = failed && Object.hasOwn(failed, 'attemptId') ? failed.attemptId : attemptId ?? null
    const shownAttempt = this.attemptsOf(data, qid).find((attempt) => attempt.id === shownAttemptId)
    if (shownAttemptId !== null && !shownAttempt) throw requestError('追问对应的作答不存在或不属于这道题', 'NOT_FOUND')
    const answerDetail = shownAttempt ? answerForAttempt(question, shownAttempt) : question.currentAnswer
    const answerVersionId = answerDetail?.versionId ?? null
    const stamp = nowISO()
    const messageId = failed ? failed.id : (clientMessageId || randomUUID())

    // 先落盘用户消息：即使回复失败，用户输入也不会丢，并且可以按同一 id 重试。
    const queued = await this.store.update((draft) => {
      signal.throwIfAborted()
      if (draft.restoreToken !== data.restoreToken) throw new Error('学习数据已恢复，已取消这次追问')
      if (!draft.questions[qid]) throw requestError('题目已删除', 'NOT_FOUND')
      if (!draft.threads[qid]) {
        draft.threads[qid] = { threadId: qid, questionId: qid, generation: randomUUID(), messages: [], updatedAt: stamp }
      }
      const thread = draft.threads[qid]
      if (!thread.generation) thread.generation = randomUUID()
      const target = thread.messages.find((item) => item.id === messageId)
      if (target) {
        if (target.status !== 'failed') return { duplicated: true, generation: thread.generation }
        target.text = text
        target.status = 'pending'
        target.executionId = executionId
        target.ownerPid = process.pid
        target.attemptId = shownAttemptId
        target.answerVersionId = answerVersionId
      } else {
        thread.messages.push({
          id: messageId,
          threadId: qid,
          questionId: qid,
          role: 'user',
          text,
          createdAt: stamp,
          status: 'pending',
          executionId,
          ownerPid: process.pid,
          attemptId: shownAttemptId,
          answerVersionId,
        })
      }
      thread.updatedAt = stamp
      return { duplicated: false, generation: thread.generation }
    }, { fields: ['questions', 'threads', 'restoreToken'] })
    if (queued.duplicated) return { ok: true, thread: this.threadView(await this.data(), qid), duplicated: true }

    const history = (await this.data()).threads[qid]?.messages || []
    try {
      const answer = await answerFollowup({
        ctx: this.ctx,
        question,
        answerDetail,
        history: history.filter((item) => {
          if (item.id === messageId) return false
          if (!Object.hasOwn(item, 'answerVersionId')) return !question.answerVersions?.length
          return item.answerVersionId === answerVersionId
            && (answerVersionId !== null || !question.answerVersions?.length || item.attemptId === shownAttemptId)
        }),
        message: text,
        signal,
        onDelta,
      })
      const assistantMessage = {
        id: randomUUID(),
        threadId: qid,
        questionId: qid,
        role: 'assistant',
        text: answer.text,
        suggestions: answer.suggestions,
        createdAt: nowISO(),
        status: 'sent',
        attemptId: shownAttemptId,
        answerVersionId,
      }
      await this.store.update((draft) => {
        signal.throwIfAborted()
        if (!draft.questions[qid]) throw new Error('题目已删除')
        const thread = draft.threads[qid]
        const target = thread?.messages.find((item) => item.id === messageId)
        if (!thread || thread.generation !== queued.generation || !target || target.executionId !== executionId || target.status !== 'pending') throw new Error('本次追问已清空或失效，已丢弃迟到的回复')
        target.status = 'sent'
        thread.messages.push(assistantMessage)
        thread.updatedAt = assistantMessage.createdAt
        return draft
      }, { fields: ['questions', 'threads'] })
      const fresh = await this.data()
      return { ok: true, thread: this.threadView(fresh, qid) }
    } catch (error) {
      throw new Error(`回复生成失败：${error?.message || error}`)
    }
  }

  async clearThread({ qid }) {
    await this.store.update((draft) => {
      if (draft.threads[qid]) {
        draft.threads[qid].messages = []
        draft.threads[qid].generation = randomUUID()
        draft.threads[qid].updatedAt = nowISO()
      }
      return draft
    })
    await this.cancelTask({kind:'followup',qid})
    const data = await this.data()
    return { ok: true, thread: this.threadView(data, qid) }
  }

  /* ------------------------------ 大纲 ------------------------------ */

  previewStudyImport(args) {
    return this.runTask(randomUUID(), { kind: 'previewStudyImport', subjectId: args.subjectId, timeoutMs: 16 * 60_000 },
      signal => this.parseStudyImport(args, signal))
  }

  async parseStudyImport({ document, subjectId, year, type = '', fileName, kind, text, base64 }, signal) {
    if (!['syllabus', 'pastPaper'].includes(document)) throw requestError('未知的导入类型')
    if (typeof subjectId !== 'string' || typeof fileName !== 'string' || !fileName.trim()) throw requestError('请选择科目和文件')
    const data = await this.data()
    const subject = findSubject(subjectId, data.customSubjects)
    if (!subject || data.settings.deletedSubjects.includes(subjectId)) throw requestError('科目不存在或已删除', 'NOT_FOUND')
    if (document === 'pastPaper') {
      if (!Number.isInteger(year) || year < 1900 || year > new Date().getFullYear() + 1) throw requestError('请填写有效的真题年份')
      if (type !== '' && !subject.types.includes(type)) throw requestError('所选题型不在该科目的题型列表中')
    }
    const result = kind === 'pdf' ? await readImportPdf(this.ctx, studyPdfBytes(base64), signal)
      : { text: await readStudyDocument({ kind, text }), pages: [] }
    const failed = result.pages.some((entry) => entry.source === 'failed')
    let issue = ''
    let recognition
    if (!failed) {
      try {
        await readStudyDocument({ kind: 'md', text: result.text })
        recognition = await recognizeStudyImport(this.ctx, result.text, { document, subject, year, type, fileName, signal })
      }
      catch (error) { issue = error.message }
    }
    signal.throwIfAborted()
    const canSave = !failed && !issue
    let importId = null
    if (canSave) {
      importId = `imp_${randomUUID()}`
      this.cacheImport(importId, { document, subjectId, year, type, fileName, text: result.text, recognition,
        createdAt: Date.now(), restoreToken: data.restoreToken })
    }
    return { importId, fileName, subjectName: subject.name, year, canSave, issue, pages: result.pages, recognition,
      text: kind === 'pdf' ? '' : result.text }
  }

  async commitStudyImport({ importId }) {
    this.sweepImports()
    const pending = this.imports.get(importId)
    if (!pending?.document) throw requestError('导入预览已失效，请重新选择文件', 'STATE_CONFLICT')
    if (pending.restoreToken !== (await this.data()).restoreToken) throw requestError('学习数据已恢复，请重新预览资料', 'STATE_CONFLICT')
    if (!this.imports.delete(importId)) throw requestError('导入预览已提交，请重新选择文件', 'STATE_CONFLICT')
    const args = { ...pending, kind: 'md', expectedRestoreToken: pending.restoreToken ?? null }
    try {
      return pending.document === 'syllabus' ? await this.importSyllabus(args) : await this.importPastPaper(args)
    } catch (error) {
      this.cacheImport(importId, pending)
      throw error
    }
  }

  syllabusViews(data) {
    return Object.entries(data.syllabuses).map(([subjectId, {fileName,importedAt,text}]) => ({
      subjectId,fileName,importedAt,characters:text.length,
    }))
  }

  async importSyllabus({ subjectId, fileName, kind, text, base64, expectedRestoreToken, recognition }) {
    if (typeof subjectId !== 'string' || typeof fileName !== 'string' || !fileName.trim()) throw requestError('请选择科目和大纲文件')
    const content = await readStudyDocument({kind,text,base64})
    const data = await this.store.update((draft) => {
      if (expectedRestoreToken !== undefined && (draft.restoreToken ?? null) !== expectedRestoreToken) throw requestError('学习数据已恢复，请重新预览资料', 'STATE_CONFLICT')
      if (!findSubject(subjectId,draft.customSubjects) || draft.settings.deletedSubjects.includes(subjectId)) throw requestError('科目不存在或已删除', 'NOT_FOUND')
      draft.syllabuses = {...draft.syllabuses,[subjectId]:{fileName:fileName.trim().slice(0,160),importedAt:nowISO(),text:content,
        ...(recognition ? { scopeText: recognition.scopeText } : {})}}
      return draft
    })
    return {ok:true,syllabuses:this.syllabusViews(data)}
  }

  async removeSyllabus({ subjectId }) {
    const data = await this.store.update((draft) => {
      if (typeof subjectId !== 'string' || !Object.hasOwn(draft.syllabuses,subjectId)) throw requestError('该科目尚未导入大纲', 'NOT_FOUND')
      delete draft.syllabuses[subjectId]
      return draft
    })
    return {ok:true,syllabuses:this.syllabusViews(data)}
  }

  pastPaperViews(data) {
    return data.pastPapers.map(({subjectId,year,fileName,importedAt,type,types}) => ({
      subjectId,year,fileName,importedAt,type,types,
    })).sort((a,b) => b.year-a.year)
  }

  async importPastPaper({subjectId, year, type = '', fileName, kind, text, base64, expectedRestoreToken, recognition}) {
    if (typeof subjectId !== 'string' || typeof fileName !== 'string' || !fileName.trim()) throw requestError('请选择科目和真题文件')
    if (!Number.isInteger(year) || year < 1900 || year > new Date().getFullYear()+1) throw requestError('请填写有效的真题年份')
    const content = await readStudyDocument({kind,text,base64})
    const data = await this.store.update((draft) => {
      if (expectedRestoreToken !== undefined && (draft.restoreToken ?? null) !== expectedRestoreToken) throw requestError('学习数据已恢复，请重新预览资料', 'STATE_CONFLICT')
      const subject = findSubject(subjectId,draft.customSubjects)
      if (!subject || draft.settings.deletedSubjects.includes(subjectId)) throw requestError('科目不存在或已删除', 'NOT_FOUND')
      if (type !== '' && !subject.types.includes(type)) throw requestError('所选题型不在该科目的题型列表中')
      const normalized = content.replace(/\s+/g,'')
      const duplicate = draft.pastPapers.find((paper) => paper.subjectId === subjectId && paper.year !== year
        && paper.text.replace(/\s+/g,'') === normalized)
      if (duplicate) throw requestError(`相同正文已导入为 ${duplicate.year} 年，请核对试卷年份`, 'STATE_CONFLICT')
      const typeExcerpts = recognition?.typeExcerpts
      const types = subject.types.filter((value) => typeExcerpts ? Object.hasOwn(typeExcerpts, value) : paperTextForType(content,value,subject.types,type))
      draft.pastPapers = draft.pastPapers.filter((paper) => paper.subjectId !== subjectId || paper.year !== year)
      draft.pastPapers.push({subjectId,year,type,types,fileName:fileName.trim().slice(0,160),importedAt:nowISO(),text:content,
        ...(typeExcerpts ? { typeExcerpts } : {})})
      return draft
    })
    return {ok:true,pastPapers:this.pastPaperViews(data)}
  }

  async removePastPaper({subjectId, year}) {
    const data = await this.store.update((draft) => {
      draft.pastPapers = draft.pastPapers.filter((paper) => paper.subjectId !== subjectId || paper.year !== year)
      return draft
    })
    return {ok:true,pastPapers:this.pastPaperViews(data)}
  }

  /* ------------------------------ 题库 ------------------------------ */

  importBank(args) {
    return this.runTask(randomUUID(), { kind: 'importBank', subjectId: args.subjectId, timeoutMs: 16 * 60_000 },
      signal => this.parseBankImport(args, signal))
  }

  async parseBankImport({ name, kind, text, base64, fileName, subjectId, mode = 'model' }, signal) {
    if (mode !== 'model' && mode !== 'local') throw requestError('未知的题库导入方式')
    if (mode === 'local' && (kind !== 'md' || (fileName && !isMarkdownFile(fileName)))) {
      throw requestError('本地解析仅支持 .md 或 .markdown 文件')
    }
    const { restoreToken, customSubjects } = await this.data()
    let content = ''
    let pages = []
    if (kind === 'pdf') {
      if (!base64) throw requestError('缺少 PDF 文件内容')
      const bytes = Buffer.from(String(base64), 'base64')
      if (bytes.length > BANK_PDF_BYTES) throw requestError('PDF 文件过大（上限 40MB）', 'BODY_TOO_LARGE')
      const extracted = await readImportPdf(this.ctx, bytes, signal)
      content = extracted.text
      pages = extracted.pages
    } else {
      content = String(text || '')
      if (mode === 'local' && content.length > BANK_LOCAL_TEXT_LIMIT) throw requestError('本地解析最多支持 400 万字符，请拆分后再导入', 'BODY_TOO_LARGE')
      if (content.length > BANK_TEXT_LIMIT) throw requestError('Markdown 文件过大（上限 6MB）', 'BODY_TOO_LARGE')
    }

    const incomplete = pages.some((entry) => entry.source === 'failed')
    const filename = fileName || name || ''
    let parsed
    if (mode === 'local') parsed = parseBankText(content, { filename })
    else if (incomplete || !content.trim()) {
      parsed = { items: [], usable: 0, warnings: [incomplete ? 'PDF 有识别失败的页面，请修复后重新导入' : '未读取到可入库的题目正文'] }
    } else {
      parsed = await this.recognizeBank(this.ctx, content, { filename, signal, subject: findSubject(subjectId, customSubjects) })
    }
    signal.throwIfAborted()
    const importId = `imp_${randomUUID().slice(0, 8)}`
    this.cacheImport(importId, {
      importId,
      name: name || fileName || '未命名题库',
      kind,
      fileName: fileName || '',
      subjectId: subjectId || '',
      createdAt: Date.now(),
      items: parsed.items,
      incomplete,
      restoreToken,
      warnings: parsed.warnings,
    })
    const allWarnings = [...new Set(parsed.warnings)]
    return {
      ok: true,
      importId,
      name: name || fileName || '未命名题库',
      kind,
      mode,
      usable: parsed.usable,
      warnings: allWarnings,
      pages,
      sourceText: kind === 'pdf' ? '' : content,
      incomplete,
      items: parsed.items.map((item) => ({
        index: item.index,
        type: item.type,
        typeLabel: item.typeLabel,
        stem: item.stem,
        options: item.options,
        answer: item.answer,
        answerKey: item.answerKey,
        explanation: item.explanation,
        knowledge: item.knowledge,
        difficulty: item.difficulty,
        issues: item.issues,
        usable: isUsableBankItem(item),
        answerStatus: item.answerStatus,
      })),
      stats: {
        total: parsed.items.length,
        withAnswer: parsed.items.filter((item) => item.answer).length,
        blocked: parsed.items.length - parsed.usable,
      },
    }
  }

  clearImports() {
    clearTimeout(this.importTimer)
    this.imports.clear()
  }

  cacheImport(id, entry) {
    if (this.disposed) return
    this.imports.set(id, entry)
    this.sweepImports()
    while (this.imports.size > 8) this.imports.delete(this.imports.keys().next().value)
  }

  sweepImports() {
    clearTimeout(this.importTimer)
    const cutoff = Date.now() - IMPORT_TTL_MS
    let oldest = Infinity
    for (const [id, entry] of this.imports) {
      if (entry.createdAt <= cutoff) this.imports.delete(id)
      else oldest = Math.min(oldest, entry.createdAt)
    }
    if (oldest !== Infinity) this.importTimer = setTimeout(() => this.sweepImports(), oldest - cutoff).unref()
  }

  async commitBank({ importId, name, subjectId, excludedIndexes = [] }) {
    this.sweepImports()
    const pending = this.imports.get(importId)
    if (!pending || pending.document) throw requestError('导入结果已过期，请重新选择文件导入', 'STATE_CONFLICT')
    if (pending.incomplete) throw new Error('仍有 PDF 页面识别失败，不能入库')
    if (!Array.isArray(excludedIndexes) || excludedIndexes.some((index) => !Number.isInteger(index) || index < 1 || index > pending.items.length)) {
      throw requestError('导入勾选有误，请重新选择题目')
    }
    const excluded = new Set(excludedIndexes)
    const usable = pending.items.filter((item) => !excluded.has(item.index) && isUsableBankItem(item))
    if (!usable.length) throw requestError('没有可用的题目可以入库：请检查文件结构后重新导入')
    const bankId = `bank_${randomUUID().slice(0, 8)}`
    const bank = {
      id: bankId,
      name: String(name || pending.name || '未命名题库').slice(0, 120),
      kind: pending.kind,
      fileName: pending.fileName || '',
      subjectId: subjectId || pending.subjectId || '',
      importedAt: nowISO(),
      items: usable.map((item, index) => ({
        id: String(index + 1),
        type: item.type,
        stem: item.stem,
        options: item.options,
        answer: item.answer,
        answerKey: item.answerKey,
        explanation: item.explanation,
        knowledge: item.knowledge,
        difficulty: item.difficulty,
        issues: item.issues,
        answerStatus: item.answer ? 'unverified' : 'missing',
      })),
    }
    this.imports.delete(importId)
    try {
      await this.store.update((draft) => {
        if (draft.restoreToken !== pending.restoreToken) throw requestError('学习数据已恢复，请重新预览题库', 'STATE_CONFLICT')
        if (draft.settings.deletedSubjects.includes(bank.subjectId)) throw requestError('科目已删除，请重新选择题库关联科目', 'STATE_CONFLICT')
        draft.banks.push(bank)
      })
    } catch (error) {
      this.cacheImport(importId, pending)
      throw error
    }
    const data = await this.data()
    return { ok: true, bank: this.bankViews(data).find((item) => item.id === bankId), banks: this.bankViews(data), subjects: this.subjectViews(data) }
  }

  async deleteBank({ bankId }) {
    const data = await this.data()
    const bank = data.banks.find((item) => item.id === bankId)
    if (!bank) throw requestError('题库不存在', 'NOT_FOUND')
    const keptQuestions = Object.values(data.questions).filter((question) => question.source?.bankId === bankId).length
    await this.store.update((draft) => {
      draft.banks = draft.banks.filter((item) => item.id !== bankId)
      return draft
    })
    const fresh = await this.data()
    return {
      ok: true,
      banks: this.bankViews(fresh),
      subjects: this.subjectViews(fresh),
      keptQuestions,
      message: `题库《${bank.name}》已删除；已出过的 ${keptQuestions} 道题目及其作答记录、收藏和追问都已保留。`,
    }
  }

  /* ------------------------------ 考试日期 ------------------------------ */

  refreshExamDate({ year }) {
    return this.runTask('exam:' + (year || 'current'), { kind: 'refreshExamDate', year, timeoutMs: 25_000 }, async signal => {
      const data = await this.data()
      const targetYear = Number(year || data.settings.targetYear)
      const web = this.ctx.get?.('web')
      const result = await verifyExamDateOnline({ year: targetYear, web, signal })
      signal.throwIfAborted()
      if (!result.ok) {
        return { ok: false, reason: result.reason, checked: result.checked || [], examInfo: resolveExamDate(targetYear, data.examDates) }
      }
      await this.store.update((draft) => {
        signal.throwIfAborted()
        if (draft.restoreToken !== data.restoreToken) throw requestError('学习数据已恢复，请重新核验日期', 'STATE_CONFLICT')
        draft.examDates[String(targetYear)] = result.record
        return draft
      })
      const fresh = await this.data()
      const examInfo = resolveExamDate(targetYear, fresh.examDates)
      return {
        ok: true,
        checked: result.checked || [],
        examInfo,
        countdown: computeCountdown(targetYear, examInfo),
      }
    })
  }

  /* ------------------------------ 科目 ------------------------------ */

  async addSubject({ subjectId, source }) {
    const data = await this.data()
    const subject = findSubject(subjectId, data.customSubjects)
    if (!subject || data.settings.deletedSubjects.includes(subjectId)) throw requestError(`科目不存在：${subjectId}`, 'NOT_FOUND')
    const subjects = data.settings.subjects.includes(subjectId)
      ? data.settings.subjects
      : [...data.settings.subjects, subjectId]
    return this.saveSettings({
      subjects,
      activeSubject: subjectId,
      subjectSource: source ? { [subjectId]: source } : undefined,
    })
  }

  async removeSubject({ subjectId }) {
    const data = await this.data()
    if (!data.settings.subjects.includes(subjectId)) throw requestError('该科目未启用', 'STATE_CONFLICT')
    const remaining = data.settings.subjects.filter((id) => id !== subjectId)
    const kept = Object.values(data.questions).filter((question) => question.subjectId === subjectId).length
    const result = await this.saveSettings({
      subjects: remaining,
    })
    return {
      ...result,
      message: `科目已停用，保留 ${kept} 道题目及其作答记录。可在科目管理中重新启用。`,
    }
  }
}

export function bankQuestionId(bankId, itemId) {
  return `bank:${bankId}:${itemId}`
}
