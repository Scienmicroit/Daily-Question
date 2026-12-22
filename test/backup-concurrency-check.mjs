import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { Store } from '../lib/store.js'
import { DailyQuestionService } from '../lib/service.js'
import { recognizeFixtureBank } from './bank-parser-fixture.mjs'

const temp = resolve(tmpdir())
const root = await mkdtemp(join(temp, 'dq-backup-'))
const service = new DailyQuestionService({}, { recognizeBank: recognizeFixtureBank })
const store = service.store = new Store(root)
let childCheck
try {
  const crash = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { Store } from '../lib/store.js'
    await new Store(process.argv[1]).transaction(() => process.exit(17))
  `, root], { cwd: new URL('.', import.meta.url), windowsHide: true })
  assert.equal(crash.status, 17, crash.stderr.toString())
  let writers = 0
  await Promise.all(Array.from({ length: 4 }, () => new Store(root).transaction(async () => {
    assert.equal(++writers, 1, '同时接管遗留锁仍须互斥')
    await new Promise(resolve => setTimeout(resolve, 15))
    writers--
  })))
  await service.saveSettings({ subjects: ['math1'] })
  const viewer = new DailyQuestionService({})
  viewer.store = new Store(root)
  const readRaw = viewer.store.readRaw.bind(viewer.store)
  let fullReads = 0
  viewer.store.readRaw = async (...args) => {
    fullReads++
    return readRaw(...args)
  }
  await Promise.all(Array.from({ length: 8 }, () => viewer.store.read()))
  assert.equal(fullReads, 1, '同一版本的并行读取只读取一次完整文件')
  await viewer.store.update((draft) => { draft.settings.savedLocally = true })
  const afterWrite = fullReads
  assert.equal((await viewer.store.read()).settings.savedLocally, true)
  assert.equal(fullReads, afterWrite, '同一实例保存后的首次读取直接复用快照')
  const childCode = `
    import { Store } from ${JSON.stringify(new URL('../lib/store.js', import.meta.url).href)}
    const store = new Store(process.argv[1])
    await store.read()
    console.log('ready')
    await store.update((draft) => { draft.settings.childSaved = true })
  `
  await store.update(async (draft) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', childCode, root], { windowsHide: true })
    child.stdout.resume()
    child.stderr.resume()
    const closed = new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('close', resolve)
    })
    await Promise.race([
      new Promise((resolve) => child.stdout.once('data', resolve)),
      closed.then((code) => { throw new Error(`子进程提前退出：${code}`) }),
    ])
    childCheck = closed
    draft.questions.q = { id: 'q', subjectId: 'math1', type: 'solution', stem: '保留的题干' }
    draft.attempts.push({ id: 'a', questionId: 'q', result: 'wrong' })
  })
  assert.equal(await childCheck, 0)
  assert.equal((await viewer.data()).settings.childSaved, true, '其他窗口保存后读到最新设置')
  assert.equal(fullReads, afterWrite + 1, '其他实例保存后重新读取一份完整快照')
  assert.equal((await viewer.data()).attempts[0].id, 'a', '先前的作答与随后保存的设置同时存在')
  const racingReader = new Store(root)
  const readBeforeSave = racingReader.readRaw.bind(racingReader)
  let release, captured
  const pause = new Promise((resolve) => { release = resolve })
  const readStarted = new Promise((resolve) => { captured = resolve })
  racingReader.readRaw = async (...args) => {
    const text = await readBeforeSave(...args)
    captured()
    await pause
    return text
  }
  const pendingRead = racingReader.read()
  await readStarted
  await store.update((draft) => { draft.settings.savedDuringRead = true })
  release()
  assert.equal((await pendingRead).settings.savedDuringRead, true, '读取期间发生原子替换会重新读取')
  const exported = (await service.exportBackup()).data
  assert.equal(exported.settings.childSaved, true)
  assert.equal(exported.attempts[0].id, 'a', '后保存的实例必须保留先保存的作答')

  const imported = await service.importBank({ kind: 'md', subjectId: 'math1',
    text: '## 第 1 题\n本题要求说明函数在给定区间内何时连续。\n\n答案：当左右极限等于函数值。' })
  await service.commitBank({ importId: imported.importId, subjectId: 'math1' })
  await service.saveSettings({ subjectSource: { math1: 'bank' } })
  const other = new DailyQuestionService({})
  other.store = new Store(root)
  try {
    const daily = await Promise.all([service.ensureDaily('math1', { manual: true }), other.ensureDaily('math1', { manual: true })])
    assert.equal(daily[0].question.id, daily[1].question.id)
    assert.equal(daily.filter((result) => result.created).length, 1)
    assert.equal((await service.data()).questions[daily[0].question.id].assignedCount, 1)
  } finally { other.dispose() }

  await service.saveSettings({ deleteSubjectIds: ['math1'] })
  const [beforeDelete] = await store.recoveryPoints()
  assert.equal(beforeDelete.label, '删除数学一前')
  await service.saveSettings({ deleteSubjectIds: ['math1'] })
  assert.deepEqual(await viewer.store.recoveryPoints(), [beforeDelete], '重复删除不会覆盖原恢复点或标题')
  assert.equal((await service.data()).questions.q, undefined)
  assert.equal((await viewer.data()).questions.q, undefined, '另一个窗口刷新时读到删除')
  assert.deepEqual((await store.recoveryPoints()).map((point) => point.kind), ['before-delete'])
  await assert.rejects(service.restoreBackup({ data: exported }), /确认/)
  await assert.rejects(service.restoreBackup({ data: { ...exported, questions: { q: null } }, confirmed: true }), /格式无效/)
  await assert.rejects(service.restoreBackup({ data: { ...exported, version: 99 }, confirmed: true }), /高于/)
  const unchanged = await store.readRaw()
  const checkpoints = await store.recoveryPoints()
  for (const damaged of [
    { settings: { ...exported.settings, subjects: ['math1', 123] } },
    { settings: { ...exported.settings, dailySchedule: { math1: null } } },
    { settings: { ...exported.settings, dailySkippedDates: ['2027-02-29'] } },
    { daily: { '2027-12-07|math1': 'garbage' } },
    { daily: { '2027-12-32|math1': { questionId: 'q' } } },
    { daily: { '2027-12-07|math1': { questionId: 'q', subjectId: 'math2' } } },
    { examDates: { 2028: { status: 'official', date: '2027-12-32' } } },
    { examDates: { 2028: { status: 'official', date: '2027-12-19', endDate: '2027-12-18' } } },
    { attempts: [{ questionId: 'q', result: 'correct', practiceDate: '2027-02-29' }] },
    { attempts: [{ questionId: 'q', result: 'correct', at: '2027-02-29T08:00:00.000Z' }] },
    { failures: { math1: null } }, { studyMemory: { math1: [] } },
  ]) {
    await assert.rejects(service.restoreBackup({ data: { ...exported, ...damaged }, confirmed: true }), /格式无效/)
    assert.equal(await store.readRaw(), unchanged)
    assert.deepEqual(await store.recoveryPoints(), checkpoints)
  }
  const urlStore = new Store(join(root, 'links'))
  await urlStore.restore(JSON.stringify({ ...exported,
    daily: { '2028-02-29|math1': { questionId: 'q' } },
    examDates: { 2028: { status: 'official', date: '2027-12-19', sourceUrl: 'data:text/plain,source' } },
    questions: { ...exported.questions, q: { ...exported.questions.q, examAlignment: { sources: [
      { url: 'https://example.com/outline', publisherUrl: 'about:blank' },
    ] } } },
  }))
  const restoredLinks = await urlStore.read()
  assert.equal(restoredLinks.examDates[2028].sourceUrl, '')
  assert.deepEqual(restoredLinks.questions.q.examAlignment.sources, [{ url: 'https://example.com/outline', publisherUrl: '' }])
  assert.equal((await service.data()).questions.q, undefined)

  await service.restoreBackup({ kind: 'before-delete', version: beforeDelete.version, confirmed: true })
  assert.equal((await service.data()).attempts[0].id, 'a')
  assert.equal((await viewer.getQuestion({ qid: 'q' })).question.id, 'q', '另一个窗口读到恢复的题目')
  assert.equal((await viewer.bootstrap()).counts.math1.all, (await service.bootstrap()).counts.math1.all)
  const restorePoint = (await store.recoveryPoints()).find((point) => point.kind === 'before-restore')
  assert.equal(restorePoint.label, '恢复「删除数学一前」快照前')
  const previous = await readFile(store.backupFile('before-restore'), 'utf8')
  const write = store.persist
  store.persist = async function (text, file) {
    if (!file) throw new Error('模拟正式文件写入失败')
    return write.call(this, text, file)
  }
  try {
    await assert.rejects(service.restoreBackup({ kind: 'before-restore', confirmed: true }), /写入失败/)
    assert.equal(await readFile(store.backupFile('before-restore'), 'utf8'), previous)
    assert.deepEqual(await store.recoveryPoint('before-restore'), restorePoint)
    assert.equal((await service.data()).attempts[0].id, 'a')
  } finally { store.persist = write }
  await writeFile(store.file, '{damaged', 'utf8')
  await assert.rejects(service.bootstrap(), { code: 'DATA_INVALID' })
  await service.restoreBackup({ data: exported, fileName: 'C:\\Downloads\\数学一学习备份.json', confirmed: true })
  assert.equal((await viewer.store.recoveryPoint('before-restore')).label, '从备份文件「数学一学习备份.json」恢复数据前')
  assert.equal(await readFile(store.backupFile('before-restore'), 'utf8'), '{damaged')
  assert.equal((await service.bootstrap()).counts.math1.all, 1)
  assert.equal((await viewer.bootstrap()).counts.math1.all, 1, '从文件恢复后另一个窗口刷新计数')

  let resume, started
  const waiting = new Promise(resolve => { started = resolve })
  const response = new Promise(resolve => { resume = resolve })
  const web = {
    search: async () => ({ sources: [{ url: 'https://www.moe.gov.cn/notice' }] }),
    async fetch({ url }) {
      started()
      await response
      return { url, body: { kind: 'html', content: '<title>2028年全国硕士研究生招生工作管理规定</title><p>初试时间为2027年12月25日至26日。</p>' } }
    },
  }
  service.ctx.get = name => name === 'web' ? web : undefined
  const verifying = service.refreshExamDate({ year: 2028 })
  await waiting
  await assert.rejects(service.restoreBackup({ data: exported, confirmed: true }), /任务/)
  await viewer.restoreBackup({ data: exported, confirmed: true })
  resume()
  await assert.rejects(verifying, /已恢复/)
  assert.deepEqual((await service.data()).examDates, exported.examDates, '旧核验结果不能写入其他实例恢复的数据')

  const stalePoint = (await store.recoveryPoints()).find((point) => point.kind === 'before-restore')
  await viewer.restoreBackup({ data: exported, confirmed: true })
  await assert.rejects(service.restoreBackup({ ...stalePoint, confirmed: true }), /恢复点已更新/)
  await assert.rejects(service.deleteRecoveryPoint({ ...stalePoint, confirmed: true }), /恢复点已更新/)
  const points = await store.recoveryPoints()
  const point = points.find((point) => point.kind === 'before-delete')
  const remaining = points.filter((item) => item.kind !== point.kind)
  const learningData = await readFile(store.file, 'utf8')
  await assert.rejects(service.deleteRecoveryPoint(point), /确认/)
  await assert.rejects(service.deleteRecoveryPoint({ kind: 'data', version: point.version, confirmed: true }), /未知的恢复点/)
  assert.deepEqual((await service.deleteRecoveryPoint({ ...point, confirmed: true })).points, remaining)
  assert.deepEqual(await viewer.store.recoveryPoints(), remaining)
  assert.deepEqual((await service.deleteRecoveryPoint({ ...point, confirmed: true })).points, remaining)
  assert.equal(await readFile(store.file, 'utf8'), learningData)

  await service.saveSettings({ customSubjects: [{ id: 'cs', name: '数据结构', types: ['solution'] }] })
  await service.saveSettings({ customSubjects: [], deleteSubjectIds: ['math1', 'cs'] })
  assert.equal((await store.recoveryPoint('before-delete')).label, '删除数学一、数据结构前')
  await writeFile(urlStore.backupFile('before-delete'), JSON.stringify(exported))
  const legacyPoint = await urlStore.recoveryPoint('before-delete')
  assert.equal(legacyPoint.label, undefined)
  await urlStore.restore(undefined, legacyPoint.kind, { version: legacyPoint.version })
  assert.equal((await urlStore.read()).attempts[0].id, 'a', '旧恢复点缺少标题元数据时仍可恢复')
  const rollbackPoint = await urlStore.recoveryPoint('before-restore')
  await urlStore.restore(undefined, rollbackPoint.kind, { version: rollbackPoint.version })
  assert.equal((await urlStore.recoveryPoint('before-restore')).label, '从上次恢复前的快照还原数据前')
} finally {
  service.dispose()
  assert.equal(dirname(resolve(root)), temp)
  assert(basename(root).startsWith('dq-backup-'))
  await rm(root, { recursive: true, force: true })
}
