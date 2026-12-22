import { requestError } from './errors.js'
import { createHash, randomInt, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { access, copyFile, mkdir, mkdtemp, realpath, stat, writeFile, link, rm } from 'node:fs/promises'
import path from 'node:path'
import { parseISODate, todayISO } from './exam-dates.js'
import { QUESTION_TYPE_LABEL } from './subjects.js'
import { exportConfig, EXPORT_LIMITS } from './question-export-config.js'
import { createExportDocument, createExportAssets, openExportPrinter } from './question-export-render.js'

const PAGE_SIZE = 12
const TTL = 30 * 60_000

const typeLabel = (type) => QUESTION_TYPE_LABEL[type] || type
const exportDate = (question) => parseISODate(question.assignedDate) ? question.assignedDate
  : (Array.isArray(question.seenDates) ? question.seenDates.filter(parseISODate).sort()[0] : null) || null

function safeName(name) {
  const safe = String(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim().replace(/[. ]+$/, '')
  return Array.from(safe).slice(0, 60).join('') || '未命名科目'
}

function sortQuestions(rows, sort) {
  if (sort === 'random') {
    for (let i = rows.length - 1; i > 0; i--) {
      const pick = randomInt(i + 1)
      const previous = rows[i]
      rows[i] = rows[pick]
      rows[pick] = previous
    }
    return
  }
  rows.sort((a, b) => {
    if (sort === 'wrong-count') return b.wrongCount - a.wrongCount || a.id.localeCompare(b.id)
    if (sort === 'wrong-rate') return (b.wrongRate ?? -1) - (a.wrongRate ?? -1) || a.id.localeCompare(b.id)
    if (!a.date || !b.date) return Number(!a.date) - Number(!b.date) || a.id.localeCompare(b.id)
    return (sort === 'date-asc' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)) || a.id.localeCompare(b.id)
  })
}

export function exportCatalog(service, data) {
  const deleted = new Set(data.settings.deletedSubjects)
  const subjects = new Map(service.subjectViews(data, false).map(({ id, name, enabled, types }) =>
    [id, { id, name, enabled, types: new Set(types) }]))
  for (const { subjectId, subjectName, type } of Object.values(data.questions)) {
    if (!subjectId || deleted.has(subjectId)) continue
    if (!subjects.has(subjectId)) subjects.set(subjectId, {
      id: subjectId, name: subjectName || subjectId, enabled: false, types: new Set(),
    })
    if (type) subjects.get(subjectId).types.add(type)
  }
  return [...subjects.values()].map(({ types, ...subject }) => ({
    ...subject, types: [...types].map((id) => ({ id, label: typeLabel(id) })),
  }))
}

function selectQuestions(service, data, config, subjectIds) {
  const subjects = new Set(config.subjects.filter((id) => subjectIds.has(id)))
  const types = new Map([...subjects].map((id) => [id, new Set(Object.hasOwn(config.types, id) ? config.types[id] : [])]))
  const eligible = Object.values(data.questions).filter((q) => subjects.has(q.subjectId) &&
    (!types.get(q.subjectId).size || types.get(q.subjectId).has(q.type)))
  const selected = new Set(config.selected)
  const chosen = eligible.filter((q) => {
    switch (config.scope) {
      case 'favorite': return Boolean(q.favoriteAt)
      case 'wrong': return service.isWrong(q, service.attemptsOf(data, q.id))
      case 'custom': return selected.has(q.id)
      default: return true
    }
  })
  return { eligible, chosen, subjectCount: new Set(chosen.map((q) => q.subjectId)).size }
}

function scopeKey(config) {
  const subjects = [...config.subjects].sort()
  return JSON.stringify([subjects, subjects.map((id) => [...(Object.hasOwn(config.types, id) ? config.types[id] : [])].sort()),
    config.scope, config.scope === 'custom' ? [...config.selected].sort() : null, config.sort])
}

const selectionId = (questions) => createHash('sha256').update(JSON.stringify(questions.map(({ id }) => id).sort())).digest('hex')

function makeGroups(service, data, subjects, chosen, sort) {
  const groups = new Map(subjects.map(({ id, name }) => [id, { id, name, rows: [] }]))
  for (const q of chosen) {
    const attempts = service.attemptsOf(data, q.id)
    const wrongCount = attempts.filter(({ result }) => result === 'wrong').length
    const judged = wrongCount + attempts.filter(({ result }) => result === 'correct').length
    groups.get(q.subjectId).rows.push({
      id: q.id, type: q.type, typeLabel: typeLabel(q.type || '未分类'), date: exportDate(q), wrongCount,
      wrongRate: judged ? wrongCount / judged : null,
      stem: q.stem, options: Array.isArray(q.options) ? q.options : [],
      answer: q.currentAnswer?.answer, explanation: q.currentAnswer?.explanation,
    })
  }
  return [...groups.values()].filter(({ rows }) => rows.length).map((group) => {
    sortQuestions(group.rows, sort)
    return group
  })
}

async function commitExport(directory, filename, content, images, signal) {
  const stage = await mkdtemp(path.join(directory, '.export-'))
  try {
    const staged = path.join(stage, 'document')
    const extension = path.extname(filename)
    const base = filename.slice(0, -extension.length)
    for (let serial = 1; ; serial++) {
      signal.throwIfAborted()
      const stem = base + (serial === 1 ? '' : `_${serial}`)
      const output = path.join(directory, stem + extension)
      const assets = images.size ? path.join(directory, stem + '_资源') : null
      if (assets) {
        try { await mkdir(assets, { mode: 0o700 }) }
        catch (error) { if (error.code === 'EEXIST') continue; throw error }
      }
      try {
        for (const [name, image] of images) await writeFile(path.join(assets, name), image.bytes, { flag: 'wx', mode: 0o600 })
        await writeFile(staged, typeof content === 'function' ? content(stem + '_资源') : content, { mode: 0o600 })
        signal.throwIfAborted()
        try { await link(staged, output) }
        catch (error) {
          if (!['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS'].includes(error.code)) throw error
          await copyFile(staged, output, constants.COPYFILE_EXCL)
        }
        return output
      } catch (error) {
        if (assets) await rm(assets, { recursive: true, force: true })
        if (error.code !== 'EEXIST') throw error
      }
    }
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}

export class QuestionExport {
  constructor(service) {
    this.service = service
    this.plans = new Map()
    this.jobs = new Map()
  }

  get directory() { return path.resolve(this.service.store.dir, 'exports') }

  async options() {
    return { subjects: exportCatalog(this.service, await this.service.data()), directory: this.directory, limits: EXPORT_LIMITS }
  }

  async preview({ config: raw, filter = {} }) {
    const config = exportConfig(raw)
    const data = await this.service.data()
    const subjects = new Map(exportCatalog(this.service, data).map((subject) => [subject.id, subject]))
    const { eligible, chosen, subjectCount } = selectQuestions(this.service, data, config, subjects)
    const result = { count: chosen.length, subjectCount, selectionId: selectionId(chosen) }
    const validIds = new Set(eligible.map(({ id }) => id))
    result.validSelected = config.selected.filter((id) => validIds.has(id))
    if (config.scope !== 'custom') return result
    const query = typeof filter.query === 'string' ? filter.query.trim().slice(0, 120).normalize('NFKC').toLowerCase() : ''
    const matched = eligible.filter((q) => (!filter.subject || q.subjectId === filter.subject) &&
      (!filter.type || q.type === filter.type) &&
      (!query || [q.stem, ...(q.knowledge || [])].join(' ').normalize('NFKC').toLowerCase().includes(query)))
    const totalPages = Math.max(1, Math.ceil(matched.length / PAGE_SIZE))
    const page = Math.min(totalPages, Number.isInteger(filter.page) && filter.page > 0 ? filter.page : 1)
    return { ...result,
      matchingIds: matched.map(({ id }) => id), page, totalPages,
      items: matched.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((q) => ({
        id: q.id, subject: subjects.get(q.subjectId).name, type: typeLabel(q.type),
        stem: q.stem || '无题干', firstAssignedDate: exportDate(q),
      })) }
  }

  async start({ config: raw, planId, customDirectory, expectedCount, expectedSubjects, expectedSelection, retryJobId }) {
    for (const map of [this.plans, this.jobs]) {
      for (const [id, item] of map) if (!item.running && Date.now() - item.at > TTL) map.delete(id)
    }
    if (this.service.restoring || this.service.disposed) throw requestError('导出暂不可用，请稍后重试', 'STATE_CONFLICT')
    if (this.active) throw requestError('已有题目导出正在运行，请在完成后重试', 'STATE_CONFLICT')
    this.active = true
    try {
      if (retryJobId) {
        const job = this.jobs.get(retryJobId)
        if (!job || job.running || !job.errors.length) throw requestError('重试记录不可用，请重新确认导出', 'STATE_CONFLICT')
        this.run(job)
        return { jobId: job.id, planId: job.planId }
      }
      const config = exportConfig(raw)
      let plan = this.plans.get(planId)
      const key = scopeKey(config)
      if (!plan || plan.key !== key || plan.selectionId !== expectedSelection) {
        const data = await this.service.data()
        const subjects = exportCatalog(this.service, data)
        const { chosen, subjectCount } = selectQuestions(this.service, data, config, new Set(subjects.map(({ id }) => id)))
        if (!chosen.length) throw requestError('导出范围内没有题目，请重新选择')
        if (chosen.length > EXPORT_LIMITS.questions) throw requestError(`单次最多导出 ${EXPORT_LIMITS.questions} 道题，请缩小范围`)
        const selectedId = selectionId(chosen)
        if (chosen.length !== expectedCount || subjectCount !== expectedSubjects || selectedId !== expectedSelection) {
          throw requestError('题目范围已变化，请刷新摘要后重新确认', 'STATE_CONFLICT')
        }
        plan = { id: randomUUID(), key, at: Date.now(),
          groups: makeGroups(this.service, data, subjects, chosen, config.sort),
          count: chosen.length, subjectCount, selectionId: selectedId }
        this.plans.set(plan.id, plan)
        if (this.plans.size > 8) this.plans.delete(this.plans.keys().next().value)
      } else if (plan.count !== expectedCount || plan.subjectCount !== expectedSubjects) {
        throw requestError('题目范围已变化，请重新确认导出', 'STATE_CONFLICT')
      }
      // Only sorted row data lives in the plan. Each format gets its own files and retry state.
      const files = config.grouping === 'merged' ? [{ title: '题目导出', groups: plan.groups }]
        : plan.groups.map((group) => ({ title: group.name, groups: [group] }))
      const job = { id: randomUUID(), planId: plan.id, config, files, customDirectory, date: todayISO(),
        outputs: new Map(), errors: [], at: Date.now(), progress: '准备导出' }
      this.jobs.set(job.id, job)
      if (this.jobs.size > 8) this.jobs.delete(this.jobs.keys().next().value)
      this.run(job)
      return { jobId: job.id, planId: plan.id }
    } catch (error) {
      this.active = false
      throw error
    }
  }

  status({ jobId }) {
    const job = this.jobs.get(jobId)
    if (!job) throw requestError('导出记录已过期，请重新导出', 'STATE_CONFLICT')
    return { running: job.running, message: job.progress, total: job.files.length,
      completed: job.outputs.size, outputs: [...job.outputs.values()], errors: job.errors }
  }

  run(job) {
    job.running = true
    job.errors = []
    job.progress = '准备导出'
    job.at = Date.now()
    this.service.runTask('export:' + job.id, { kind: 'questionExport', jobId: job.id },
      signal => this.writeJob(job, signal)).catch((error) => {
      job.errors.push({ file: '', message: error.message })
    }).finally(() => {
      job.running = false
      job.progress = job.errors.length ? '导出有未完成的文件' : '导出完成'
      job.at = Date.now()
      this.active = false
    })
  }

  async writeJob(job, signal) {
    let directory = this.directory
    if (job.customDirectory == null) await mkdir(directory, { recursive: true, mode: 0o700 })
    else {
      const selected = job.customDirectory
      if (typeof selected !== 'string' || selected.length > 4096 || selected.includes('\0') || !path.isAbsolute(selected)
        || (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(selected))) {
        throw new Error('保存位置无效，请重新选择本地文件夹')
      }
      try {
        directory = await realpath(selected)
        if (!(await stat(directory)).isDirectory()) throw new Error('Not a directory')
        await access(directory, constants.W_OK | constants.X_OK)
      } catch {
        throw new Error('无法写入所选文件夹，请检查文件夹是否存在及写入权限，或重新选择保存位置')
      }
    }
    const config = job.config
    signal.throwIfAborted()
    const assets = job.assets ??= createExportAssets(signal)
    let printer
    const close = () => printer?.close().catch(() => {})
    signal.addEventListener('abort', close, { once: true })
    try {
      if (config.format === 'pdf') {
        job.progress = '启动 PDF 排版引擎'
        printer = await openExportPrinter()
      }
      for (const [index, file] of job.files.entries()) {
        signal.throwIfAborted()
        if (job.outputs.has(index)) continue
        const name = `${safeName(file.title)}_${job.date}.${config.format}`
        try {
          const document = await createExportDocument(file, config, assets,
            (message) => { job.progress = `文件 ${index + 1}/${job.files.length} · ${message}` })
          job.progress = `文件 ${index + 1}/${job.files.length} · ${printer ? '生成 PDF' : '写入 Markdown'}`
          signal.throwIfAborted()
          const content = printer ? await printer.render(document, config) : document.markdown
          job.outputs.set(index, await commitExport(directory, name, content, printer ? new Map() : document.images, signal))
        } catch (error) {
          signal.throwIfAborted()
          job.errors.push({ file: name, message: error.message })
        }
      }
    } finally {
      signal.removeEventListener('abort', close)
      await close()
      if (signal.aborted || job.outputs.size === job.files.length) delete job.assets
    }
  }
}
