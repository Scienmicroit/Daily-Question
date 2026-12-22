import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { PNG } from 'pngjs'
import { DailyQuestionService } from '../lib/service.js'
import { Store } from '../lib/store.js'
import { exportConfig } from '../lib/question-export-config.js'
import { createExportAssets, createExportDocument } from '../lib/question-export-render.js'
import { readPdfImportPages } from '../lib/pdf.js'

const root = await mkdtemp(join(tmpdir(), 'dq-question-export-'))
const service = new DailyQuestionService({})
service.store = new Store(root)
const engine = service.questionExport
const image = PNG.sync.write(new PNG({ width: 2, height: 2 })).toString('base64')
const picture = `data:image/png;base64,${image}`
const content = (characters) => characters.match(/标记[甲乙丙丁]/g) || []
const count = (value, pattern) => [...value.matchAll(pattern)].length
const freeze = async (config, planId, customDirectory) => {
  const preview = await engine.preview({ config })
  return engine.start({
    config, planId, customDirectory, expectedCount: preview.count, expectedSubjects: preview.subjectCount, expectedSelection: preview.selectionId,
  })
}
async function finish(jobId) {
  for (let index = 0; index < 1600; index++) {
    const status = engine.status({ jobId })
    if (!status.running) return status
    await pause(50)
  }
  throw new Error('导出测试超时')
}
const readOutput = async (config, planId, customDirectory) => {
  const start = await freeze(config, planId, customDirectory)
  const state = await finish(start.jobId)
  assert.deepEqual(state.errors, [])
  return { ...state, ...start, text: await readFile(state.outputs[0], 'utf8') }
}

