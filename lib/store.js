import { mkdir, readdir, readFile, rename, rmdir, stat, unlink, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import path from 'node:path'
import { examToday, parseISODate, validExamDateRange, yearOptions } from './exam-dates.js'
import { safeHttpUrl } from './links.js'
import { RETIRED_SUBJECTS, migrateSubjectReference } from './subjects.js'

export function ownerExited(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return true
  try { process.kill(pid, 0); return false }
  catch (error) { return error.code === 'ESRCH' }
}

function statVersion({ dev, ino, size, mtimeNs, ctimeNs }) {
  return `${dev}:${ino}:${size}:${mtimeNs}:${ctimeNs}`
}

/** Bump when the persisted shape changes incompatibly. */
export const DATA_VERSION = 1

/**
 * Resolve the directory that owns this user's study data.
 *
 * The file lives outside the session workspace on purpose: it must survive
 * plugin reinstalls, workspace switches and session deletion, and it must not
 * be rewritten by agent tools. `DSH_DAILY_QUESTION_DATA_DIR` overrides the
 * location.
 */
export function resolveDataDir() {
  if (process.env.DSH_DAILY_QUESTION_DATA_DIR) return process.env.DSH_DAILY_QUESTION_DATA_DIR
  if (process.env.DSH_PROFILE_DIR) return path.join(process.env.DSH_PROFILE_DIR, 'daily-question')
  return path.join(process.env.DSH_HOME || path.join(homedir(), '.dsh'), 'daily-question')
}

export function emptyData() {
  const now = new Date().toISOString()
  return {
    version: DATA_VERSION,
    createdAt: now,
    updatedAt: now,
    settings: {
      /** 目标考研年份（入学年份），例如 2028 表示 2028 年入学。 */
      targetYear: yearOptions()[0],
      /** 已启用科目 id，按用户顺序排列。 */
      subjects: [],
      deletedSubjects: [],
      /** 科目 id -> 'online' | 'bank' | 'auto' */
      subjectSource: {},
      dailySchedule: {},
      dailySkippedDates: [],
      memoryEnabled: false,
      memoryReinforce: false,
      /** 上次查看的科目。 */
      activeSubject: null,
    },
    /** 用户自定义科目的定义（可选扩展）。 */
    customSubjects: [],
    /** qid -> Question（只保存已经正式出过的题）。 */
    questions: {},
    /** `${date}|${subjectId}` -> 今日题目分配记录。 */
    daily: {},
    /** 作答记录（题目与作答分离，支持一题多次作答）。 */
    attempts: [],
    studyMemory: {},
    /** qid -> { threadId, messages: Message[], updatedAt } */
    threads: {},
    /** 导入的题库。 */
    banks: [],
    /** 科目 id -> 用户导入的大纲正文和文件信息。 */
    syllabuses: {},
    /** 用户按科目及年份导入的真题。 */
    pastPapers: [],
    /** 年份 -> 经核验/估算的考试日期记录。 */
    examDates: {},
    /** 旧版联网资料，保留供数据兼容。 */
    examReferences: {},
    /** 生成失败、需要用户重试的科目 -> 原因。 */
    failures: {},
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

const nonEmptyString = (value) => typeof value === 'string' && value.trim().length > 0
const optionalISODate = (value) => value == null || value === '' || Boolean(parseISODate(value))
const optionalTimestamp = (value) => value == null || value === ''
  || typeof value === 'string' && Boolean(parseISODate(value.slice(0, 10))) && Number.isFinite(Date.parse(value))

function validateBackupState(data, rawSettings) {
  const { settings } = data
  const { targetYear } = rawSettings
  if ((targetYear !== undefined && (!Number.isInteger(targetYear) || targetYear < 1001 || targetYear > 9999))
      || ![...settings.subjects, ...settings.deletedSubjects].every(nonEmptyString)
      || (settings.activeSubject != null && !nonEmptyString(settings.activeSubject))
      || typeof settings.memoryEnabled !== 'boolean' || typeof settings.memoryReinforce !== 'boolean'
      || !Object.values(settings.subjectSource).every((source) => ['auto', 'online', 'bank'].includes(source))
      || !settings.dailySkippedDates.every((date) => parseISODate(date))
      || !Object.values(settings.dailySchedule).every((entry) => isPlainObject(entry)
        && (entry.activation === undefined || nonEmptyString(entry.activation))
        && (entry.pendingStart === undefined || typeof entry.pendingStart === 'boolean'))) {
    throw new Error('备份中的科目设置或出题日程格式无效')
  }
  for (const [key, entry] of Object.entries(data.daily)) {
    const match = /^(\d{4}-\d{2}-\d{2})\|(.+)$/.exec(key)
    if (!match || !parseISODate(match[1]) || !isPlainObject(entry) || !nonEmptyString(entry.questionId)
        || (entry.date !== undefined && entry.date !== match[1])
        || (entry.subjectId !== undefined && entry.subjectId !== match[2])) {
      throw new Error('备份中的每日出题分配格式无效')
    }
  }
  for (const [year, entry] of Object.entries(data.examDates)) {
    if (!/^\d{4}$/.test(year) || !isPlainObject(entry) || !['official', 'estimated', 'unverified'].includes(entry.status)
        || !optionalISODate(entry.date) || !optionalISODate(entry.endDate)
        || !optionalTimestamp(entry.verifiedAt) || !optionalTimestamp(entry.publishedAt)
        || (entry.schedule !== undefined && (!Array.isArray(entry.schedule) || !entry.schedule.every(nonEmptyString)))
        || ((entry.date || entry.endDate || entry.status === 'official') && !validExamDateRange(entry.date, entry.endDate))) {
      throw new Error('备份中的考研日期格式无效')
    }
    if (Object.hasOwn(entry, 'sourceUrl')) entry.sourceUrl = safeHttpUrl(entry.sourceUrl)
  }
  if (!Object.values(data.failures).every((entry) => isPlainObject(entry) && nonEmptyString(entry.message)
      && optionalISODate(entry.date) && optionalTimestamp(entry.at))
      || !Object.values(data.studyMemory).every(isPlainObject)) {
    throw new Error('备份中的出题状态或学习记忆格式无效')
  }
  for (const question of Object.values(data.questions)) {
    const alignment = question.examAlignment
    if (alignment == null) continue
    if (!isPlainObject(alignment) || (alignment.sources !== undefined
        && (!Array.isArray(alignment.sources) || !alignment.sources.every(isPlainObject)))) {
      throw new Error('备份中的试题来源格式无效')
    }
    for (const source of alignment.sources || []) {
      for (const field of ['url', 'publisherUrl']) {
        if (Object.hasOwn(source, field)) source[field] = safeHttpUrl(source[field])
      }
    }
  }
}

/** Fill in fields added by a newer plugin version without touching user data. */
function normalize(raw) {
  if (!isPlainObject(raw)) throw new Error('数据文件格式不正确，根节点应为对象')
  if (Object.hasOwn(raw, 'version')) {
    if (!Number.isSafeInteger(raw.version) || raw.version < 1) throw new Error('数据文件的格式版本无效')
    if (raw.version > DATA_VERSION) {
      throw Object.assign(new Error(`数据文件版本 ${raw.version} 高于当前支持的版本 ${DATA_VERSION}，请升级插件后重试`),
        { code: 'DATA_VERSION_UNSUPPORTED' })
    }
  }
  const base = emptyData()
  const data = { ...base, ...raw }
  for (const key of ['settings', 'questions', 'daily', 'threads', 'examDates', 'examReferences', 'syllabuses', 'failures', 'studyMemory']) {
    if (!isPlainObject(data[key])) throw new Error(`数据字段 ${key} 应为对象`)
  }
  for (const key of ['customSubjects', 'attempts', 'banks', 'pastPapers']) {
    if (!Array.isArray(data[key])) throw new Error(`数据字段 ${key} 应为数组`)
  }
  data.settings = { ...base.settings, ...data.settings }
  delete data.settings.shuffleOptions
  for (const key of ['subjects', 'deletedSubjects']) {
    if (!Array.isArray(data.settings[key])) throw new Error(`数据字段 settings.${key} 应为数组`)
  }
  if (!isPlainObject(data.settings.subjectSource)) throw new Error('数据字段 settings.subjectSource 应为对象')
  if (!isPlainObject(data.settings.dailySchedule)) throw new Error('数据字段 settings.dailySchedule 应为对象')
  if (!Object.hasOwn(raw.settings || {}, 'dailySkippedDates')) {
    data.settings.dailySkippedDates = [...new Set(Object.values(data.settings.dailySchedule)
      .flatMap((schedule) => Array.isArray(schedule?.skippedDates) ? schedule.skippedDates : []))]
  }
  if (!Array.isArray(data.settings.dailySkippedDates)) throw new Error('数据字段 settings.dailySkippedDates 应为数组')
  for (const schedule of Object.values(data.settings.dailySchedule)) {
    if (isPlainObject(schedule)) delete schedule.skippedDates
  }
  data.settings.subjects = data.settings.subjects.filter((id) => !RETIRED_SUBJECTS.has(id))
  if (RETIRED_SUBJECTS.has(data.settings.activeSubject)) {
    data.settings.activeSubject = data.settings.subjects[0] || null
  }
  data.customSubjects = data.customSubjects.map(migrateSubjectReference)
  if (!Number.isFinite(raw.settings?.targetYear)) data.settings.targetYear = yearOptions(examToday(), data.examDates)[0]
  data.version = DATA_VERSION
  return data
}

/**
 * Single-file JSON store with serialized, atomic (write + rename) persistence.
 *
 * Every mutation goes through `update()` so a concurrent reader never observes
 * a half-written file, and a failed write surfaces to the caller instead of
 * being swallowed.
 */
export class Store {
  static NO_CHANGE = Symbol()

  constructor(dir = resolveDataDir()) {
    this.dir = dir
    this.file = path.join(dir, 'data.json')
    this.data = emptyData()
    this.raw = undefined
    this.snapshotVersion = undefined
    this.pendingRead = null
    this.lock = path.join(dir, '.write-lock')
    this.queue = Promise.resolve()
  }

  async fileVersion(file = this.file) {
    try {
      return statVersion(await stat(file, { bigint: true }))
    } catch (error) {
      if (error.code === 'ENOENT') return null
      throw new Error(`暂时无法读取学习数据：${error.message}。请检查文件权限或占用情况后重试。`, { cause: error })
    }
  }

  async load() {
    for (let attempt = 0; attempt < 4; attempt++) {
      const version = await this.fileVersion()
      if (version === this.snapshotVersion) return this.data
      const pending = this.pendingRead?.version === version ? this.pendingRead
        : (this.pendingRead = { version, promise: this.readSnapshot(version) })
      try {
        const data = await pending.promise
        if (data) return data
      } finally {
        if (this.pendingRead === pending) this.pendingRead = null
      }
    }
    throw Object.assign(new Error('学习数据正在更新，请稍后重试'), { code: 'DATA_BUSY' })
  }

  async readSnapshot(version) {
    let text
    try { text = await this.readRaw() }
    catch (error) {
      throw new Error(`暂时无法读取学习数据：${error.message}。请检查文件权限或占用情况后重试。`, { cause: error })
    }
    // 另一实例可能在读取过程中原子替换文件，版本与内容必须对应。
    if (version !== await this.fileVersion()) return null
    try {
      const data = text === this.raw ? this.data : text === null ? emptyData() : normalize(JSON.parse(text))
      this.raw = text
      this.data = data
      this.snapshotVersion = version
      return data
    } catch (error) {
      if (error.code === 'DATA_VERSION_UNSUPPORTED') throw error
      throw Object.assign(new Error(`学习数据格式有误，已保留原文件：${this.file}。请检查文件或从备份恢复。`,
        { cause: error }), { code: 'DATA_INVALID' })
    }
  }

  read() {
    return this.load()
  }

  async readRaw(file = this.file) {
    try { return await readFile(file, 'utf8') }
    catch (error) { if (error.code === 'ENOENT') return null; throw error }
  }

  transaction(run) {
    const locked = async () => {
      await mkdir(this.dir, { recursive: true })
      const deadline = Date.now() + 3000
      const owner = `${process.pid}-${randomUUID()}`
      const ready = `${this.lock}.${owner}`
      // Publish a nonempty directory atomically. Only the exact dead owner's marker may be removed.
      await mkdir(path.join(ready, owner), { recursive: true })
      try {
        while (true) {
          const entries = await readdir(this.lock).catch(error => {
            if (error.code === 'ENOENT') return null
            throw error
          })
          if (!entries) {
            try { await rename(ready, this.lock); break }
            catch (error) {
              if (!['EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES'].includes(error.code)) throw error
            }
          } else if (entries.length === 1) {
            const match = /^([1-9]\d{0,9})-[\da-f-]{36}$/.exec(entries[0])
            if (match && Number(match[1]) <= 0x7fffffff && ownerExited(Number(match[1]))) {
              try {
                await rmdir(path.join(this.lock, entries[0]))
                await rmdir(this.lock)
              } catch (error) {
                if (error.code !== 'ENOENT') throw error
              }
              continue
            }
          }
          if (Date.now() >= deadline) {
            throw Object.assign(new Error(`学习数据正在被占用，请稍后重试。若所有宿主都已关闭且仍无法保存，请检查写入锁：${this.lock}`),
              { code: 'DATA_BUSY' })
          }
          await new Promise(resolve => setTimeout(resolve, 40))
        }
        try { return await run() }
        finally { await rename(this.lock, ready) }
      } finally {
        await rmdir(path.join(ready, owner))
        await rmdir(ready)
      }
    }
    this.queue = this.queue.then(locked, locked)
    return this.queue
  }

  /**
   * Run one mutation and persist it before resolving.
   *
   * The callback works on a deep copy, so a throw leaves both the in-memory
   * state and the file untouched. Mutations are serialized: the next one
   * starts only after the previous write settles.
   */
  update(mutate, { backupBefore, fields } = {}) {
    return this.transaction(async () => {
      const data = await this.read()
      // A scoped mutation only receives copies of the fields it can change.
      const changes = structuredClone(fields ? Object.fromEntries(fields.map(key => [key, data[key]])) : data)
      const result = await mutate(changes)
      if (result === Store.NO_CHANGE) return
      const draft = fields ? { ...data, ...changes } : changes
      draft.updatedAt = new Date().toISOString()
      const label = backupBefore?.()
      if (label) {
        const checkpoint = this.backupFile('before-delete')
        await this.persist(JSON.stringify(data), checkpoint)
        await this.saveRecoveryLabel(checkpoint, label)
      }
      const text = JSON.stringify(draft)
      this.snapshotVersion = await this.persist(text)
      this.data = draft
      this.raw = text
      return result === changes ? draft : result
    })
  }

  write(data) {
    const expected = this.raw
    return this.transaction(async () => {
      await this.load()
      if (this.raw !== null && expected !== this.raw) throw new Error('学习数据已被另一个实例修改，请重新读取后再保存')
      const text = JSON.stringify(data ?? this.data)
      await this.persist(text)
      this.raw = undefined
      this.snapshotVersion = undefined
    })
  }

  backupFile(kind) {
    if (!['before-delete', 'before-restore'].includes(kind)) throw new Error('未知的恢复点')
    return path.join(this.dir, `${kind}.json`)
  }

  async saveRecoveryLabel(file, label) {
    // A separate label keeps the original checkpoint bytes intact, even if they are damaged.
    try {
      const version = await this.fileVersion(file)
      if (version) await this.persist(JSON.stringify({ version, label }), `${file}.meta.json`)
    } catch { /* The checkpoint still works without its label. */ }
  }

  async recoveryPoint(kind) {
    const file = this.backupFile(kind)
    const info = await stat(file, { bigint: true }).catch((error) => {
      if (error.code === 'ENOENT') return null
      throw error
    })
    if (!info) return null
    const version = statVersion(info)
    const metadata = await this.readRaw(`${file}.meta.json`).then(JSON.parse).catch(() => null)
    const label = metadata?.version === version && nonEmptyString(metadata.label) ? metadata.label : undefined
    return { kind, at: info.mtime.toISOString(), version, label }
  }

  async recoveryPoints() {
    const points = await Promise.all(['before-delete', 'before-restore'].map((kind) => this.recoveryPoint(kind)))
    return points.filter(Boolean)
  }

  deleteRecoveryPoint(kind, version) {
    const file = this.backupFile(kind)
    return this.transaction(async () => {
      const currentVersion = await this.fileVersion(file)
      if (currentVersion !== null) {
        if (version !== currentVersion) throw new Error('恢复点已更新，请重新打开「备份与恢复」后再删除。')
        await unlink(file)
        await unlink(`${file}.meta.json`).catch(() => {})
      }
      return this.recoveryPoints()
    })
  }

  async restore(text, kind, { version, fileName } = {}) {
    return this.transaction(async () => {
      const source = kind ? await this.recoveryPoint(kind) : null
      if (kind && version !== undefined && source?.version !== version) {
        throw new Error('恢复点已更新，请重新打开「备份与恢复」后再恢复。')
      }
      const contents = kind ? await this.readRaw(this.backupFile(kind)) : text
      if (typeof contents !== 'string') throw new Error('没有可用的备份文件')
      let data
      try {
        const input = JSON.parse(contents)
        if (!isPlainObject(input) || !Object.hasOwn(input, 'version') || !Object.hasOwn(input, 'settings')
            || !Object.hasOwn(input, 'questions') || !Object.hasOwn(input, 'attempts')) throw new Error('缺少学习数据字段')
        data = normalize(input)
        if (!Object.entries(data.questions).every(([id, q]) => isPlainObject(q) && q.id === id && typeof q.stem === 'string'
            && (q.options === undefined || Array.isArray(q.options) && q.options.every(isPlainObject))
            && (q.knowledge === undefined || Array.isArray(q.knowledge))
            && (q.answerVersions === undefined || Array.isArray(q.answerVersions) && q.answerVersions.every(isPlainObject)))
            || !data.attempts.every((a) => isPlainObject(a) && nonEmptyString(a.questionId)
              && (a.result === undefined || ['pending', 'correct', 'wrong'].includes(a.result))
              && optionalISODate(a.practiceDate) && optionalTimestamp(a.at)
              && optionalTimestamp(a.revealedAt) && optionalTimestamp(a.judgedAt)
              && optionalISODate(a.autoJudgeDate) && (a.autoJudged === undefined || typeof a.autoJudged === 'boolean'))
            || !data.banks.every((b) => isPlainObject(b) && Array.isArray(b.items) && b.items.every(isPlainObject))
            || !data.pastPapers.every((p) => isPlainObject(p) && typeof p.text === 'string')
            || !Object.values(data.syllabuses).every((s) => isPlainObject(s) && typeof s.text === 'string')
            || !Object.values(data.threads).every((t) => isPlainObject(t) && Array.isArray(t.messages)
              && t.messages.every(isPlainObject))) {
          throw new Error('备份中的题目、作答、题库、资料或追问格式无效')
        }
        validateBackupState(data, input.settings)
      } catch (error) {
        throw new Error(`无法恢复学习数据：${error.message}`, { cause: error })
      }
      const previous = await this.readRaw()
      data.restoreToken = randomUUID()
      // 已恢复的追问快照可能曾在另一窗口生成。使迟到的回复失效。
      for (const thread of Object.values(data.threads)) {
        thread.generation = randomUUID()
        for (const message of thread.messages) if (message?.status === 'pending') message.status = 'failed'
      }
      const checkpoint = this.backupFile('before-restore')
      const filename = typeof fileName === 'string'
        ? fileName.split(/[/\\]/).at(-1).replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 160) : ''
      const label = kind === 'before-delete' ? `恢复「${source?.label || '删除科目前'}」快照前`
        : kind === 'before-restore' ? '从上次恢复前的快照还原数据前'
          : filename ? `从备份文件「${filename}」恢复数据前` : '恢复备份数据前'
      // 恢复源就是这个恢复点时，等正式文件写入成功后再轮换它。
      const nextCheckpoint = kind === 'before-restore' && previous !== null
        ? path.join(this.dir, `before-restore-${randomUUID()}.json`) : null
      if (previous !== null) {
        await this.persist(previous, nextCheckpoint || checkpoint)
        if (!nextCheckpoint) await this.saveRecoveryLabel(checkpoint, label)
      }
      const updated = JSON.stringify(data)
      try { this.snapshotVersion = await this.persist(updated) }
      catch (error) {
        if (nextCheckpoint) await unlink(nextCheckpoint).catch(() => {})
        throw error
      }
      this.data = data
      this.raw = updated
      if (nextCheckpoint) {
        try { await rename(nextCheckpoint, checkpoint) }
        catch { return { warning: `学习数据已恢复，恢复前的文件保存在：${nextCheckpoint}` } }
        await this.saveRecoveryLabel(checkpoint, label)
      }
      return {}
    })
  }

  async persist(text, file = this.file, { flush = true } = {}) {
    const tmp = `${file}.${randomUUID()}.tmp`
    try {
      await writeFile(tmp, text, { encoding: 'utf8', flag: 'wx', flush })
      for (let attempt = 0; ; attempt++) {
        try {
          await rename(tmp, file)
          break
        } catch (error) {
          // On Windows a concurrent reader can briefly prevent replacing the file.
          if (process.platform !== 'win32' || attempt >= 4 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error
          await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)))
        }
      }
      // Atomic replacement can change ctime, so cache the final file's version.
      return file === this.file ? (await this.fileVersion(file).catch(() => null)) ?? undefined : undefined
    } catch (error) {
      await unlink(tmp).catch(() => {})
      throw error
    }
  }
}