try {
  const defaults = exportConfig(undefined, ['math1'])
  assert.deepEqual(defaults.subjects, ['math1'])
  assert.deepEqual(defaults.fields, [])
  assert.equal(defaults.metadata, true)
  assert.equal(defaults.includeExplanation, true)
  assert.equal(defaults.format, 'pdf')
  const mixedExplanation = [
    '解析甲。', '', `![解析图](${picture})`, '', '$$ E(XY)=\\int_0^1 x^2\\,\\mathrm{d}x', '=\\frac13. $$',
    '继续计算卷积。', '$$ \\rho_{XY}=\\frac{1}{2} $$', '**回到正常正文。**',
    '', '```text', '$$ 保持原样', '```',
  ].join('\n')
  await service.store.update((draft) => {
    draft.settings.subjects = ['math1']
    draft.questions = {
      a: { id: 'a', subjectId: 'math1', type: 'solution', stem: `标记甲 \\(x^2\\)\n\n![题图][fig]\n\n[fig]: ${picture}\n\n| 列 | 值 |\n| --- | --- |\n| 一 | 二 |\n\n\`\`\`js\nconst a = 1\n\`\`\``, favoriteAt: '2026-07-01',
        assignedDate: '2026-06-01', lastAssignedDate: '2026-07-01',
        currentAnswer: { answer: '答案甲 $x^2$。', explanation: mixedExplanation } },
      b: { id: 'b', subjectId: 'math1', type: 'single', stem: '标记乙',
        options: [{ key: 'A', text: '选项甲' }, { key: 'B', text: '选项乙' }],
        seenDates: ['2026-07-04', '2026-05-01'], wrongBookRemoved: true,
        currentAnswer: { answer: '答案乙', explanation: '解析乙' } },
      c: { id: 'c', subjectId: 'math1', type: 'solution', stem: '标记丙', currentAnswer: { answer: '  ', explanation: '' } },
      d: { id: 'd', subjectId: 'math2', type: 'solution', stem: '标记丁', favoriteAt: '2026-07-01',
        wrongBookAdded: true, currentAnswer: { answer: '答案丁', explanation: '解析丁' } },
    }
    draft.attempts = [
      { questionId: 'a', result: 'wrong', autoJudged: true },
      { questionId: 'a', result: 'wrong' },
      { questionId: 'a', result: 'correct' },
      { questionId: 'a', result: 'pending' },
      { questionId: 'b', result: 'wrong' },
    ]
  })
  const base = { format: 'md', subjects: ['math1', 'math2'] }
  const writeJob = engine.writeJob
  engine.writeJob = async (_job, signal) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
  const paused = await freeze(base)
  await assert.rejects(service.restoreBackup({ confirmed: true }), /任务/)
  assert.equal((await service.cancelTask({ kind: 'questionExport', jobId: paused.jobId })).cancelled, 1)
  assert.match((await finish(paused.jobId)).errors[0].message, /取消/)
  engine.writeJob = writeJob
  const available = await engine.options()
  assert.equal(available.directory, join(root, 'exports'))
  assert.equal(available.subjects.find(({ id }) => id === 'math1').enabled, true)
  assert.equal(available.subjects.find(({ id }) => id === 'math2').enabled, false)
  assert(available.subjects.find(({ id }) => id === 'math1').types.some(({ id }) => id === 'solution'))
  assert.equal((await engine.preview({ config: { ...base, subjects: [] } })).count, 0)
  assert.equal((await engine.preview({ config: { ...base, subjects: ['math1'], types: { math1: [] } } })).count, 3)
  assert.equal((await engine.preview({ config: { ...base, types: { math1: ['single'] }, scope: 'favorite' } })).count, 1)
  assert.equal((await engine.preview({ config: { ...base, scope: 'wrong' } })).count, 2)
  const custom = { ...base, scope: 'custom', selected: ['a', 'b', 'd'], types: { math1: ['solution'] } }
  const preview = await engine.preview({ config: custom, filter: { subject: 'math2', type: 'solution', query: '标记丁' } })
  assert.deepEqual(preview.validSelected, ['a', 'd'])
  assert.deepEqual(preview.matchingIds, ['d'])
  assert.equal(preview.count, 2)
  assert.equal(preview.subjectCount, 2)
  const problemPreviews = (await engine.preview({ config: { ...base, scope: 'custom' } })).items
  const first = problemPreviews.find(({ id }) => id === 'a')
  assert.equal(first.stem, (await service.data()).questions.a.stem, '题干预览保留完整 Markdown，公式不会被截断')
  assert.equal(first.firstAssignedDate, '2026-06-01', '复用题仍显示首次出题日期')
  assert.equal(problemPreviews.find(({ id }) => id === 'b').firstAssignedDate, '2026-05-01')
  assert.equal(problemPreviews.find(({ id }) => id === 'c').firstAssignedDate, null)
  assert.equal((await engine.preview({ config: { ...custom, selected: [] } })).count, 0)
  await assert.rejects(freeze({ ...base, subjects: [] }), /没有题目/)
  await assert.rejects(freeze({ ...custom, selected: [] }), /没有题目/)
  await assert.rejects(engine.start({ config: base, expectedCount: 4, expectedSubjects: 2, expectedSelection: 'stale' }), /范围已变化/)

  const merged = await readOutput({ ...base, fields: ['date', 'wrongCount', 'wrongRate'], blank: true })
  assert.match(basename(merged.outputs[0]), /^题目导出_\d{4}-\d{2}-\d{2}\.md$/)
  assert.deepEqual(content(merged.text), ['标记甲', '标记乙', '标记丙', '标记丁'])
  assert.equal(count(merged.text, /#### 第 1 题/g), 2)
  assert.match(merged.text, /首次出题日期 2026-06-01 · 出错次数 2 次 · 出错率 66.7%/)
  assert.match(merged.text, /首次出题日期 2026-05-01/)
  assert.match(merged.text, /首次出题日期 未记录 · 出错次数 0 次 · 出错率 无已判定作答/)
  assert(merged.text.includes('暂无参考答案') && merged.text.includes('暂无解析'))
  assert(merged.text.includes('\\(x^2\\)') && merged.text.includes('| 一 | 二 |') && merged.text.includes('const a = 1'))
  const dir = join(dirname(merged.outputs[0]), basename(merged.outputs[0], '.md') + '_资源')
  assert.deepEqual(await readdir(dir), ['image-1.png'])
  assert.equal((await readFile(join(dir, 'image-1.png'))).toString('base64'), image)
  assert.equal(count(merged.text, /\/image-1\.png\)/g), 2)
  assert(!merged.text.includes('data:image/png'), 'Markdown 图片只通过同名资源目录引用')
  const picked = join(root, '自选导出 目录')
  const unavailable = await freeze(base, merged.planId, picked)
  assert.match((await finish(unavailable.jobId)).errors[0].message, /无法写入所选文件夹/)
  await mkdir(picked)
  await engine.start({ retryJobId: unavailable.jobId })
  const retriedDirectory = await finish(unavailable.jobId)
  assert.deepEqual(retriedDirectory.errors, [])
  assert.equal(dirname(retriedDirectory.outputs[0]), await realpath(picked))
  const customOutput = await readOutput(base, merged.planId, picked)
  assert.match(basename(customOutput.outputs[0]), /_2\.md$/)
  assert.deepEqual(await readdir(join(picked, basename(customOutput.outputs[0], '.md') + '_资源')), ['image-1.png'])
  for (const directory of ['relative', merged.outputs[0]]) {
    const invalid = await freeze(base, merged.planId, directory)
    const invalidStatus = await finish(invalid.jobId)
    assert.equal(invalidStatus.outputs.length, 0)
    assert.match(invalidStatus.errors[0].message, /重新选择/)
  }
  assert.equal(count(merged.text, /^---$/gm), 18, '默认只对三道解答题各留六条分隔线')
  assert(merged.text.indexOf('**A.**') < merged.text.indexOf('**B.**'))
  assert(merged.text.indexOf('标记甲') < merged.text.indexOf('答案甲') &&
    merged.text.indexOf('答案甲') < merged.text.indexOf('解析甲') && merged.text.indexOf('解析甲') < merged.text.indexOf('标记乙'))
  const onlyChoiceBlank = await readOutput({ ...base, content: 'questions', blank: true, blankTypes: ['single'], blankSize: 30 })
  assert.equal(count(onlyChoiceBlank.text, /^---$/gm), 3)
  const noBlank = await readOutput({ ...base, content: 'questions', blank: false, blankTypes: ['single'] })
  assert.equal(count(noBlank.text, /^---$/gm), 0)

  const sorted = [
    ['wrong-rate', ['标记乙', '标记甲', '标记丙', '标记丁']],
    ['date-asc', ['标记乙', '标记甲', '标记丙', '标记丁']],
    ['date-desc', ['标记甲', '标记乙', '标记丙', '标记丁']],
  ]
  for (const [sort, order] of sorted) {
    const output = await readOutput({ ...base, sort, content: 'questions', metadata: false, fields: ['date'] })
    assert.deepEqual(content(output.text), order)
    assert(!output.text.includes('首次出题日期') && !output.text.includes('答案甲') && !output.text.includes('解析甲'))
    assert.match(basename(output.outputs[0]), /_\d+\.md$/)
  }
  for (const [combination, parse] of [['answers', false], ['analysis', true]]) {
    const output = await readOutput({ ...base, content: combination, numbering: false, fields: ['wrongCount'] })
    assert.match(output.text, /题目 a/)
    assert(!output.text.includes('标记甲'))
    assert(output.text.includes('答案甲'))
    assert.equal(output.text.includes('解析甲'), parse)
    assert(!output.text.includes('出错率') && !output.text.includes('首次出题日期'))
  }
  const divided = await readOutput({ ...base, content: 'full', layout: 'separate', includeExplanation: false })
  assert(divided.text.lastIndexOf('标记丁') < divided.text.indexOf('答案甲'))
  assert(!divided.text.includes('解析甲'))
  const random = await readOutput({ ...base, sort: 'random', blankSize: 30 })
  const replay = await readOutput({ ...base, sort: 'random', content: 'questions' }, random.planId)
  assert.equal(random.planId, replay.planId)
  assert.deepEqual(content(random.text), content(replay.text))
  const newRandom = await readOutput({ ...base, sort: 'random' })
  assert.notEqual(random.planId, newRandom.planId)

  const individual = await readOutput({ ...base, grouping: 'subject' })
  assert.equal(individual.outputs.length, 2)
  assert(individual.outputs.some((file) => basename(file).startsWith('数学二_')))
  assert.deepEqual((await service.data()).settings.subjects, ['math1'])
  assert.equal((await service.data()).questions.a.currentAnswer.firstShownAt, undefined)

  const printSample = { title: '题目导出', groups: [{ name: '数学一', rows: [{
    id: 'x', type: 'solution', typeLabel: '解答题', stem: '设 \\[\\frac{1}{2}\\]。\n\n| A | B |\n| --- | --- |\n| C | D |',
    answer: '`代码`，因此 x^2。', explanation: mixedExplanation,
    options: [{ key: 'A', text: '$$ \\frac{1}{2} $$' }], wrongCount: 0, wrongRate: 0,
  }] }] }
  const printable = await createExportDocument(printSample,
    exportConfig({ blank: true, blankSize: 90, fields: ['wrongRate'], layout: 'separate' }), createExportAssets())
  assert.match(printable.html, /math-display/)
  assert.match(printable.html, /math-inline/)
  assert.match(printable.html, /<table>/)
  assert.match(printable.html, /height:90mm/)
  assert.match(printable.html, /<p class="metadata">出错率 0%/)
  assert.doesNotMatch(printable.html, /题目导出/)
  assert.equal(count(printable.html, /class="metadata"/g), 1)
  assert.match(printable.html, /<div class="option"><strong>A\.<\/strong>\s*<div[^>]*><pre><code class="language-math math-display">/)
  assert.match(printable.html, /\\frac13\.<\/code><\/pre>\s*<p>继续计算卷积。<\/p>/)
  assert.match(printable.html, /<p><strong>回到正常正文。<\/strong><\/p>\s*<pre><code class="language-text">\$\$ 保持原样/)
  const answersPdf = await createExportDocument(printSample, exportConfig({ content: 'analysis', fields: ['wrongRate'] }), createExportAssets())
  assert.doesNotMatch(answersPdf.html, /class="metadata"/)
  await assert.rejects(createExportAssets().get('https://127.0.0.1/a.png'), /不属于公网/)
  await assert.rejects(createExportAssets().get('data:image/png;base64,AAAA'), /图片格式无效/)
  await assert.rejects(createExportAssets().get('data:image/png;base64,' + 'A'.repeat(12_000_000)), /超过 8 MiB/)
  const manyImages = createExportAssets()
  for (let i = 0; i < 100; i++) {
    const pixel = new PNG({ width: 1, height: 1 })
    pixel.data[0] = i
    await manyImages.get('data:image/png;base64,' + PNG.sync.write(pixel).toString('base64'))
  }
  await assert.rejects(manyImages.get(picture), /最多导出 100 张/)

  if (process.argv.includes('--pdf')) {
    const start = await freeze({ ...base, sort: 'random', format: 'pdf', fields: ['date'], blank: true }, random.planId, picked)
    const result = await finish(start.jobId)
    assert.deepEqual(result.errors, [])
    assert.equal(dirname(result.outputs[0]), await realpath(picked))
    const bytes = await readFile(result.outputs[0])
    assert.equal(bytes.toString('ascii', 0, 5), '%PDF-')
    const pages = await readPdfImportPages(bytes)
    const text = pages.map((page) => page.text).join('').replace(/\s+/g, '')
    const exportedDate = /\d{4}-\d{2}-\d{2}/.exec(basename(result.outputs[0]))[0]
    assert(text.includes('数学一') && text.includes('数学二') && text.includes('首次出题日期'), text.slice(0, 400))
    assert.deepEqual(content(text), content(random.text))
    assert(pages.length >= 2, '按科目分页')
    assert(!text.includes(exportedDate) && !text.includes('题目导出'), '正文与页眉页脚不包含导出日期或通用标题')
    assert(pages.every(({ text }, index) => text.trimStart().split(/\r?\n/, 1)[0].trim() === String(index + 1)), '页脚只显示当前页码')
    assert(text.includes('继续计算卷积。') && text.includes('回到正常正文。'))
    assert.match(bytes.toString('latin1'), /\/Subtype\s*\/Image/)
    const mediaBox = bytes.toString('latin1').match(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/)
    assert(mediaBox && Math.abs(Number(mediaBox[1]) - 595) < 2 && Math.abs(Number(mediaBox[2]) - 842) < 2, 'A4 纵向尺寸')
    const simple = await freeze({ ...base, format: 'pdf', content: 'answers', subjectPage: false,
      footerPage: false, fields: ['date'], fontSize: 14, margins: [24, 24, 24, 24] })
    const simpleResult = await finish(simple.jobId)
    assert.deepEqual(simpleResult.errors, [])
    const simplePages = await readPdfImportPages(await readFile(simpleResult.outputs[0]))
    assert.equal(simplePages.length, 1, '关闭科目换页时两个科目可共享一页')
    assert(!simplePages[0].text.includes('首次出题日期'), '纯答案 PDF 不显示元信息')
    const splitPdf = await freeze({ ...base, format: 'pdf', layout: 'separate', subjectPage: false, typePage: true, sectionPage: true })
    const splitResult = await finish(splitPdf.jobId)
    assert.deepEqual(splitResult.errors, [])
    const splitPages = await readPdfImportPages(await readFile(splitResult.outputs[0]))
    const answerPage = splitPages.findIndex((page) => page.text.replace(/\s+/g, '').includes('答案与解析部分'))
    assert(answerPage >= 1 && !splitPages[answerPage - 1].text.includes('答案甲'), '题型换页，答案区另起页')
    console.log('Playwright 实际生成 PDF', result.outputs[0])
  }

  await service.store.update((draft) => { draft.questions.d.stem = '![坏图](data:image/png;base64,AAAA)' })
  const failure = await freeze({ ...base, grouping: 'subject' })
  const failed = await finish(failure.jobId)
  assert.equal(failed.outputs.length, 1)
  assert.match(failed.errors[0].message, /数学二第 1 题 题干图片无法导出/)
  await engine.start({ retryJobId: failure.jobId })
  const retried = await finish(failure.jobId)
  assert.deepEqual(retried.outputs, failed.outputs)
  assert.equal(retried.errors.length, 1, '重试保留已成功文件')
  await service.store.update((draft) => {
    for (let i = 0; i < 500; i++) draft.questions['extra' + i] = { id: 'extra' + i, subjectId: 'math1', type: 'solution' }
  })
  const paging = { ...base, scope: 'custom' }
  const firstPage = await engine.preview({ config: paging })
  const secondPage = await engine.preview({ config: paging, filter: { page: 2 } })
  assert.equal(firstPage.items.length, 12)
  assert.equal(secondPage.items.length, 12)
  assert.equal(firstPage.totalPages, 42)
  assert.equal(secondPage.page, 2)
  assert.equal(firstPage.matchingIds.length, 504, '全选和反选仍覆盖全部分页')
  assert(firstPage.items.every(({ id }) => !secondPage.items.some((row) => row.id === id)))
  await assert.rejects(freeze(base), /最多导出 500 道题/)
  console.log('ok   题目导出范围、字段、版式、排序、资源、重名、重试和上限')
} finally {
  service.dispose()
  await rm(root, { recursive: true, force: true })
}
