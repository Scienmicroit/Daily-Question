import assert from 'node:assert/strict'
import { createClient } from '../ui/app.js'
import { BANK_PDF_BYTES, BANK_TEXT_LIMIT } from '../lib/import-limits.js'
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}
const tick=()=>new Promise(r=>setImmediate(r))
function renderedText(node) {
  return typeof node === 'string' ? node : (node?.children || []).map(renderedText).join('')
}
function fixture(responder,detail=false,initialBoot,window={}) {
  let index,refIndex,effects
  const boot=initialBoot||{settings:{subjects:['math1']},subjects:[],counts:{math1:{all:2}}}
  const bootRequests=[]
  const state=new Map([[0,boot],[1,false],[3,'math1'],[4,detail?'all':'today'],[5,detail?'detail':'empty'],
    [6,detail?{id:'A',type:'single',favorite:false,answerState:'revealed',attemptCount:1,lastAttempt:{id:'attempt-A'}}:null],[8,{items:[]}]])
  const refs=[]
  const h=(type,props,...children)=>({type,props:props||{},children:children.flat(10)})
  const React = {
    createElement: h,
    useState(value){const i=index++;if(!state.has(i))state.set(i,typeof value==='function'?value():value);return [state.get(i),v=>state.set(i,typeof v==='function'?v(state.get(i)):v)]},
    useRef(value){return refs[refIndex++]??={current:value}},useEffect(fn){effects.push(fn)},useCallback:f=>f,useMemo:f=>f(),useId:()=> 'test-tabs',
  }
  const components = createClient(React, { window, fetch: async (_url, options) => {
    const {op,args}=JSON.parse(options.body)
    if (op==='bootstrap') bootRequests.push(args)
    const result=op==='bootstrap'?boot:await responder(op,args,options.headers)
    if (result instanceof Response) return result
    return {ok:true,json:async()=>({ok:true,result})}
  } })
  function find(node,name){if(typeof name==='function'?name(node):node?.type===name||node?.type?.name===name)return node;for(const child of node?.children||[]){const found=find(child,name);if(found)return found}}
  function render(){index=refIndex=0;effects=[];return components.Page()}
  return {state,bootRequests,node(name){const node=find(render(),name);assert(node,`缺少${name}`);return node},
    props(name){return this.node(name).props},
    effect(name){render();const run=effects.find(fn=>fn.name===name);assert(run,`缺少${name}`);return run()}}
}

{
  const requests = []
  const boot = { practiceOnly: true, settings: { subjects: ['math1'], activeSubject: 'math1' },
    subjects: [{ id: 'math1' }], counts: { math1: { all: 1 } },
    todayQuestion: { question: { id: 'existing', type: 'single', answerState: 'locked' } } }
  const ui = fixture((op, args) => {
    requests.push({ op, args })
    return args.section === 'subjects' ? { bankItemCounts: { math1: 7 }, customSubjects: [] } : { banks: [] }
  }, false, boot)
  ui.effect('initialize')
  await tick()
  assert.deepEqual(ui.bootRequests, [{ practiceOnly: true, includeToday: true }])
  assert.equal(ui.props('QuestionPane').q.id, 'existing')
  assert.equal(requests.length, 0, '已出题首屏仅用一次请求')
  ui.props('SubjectNav').onSettings()
  const cleanup = ui.effect('loadManagementSection')
  await tick()
  assert.equal(ui.props('SubjectsModal').boot.subjects[0].bankItemCount, 7)
  assert.deepEqual(requests, [{ op: 'managementData', args: { section: 'subjects' } }])
  ui.props('SettingsModal').onPick('banks')
  cleanup()
  ui.effect('loadManagementSection')
  await tick()
  assert.deepEqual(ui.props('BanksModal').boot.banks, [])
  assert.deepEqual(requests.at(-1), { op: 'managementData', args: { section: 'banks' } })
}

{
  const requests = []
  const message = '任务已取消，可以重试'
  const boot = { practiceOnly: true, today: '2026-11-18', settings: { subjects: ['math1'], activeSubject: 'math1' },
    subjects: [{ id: 'math1' }], dailyPlans: { math1: { pendingStart: false } }, failures: { math1: { message } } }
  const reopened = fixture((op, args) => {
    requests.push({ op, args })
    if (op === 'listQuestions') return { items: [] }
    if (op === 'ensureDaily') return args.manual ? { question: { id: 'retried', type: 'single' } }
      : { status: 'failed', message }
  }, false, boot)
  reopened.effect('initialize')
  await tick()
  assert.equal(reopened.props('EmptyState').body, message)
  assert.equal(requests.length, 0, '插件重开直接显示当天失败记录')
  reopened.props('TabBar').onPick('all')
  await tick()
  reopened.props('TabBar').onPick('today')
  assert.equal(reopened.props('EmptyState').body, message, '切回时继续显示失败状态')
  await tick()
  assert.deepEqual(requests.at(-1), { op: 'ensureDaily', args: { subjectId: 'math1' } })
  await reopened.props('EmptyState').actions[0].props.onClick()
  assert.deepEqual(requests.at(-1), { op: 'ensureDaily', args: { subjectId: 'math1', manual: true } })
  assert.equal(reopened.props('QuestionPane').q.id, 'retried', '点击重试才发起主动出题')
}

{
  const generations = []
  const timers = new Map()
  let readProgress = () => ({ progress: { percent: 45, label: '正在独立解题', elapsedSeconds: 2, modelState: 'waiting' } })
  const boot = { settings: { subjects: ['math1'], activeSubject: 'math1' }, subjects: [{ id: 'math1' }] }
  const ui = fixture((op, args, headers) => {
    if (op === 'dailyProgress') {
      assert.deepEqual(args, { subjectId: 'math1' })
      return readProgress()
    }
    if (op !== 'ensureDaily') return { items: [] }
    assert.equal(headers.accept, undefined)
    const generation = deferred()
    generations.push(generation)
    return generation.promise
  }, false, boot, {
    setTimeout(fn, delay) { const id = Symbol(); timers.set(id, { fn, delay }); return id },
    clearTimeout(id) { timers.delete(id) },
  })
  const runNextTimer = () => {
    const [[id, { fn }]] = timers
    timers.delete(id)
    return fn()
  }
  ui.effect('initialize')
  await tick()
  assert.equal(ui.props('progress').value, 0)
  const stopFirstPoll = ui.effect('pollDailyProgress')
  await tick()
  assert.equal(ui.props('progress').value, 45)
  assert(ui.node((node) => renderedText(node) === '45%'))
  assert(ui.node((node) => node?.props?.role === 'status' && node.children.includes('正在独立解题')))
  assert(ui.node((node) => renderedText(node) === '本阶段已用 2 秒'))
  assert(ui.node((node) => node?.props?.role === 'status' && node.children.includes('等待模型返回')))
  const retryWarning = () => ui.node((node) => node?.children?.includes('暂时无法读取出题进度，正在重试。'))
  readProgress = () => { throw new Error('断线') }
  await runNextTimer()
  await runNextTimer()
  assert.throws(retryWarning, /缺少/)
  await runNextTimer()
  assert.equal(retryWarning().props.role, 'status')
  assert.equal(ui.props('progress').value, 45, '断线时保留已收到的进度')
  readProgress = () => ({ progress: { percent: 45, label: '正在独立解题', elapsedSeconds: 63, modelState: 'waiting' } })
  await runNextTimer()
  assert.throws(retryWarning, /缺少/)
  assert.equal(ui.props('progress').value, 45)
  assert(ui.node((node) => renderedText(node) === '本阶段已用 1 分 3 秒'))
  readProgress = () => ({ progress: { percent: 45.7, label: '正在独立解题', elapsedSeconds: 64, modelState: 'receiving' } })
  await runNextTimer()
  assert.equal(ui.props('progress').value, 45.7)
  assert(ui.node((node) => renderedText(node) === '45.7%'))
  assert(ui.node((node) => node?.props?.role === 'status' && node.children.includes('正在接收模型输出')))

  const staleStatus = deferred()
  readProgress = () => staleStatus.promise
  const stalePoll = runNextTimer()
  ui.props('TabBar').onPick('all')
  stopFirstPoll()
  await tick()
  ui.props('TabBar').onPick('today')
  await tick()
  staleStatus.resolve({ progress: { percent: 95, label: '正在保存题目' } })
  generations[0].resolve({ question: { id: 'stale' } })
  await stalePoll
  await tick()
  assert.equal(ui.props('progress').value, 0, '回到今日题目时忽略上一请求的进度')
  readProgress = () => ({ progress: { percent: 62, label: '正在比对答案与解析' } })
  const stopSecondPoll = ui.effect('pollDailyProgress')
  await tick()
  assert.equal(ui.props('progress').value, 62)
  readProgress = () => ({ progress: { percent: 100, label: '题目已就绪' } })
  await runNextTimer()
  assert.equal(ui.props('progress').value, 62, '完成页从出题结果返回时开始显示')
  generations[1].resolve({ question: { id: 'finished' }, created: true })
  await tick()
  stopSecondPoll()
  assert.equal(ui.props('progress').value, 100)
  assert(ui.node((node) => renderedText(node) === '100%'))
  assert(ui.node((node) => node?.props?.role === 'status' && node.children.includes('出题完成')))
  assert.throws(() => ui.props('QuestionPane'), /缺少QuestionPane/)
  const stopCompletion = ui.effect('openCompletedDaily')
  assert.deepEqual([...timers.values()].map(({ delay }) => delay), [1000])
  await runNextTimer()
  stopCompletion()
  assert.equal(ui.props('QuestionPane').q.id, 'finished')
  assert.equal(timers.size, 0)

  ui.props('TabBar').onPick('all')
  await tick()
  ui.props('TabBar').onPick('today')
  await tick()
  generations[2].resolve({ question: { id: 'leave-during-completion' }, created: false, completed: true })
  await tick()
  const stopAbandonedCompletion = ui.effect('openCompletedDaily')
  ui.props('TabBar').onPick('all')
  await runNextTimer()
  stopAbandonedCompletion()
  await tick()
  assert(ui.props('ListPane'), '完成提示期间离开后，定时器不会把页面切回题目')
}

{
  const requests = []
  const reads = []
  const original = globalThis.FileReader
  globalThis.FileReader = class {
    readAsText(file) { reads.push('text'); this.result = file.content; this.onload() }
    readAsDataURL(file) { reads.push('pdf'); this.result = file.content; this.onload() }
  }
  try {
    const importer = fixture((op, args) => { requests.push({ op, args }); return {} })
    const pick = (file) => importer.props('input').onChange({ target: { files: [file] } })
    for (const [name, size] of [['photo.png', 1], ['empty.txt', 0], ['large.pdf', BANK_PDF_BYTES + 1], ['large.md', BANK_TEXT_LIMIT + 1]]) {
      await pick({ name, size })
    }
    assert.deepEqual(reads, [], '空文件、不支持的类型和超限文件不会读取')
    assert.deepEqual(requests, [], '无效文件不会上传到插件后端')
    await pick({ name: 'exam.MARKDOWN', size: BANK_TEXT_LIMIT, content: '题目' })
    await pick({ name: 'paper.PDF', size: BANK_PDF_BYTES, content: 'data:application/pdf;base64,JVBERg==' })
    const local = importer.node((node) => node?.type === 'input' && node.props.accept === '.md,.markdown').props.onChange
    await local({ target: { files: [{ name: 'scan.pdf', size: 10 }] } })
    await local({ target: { files: [{ name: 'local.md', size: 13, content: '本地题目' }] } })
    assert.deepEqual(reads, ['text', 'pdf', 'text'])
    assert.deepEqual(requests.map(({ op, args }) => [op, args.mode, args.kind, args.text ?? args.base64]),
      [['importBank', 'model', 'md', '题目'], ['importBank', 'model', 'pdf', 'JVBERg=='], ['importBank', 'local', 'md', '本地题目']])
  } finally {
    if (original === undefined) delete globalThis.FileReader
    else globalThis.FileReader = original
  }
}

{
  const requests = []
  const search = fixture((op, args) => {
    requests.push({ op, args })
    if (op === 'getQuestion') return { isToday: true, question: { id: args.qid, type: 'single',
      answerState: 'revealed', attemptCount: 1, lastAttempt: { id: args.attemptId || 'prior', result: 'correct' } } }
    if (op === 'reveal') return { question: { id: args.qid, type: 'single',
      answerState: 'revealed', attemptCount: 2, lastAttempt: { id: args.attemptId, result: 'correct' } } }
    return args.idsOnly ? { ids: ['A'] } : { items: [{ id: 'A' }], total: 1, page: args.page || 1 }
  })
  search.props('TabBar').onPick('all')
  await tick()
  search.props('input').onChange({ target: { value: '矩阵' } })
  search.props('form').onSubmit({ preventDefault() {} })
  await tick()
  assert.equal(requests.at(-1).args.query, '矩阵')
  await search.props('ListPane').onSelectAll(true)
  assert.deepEqual(requests.at(-1).args, { subjectId: 'math1', kind: 'all', idsOnly: true, query: '矩阵' })
  assert.deepEqual(search.props('ListPane').selected, ['A'])
  search.props('select').onChange({ target: { value: 'single' } })
  await tick()
  assert.deepEqual(search.props('ListPane').selected, [])
  assert.equal(requests.at(-1).args.type, 'single')

  search.props('TabBar').onPick('review')
  await tick()
  assert.deepEqual(requests.slice(-2), [
    { op: 'listQuestions', args: { subjectId: 'math1', kind: 'review', page: 1 } },
    { op: 'getQuestion', args: { qid: 'A' } },
  ])
  assert.equal(search.props('QuestionPane').q.id, 'A', '只有一道待复习题时直接显示详情')
  assert.equal(search.props('TabBar').onBack, undefined, '单题直达时隐藏返回按钮')
  assert.equal(search.props('QuestionPane').localRedo, true, '直接进入复习也先隐藏历史答案')
  search.props('QuestionPane').onSelect('A')
  search.props('TabBar').onPick('review')
  assert.equal(search.props('QuestionPane').choice, 'A', '再次点击当前栏目不清空作答')
  search.props('QuestionPane').onToggleFocus()
  assert.equal(search.props('QuestionPane').focused, true)
  assert.equal(search.props('QuestionPane').choice, 'A')
  await search.props('QuestionPane').onReveal('submit')
  assert.equal(requests.findLast(({ op }) => op === 'reveal').args.fromReview, true, '直接进入仍记为复习作答')
  assert.equal(requests.at(-1).op, 'practiceCounts', '答题只刷新练习计数')
  assert.equal(search.props('QuestionPane').localRedo, false)
  assert.equal(search.props('QuestionPane').focused, true)
  search.props('QuestionPane').onToggleFocus()
  assert.equal(search.props('QuestionPane').focused, false)
  assert.equal(search.props('QuestionPane').onNextReview, undefined, '单题复习作答后不显示下一道复习')
  await search.props('QuestionPane').onInspectAttempt('prior')
  assert.equal(search.props('AttemptModal').record.lastAttempt.id, 'prior')
}

{
  const boot = { today: '2026-11-17', settings: { subjects: ['math1'] }, subjects: [] }
  const pending = { id: 'A', type: 'solution', attemptCount: 0, answerState: 'revealed',
    lastAttempt: { id: 'pending', result: 'pending', autoJudgeDate: '2026-11-18' } }
  const expired = { ...pending, attemptCount: 1, lastAttempt: { id: 'pending', result: 'wrong', autoJudged: true } }
  const ui = fixture((op, args) => {
    if (op === 'listQuestions') return { items: [{ id: pending.id }], total: 1, page: 1 }
    assert.equal(op, 'getQuestion')
    return { question: args.attemptId ? expired : pending }
  }, false, boot)
  ui.props('TabBar').onPick('review')
  await tick()
  assert.equal(ui.props('QuestionPane').localRedo, false, '重开今日复习时恢复上次的零计数待判定记录')
  ui.state.set(0, { ...boot, today: '2026-11-18' })
  const stop = ui.effect('refreshExpiredJudgment')
  await tick()
  assert.deepEqual(ui.props('QuestionPane').q, expired, '已打开的待判定题跨日后及时刷新结果')
  stop()
}

for (const items of [[], [{ id: 'A' }, { id: 'B' }]]) {
  const requests = []
  const review = fixture((op, args) => {
    requests.push({ op, args })
    if (op === 'getQuestion') return { question: { id: args.qid, type: 'single' } }
    return { items, total: items.length }
  })
  review.props('TabBar').onPick('review')
  await tick()
  assert.equal(requests.length, 1, '空列表或多道题时不自动打开详情')
  assert.deepEqual(review.props('ListPane').list.items, items)
  if (items.length) {
    await review.props('ListPane').onOpen('B')
    assert.equal(review.props('QuestionPane').q.id, 'B', '多道待复习题仍可自行选择')
    assert.equal(review.props('QuestionPane').onNextReview, undefined, '直接打开列表末题不显示下一道复习')
    await review.props('TabBar').onBack()
    assert.deepEqual(review.props('ListPane').list.items, items)
  }
}

{
  const review = fixture((op, args) => {
    if (op === 'getQuestion') return { question: { id: args.qid, type: 'single' } }
    const ids = args.page === 1 ? ['A', 'B'] : ['C', 'D']
    return { items: ids.map(id => ({ id })), total: 4, page: args.page, totalPages: 2 }
  })
  review.props('TabBar').onPick('review')
  await tick()
  await review.props('ListPane').onOpen('B')
  assert.equal(typeof review.props('QuestionPane').onNextReview, 'function', '还有下一页时，页末题保留下一道复习')
  await review.props('TabBar').onBack()
  await review.props('ListPane').onPage(2)
  await review.props('ListPane').onOpen('C')
  assert.equal(typeof review.props('QuestionPane').onNextReview, 'function', '末页非最后一道仍可继续复习')
  await review.props('TabBar').onBack()
  await review.props('ListPane').onOpen('D')
  assert.equal(review.props('QuestionPane').onNextReview, undefined, '末页最后一道隐藏下一道复习')
}

for (const kind of ['all', 'favorite', 'wrong']) {
  const requests = []
  const events = new EventTarget()
  let resize, rows, removeFromList = false
  const scroller = Object.assign(events, {
    scrollTop: 220, firstElementChild: {},
    getBoundingClientRect: () => ({ top: 100 }),
    querySelectorAll: () => rows,
  })
  const entry = (id, top) => ({ dataset: { questionId: id }, top, closest: () => null,
    getBoundingClientRect() { return { top: 100 + this.top - scroller.scrollTop } } })
  const page = fixture((op, args) => {
    requests.push({ op, args })
    if (op === 'getQuestion') return { question: { id: args.qid, type: 'single' } }
    if (args.anchorId) return removeFromList ? { page: args.page, items: [{ id: 'Z' }] }
      : { page: 3, items: [{ id: 'C' }, { id: 'B' }] }
    return { page: args.page, items: [{ id: 'A' }, { id: 'B' }] }
  }, false, undefined, { ResizeObserver: class {
    constructor(callback) { resize = callback }
    observe() {}
    disconnect() { resize = undefined }
  } })
  page.props('TabBar').onPick(kind)
  await tick()
  page.props('input').onChange({ target: { value: '矩阵' } })
  page.props('form').onSubmit({ preventDefault() {} })
  await tick()
  await page.props('ListPane').onPage(2)
  page.props((node) => node?.props?.className === 'kd-main-scroll').ref.current = scroller
  rows = [entry('A', 100), entry('B', 260)]
  await page.props('ListPane').onOpen('B')
  page.effect('restorePracticeScroll')
  assert.equal(scroller.scrollTop, 0, '详情从题干顶部开始')
  await page.props('TabBar').onBack()
  assert.deepEqual(requests.at(-1).args, { subjectId: 'math1', kind, page: 2, query: '矩阵', anchorId: 'B' })
  assert.equal(page.props('ListPane').list.page, 3)
  rows = [entry('C', 100), entry('B', 350)]
  const stop = page.effect('restorePracticeScroll')
  assert.equal(scroller.scrollTop, 310, `${kind} 回到同一题距视口上缘 40px 的位置`)
  rows[1].top += 57
  resize()
  assert.equal(scroller.scrollTop, 367, '上方公式渲染改变高度后仍定位到原题')
  scroller.dispatchEvent(new Event('wheel'))
  assert.equal(resize, undefined, '用户开始滚动后停止定位')
  stop()

  if (kind === 'favorite') {
    await page.props('ListPane').onOpen('B')
    page.effect('restorePracticeScroll')
    removeFromList = true
    await page.props('TabBar').onBack()
    rows = [entry('Z', 250)]
    page.effect('restorePracticeScroll')
    assert.equal(scroller.scrollTop, 367, '原题移出列表时沿用原有偏移')
  }
}

{
  const detail = deferred()
  const requests = []
  const review = fixture((op, args) => {
    requests.push(op)
    if (op === 'getQuestion') return detail.promise
    return args.kind === 'review' ? { items: [{ id: 'A' }], total: 1 } : { items: [], total: 0 }
  })
  review.props('TabBar').onPick('review')
  await tick()
  assert.deepEqual(requests, ['listQuestions', 'getQuestion'])
  assert.equal(review.props('ListPane').list, null, '详情加载时不闪现单题预览')
  review.props('TabBar').onPick('all')
  detail.resolve({ question: { id: 'A', type: 'single' } })
  await tick()
  assert.deepEqual(review.props('ListPane').list.items, [], '切换栏目后丢弃迟到的复习详情')
  assert.equal(review.props('TabBar').kind, 'all')
}

const all=deferred(),favorite=deferred()
let f=fixture((_op,args)=>args.kind==='all'?all.promise:favorite.promise)
f.props('TabBar').onPick('all');f.props('TabBar').onPick('favorite')
favorite.resolve({kind:'favorite',items:[]});await tick()
all.resolve({kind:'all',items:[]});await tick()
assert.equal(f.state.get(4),'favorite');assert.equal(f.state.get(8).kind,'favorite')

{
  const requests = []
  const memory = fixture((op, args) => {
    requests.push({ op, args })
    return { items: [{ id: 'A' }], total: 1, page: 1 }
  })
  memory.props('SubjectNav').onMemory({ currentTarget: {} })
  const panel = memory.props('StudyMemoryPage')
  assert(Array.isArray(panel.subjects))
  assert(memory.props((node) => node?.type?.name === 'Presence'
    && node.children.some((child) => child?.type?.name === 'StudyMemoryPage')))
  assert.equal(memory.props((node) => node?.props?.className === 'kd-practice-screen').inert, true)
  assert.equal(requests.length, 0)
  panel.onRelated('math1', 'review', '分段点的连续性')
  await tick()
  assert.deepEqual(requests.at(-1), { op: 'listQuestions', args: { subjectId: 'math1', kind: 'review', page: 1, topic: '分段点的连续性' } })
  assert.equal(memory.props((node) => node?.props?.className === 'kd-practice-screen').inert, undefined)
  memory.props('SubjectNav').onStats({ currentTarget: {} })
  assert(memory.props((node) => node?.type?.name === 'Presence'
    && node.children.some((child) => child?.type?.name === 'StudyStatsPage')))
}

{
  const requests = []
  const pending = deferred()
  const settings = fixture((op, args) => { requests.push({ op, args }); return pending.promise })
  settings.props('SubjectNav').onSettings()
  assert.equal(settings.props('SettingsModal').active, 'subjects')
  assert.equal(settings.props((node) => node?.props?.className === 'kd-practice-screen').inert, true)
  assert(settings.props('SubjectsModal').embedded)
  settings.props('SettingsModal').onPick('about')
  assert.equal(settings.props('SettingsModal').active, 'about')
  assert(settings.props('AboutPanel'))
  settings.props('SettingsModal').onPick('banks')
  settings.props('BanksModal').onDelete({ id: 'test-bank', name: '示例题库' })
  assert.equal(settings.props('SettingsModal').active, 'banks')
  assert(!settings.props('BanksModal').deletion.props.embedded)
  settings.props('BanksModal').deletion.props.onClose()
  assert(settings.props('BanksModal'))
  assert.equal(requests.length, 0)
  settings.props('BanksModal').onDelete({ id: 'test-bank', name: '示例题库' })
  const deletion = settings.props('BanksModal').deletion.props.onConfirm()
  assert.equal(settings.props('SettingsModal').locked, true)
  assert.deepEqual(requests[0], { op: 'deleteBank', args: { bankId: 'test-bank' } })
  pending.resolve({ message: '已删除示例题库' })
  await deletion
  assert(!settings.props('BanksModal').deletion)
  settings.props('BanksModal').onDialogExit()
  assert(settings.props('BanksModal'))
  assert.equal(settings.props('SettingsModal').locked, false)
}

{
  const calls = []
  const boot = { settings: { subjects: [], targetYear: 2028 }, subjects: [], yearOptions: [2028, 2029],
    countdown: { year: 2028, status: 'estimated' } }
  const ui = fixture((op, args) => {
    calls.push([op, args])
    if (op === 'saveSettings') {
      boot.settings.targetYear = args.targetYear
      boot.countdown.year = args.targetYear
    }
    return { ok: true, countdown: boot.countdown }
  }, false, boot)
  assert.equal(ui.props('CountdownLines').countdown.year, 2028)
  assert.throws(() => ui.node('ExamDateSettings'), /缺少ExamDateSettings/, '练习页不显示日期控件')
  ui.props('SubjectNav').onSettings()
  ui.props('SettingsModal').onPick('exam-date')
  assert.equal(ui.props('Modal').title, '考研日期')
  await ui.props('ExamDateSettings').onYearChange(2029)
  assert.equal(ui.props('CountdownLines').countdown.year, 2029)
  await ui.props('ExamDateSettings').onRefresh()
  assert.deepEqual(calls, [
    ['saveSettings', { targetYear: 2029 }],
    ['refreshExamDate', { year: 2029 }],
  ])
}

const first=deferred(),second=deferred()
f=fixture((_op,args)=>args.qid==='A'?first.promise:second.promise)
f.state.set(4,'all');f.state.set(5,'list')
const pA=f.props('ListPane').onOpen('A'),pB=f.props('ListPane').onOpen('B')
first.resolve({question:{id:'A'}});await pA
assert.equal(f.state.get(9),'question','旧详情请求不能提前解除新请求的加载状态')
second.resolve({question:{id:'B'}});await pB
assert.equal(f.state.get(6).id,'B')

for(const operation of ['favorite','judge','followup','revise','removeFromWrongBook']) {
  const late=deferred()
  f=fixture((op,args)=>{if(op==='judge')assert.equal(args.attemptId,'attempt-A');return op===operation?late.promise:{question:{id:'B'},items:[]}},true)
  const pending=operation==='followup'
    ? (f.state.set(17,true),f.props('ThreadPane').onSend('问题','message-id'))
    : operation==='favorite'?f.props('QuestionPane').onFavorite():operation==='revise'?f.props('QuestionPane').onRevise()
    : operation==='removeFromWrongBook'?f.props('QuestionPane').onRemoveWrong():f.props('QuestionPane').onJudge('correct')
  f.props('TabBar').onPick('favorite');await tick()
  await f.props('ListPane').onOpen('B')
  late.resolve({question:{id:'A'},thread:{questionId:'A',messages:[]}});await pending
  assert.equal(f.state.get(6).id,'B',`${operation}旧回复不能替换新题`)
  assert.notEqual(f.state.get(7)?.questionId,'A',`${operation}不能串入旧题追问`)
}
const oldBulk=deferred()
f=fixture((op,args)=>op==='bulkQuestions'?oldBulk.promise:{kind:args.kind,items:[]})
f.state.set(4,'all');f.state.set(5,'list');f.state.set(11,['A'])
const bulk=f.props('ListPane').onBulk('favorite')
f.state.set(12,'上一次今日出题失败')
f.props('TabBar').onPick('wrong');await tick()
assert.equal(f.state.get(12),'','进入列表清理旧出题错误')
oldBulk.resolve({affected:1});await bulk
assert.equal(f.state.get(4),'wrong');assert.equal(f.state.get(8).kind,'wrong','旧批量操作完成后不会跳回旧栏目')
console.log('ok   页面竞态：栏目、连续开题、收藏、判分与追问的旧响应不会覆盖新页面')

const retries = []
let persisted
f = fixture((op, args) => {
  if (op === 'reveal') {
    retries.push(args)
    persisted ??= { id: args.attemptId, mode: args.mode, choice: args.choice }
    throw new Error(retries.length === 1 ? '响应丢失' : '本轮已保存另一份作答')
  }
  assert.equal(op, 'getQuestion')
  assert.equal(args.attemptId, persisted.id)
  return { question: { id: 'A', lastAttempt: retries.length === 1 ? null : persisted } }
}, true)
f.state.set(15, 'A')
await f.props('QuestionPane').onReveal('submit')
f.state.set(15, 'B')
await f.props('QuestionPane').onReveal('submit')
assert.equal(retries[0].attemptId, retries[1].attemptId)
assert.deepEqual(retries.map((item) => item.choice), ['A', 'B'])
assert.equal(f.state.get(6).lastAttempt.choice, 'A')
assert.match(f.state.get(13).at(-1).message, /本次改选未提交/)

const archiveCalls = []
f = fixture((op, args) => {
  archiveCalls.push([op, args])
  return { kind: args.kind, items: [] }
})
f.state.get(0).subjects = [{ id: 'math2', name: '数学二', enabled: false }]
f.state.get(0).counts.math2 = { all: 2 }
f.props('SubjectNav').onPick('math2')
await tick()
assert.equal(f.state.get(3), 'math1')
assert.equal(f.state.get(4), 'today')
assert.deepEqual(archiveCalls,[],'停用科目不能通过旧导航回调进入')

const switchCalls=[]
f=fixture((op,args)=>{
  switchCalls.push([op,args])
  if(op==='saveSettings')return {settings:{subjects:['math2'],activeSubject:'math2'}}
  if(op==='ensureDaily')return {question:{id:'math2-q'}}
})
f.state.set(14,{kind:'subjects'})
f.props('SubjectsModal').onClose()
assert.deepEqual(f.state.get(14),{kind:'subjects',edit:1},'取消科目修改只重置功能页')
assert.equal(switchCalls.length,0)
await f.props('SubjectsModal').onDone({subjects:['math2'],customSubjects:[]})
await tick()
assert.deepEqual(f.state.get(14),{kind:'subjects',edit:2},'保存科目修改后仍停留在设置')
assert.equal(f.props('NotificationBanner').message,'科目设置已保存')
assert.equal(f.state.get(3),'math2')
assert.deepEqual(switchCalls.map(([op,args])=>[op,args.activeSubject||args.subjectId]),[['saveSettings','math2'],['ensureDaily','math2']])

{
  const emptyBoot = { settings: { subjects: [], activeSubject: null }, subjects: [] }
  const ui = fixture((op, args) => {
    if (op === 'saveSettings') return { settings: { subjects: args.subjects, activeSubject: args.activeSubject } }
    if (op === 'ensureDaily') return { status: 'pending-start' }
  }, false, emptyBoot)
  const hasToolbar = () => ui.node('main').children.some((node) => node?.props?.className === 'kd-main-toolbar')
  ui.effect('initialize')
  await tick()
  assert.equal(hasToolbar(), false, '未启用科目时隐藏整个练习菜单栏')
  ui.props('SubjectNav').onSettings()
  await ui.props('SubjectsModal').onDone({ subjects: ['math1'], customSubjects: [] })
  assert.equal(hasToolbar(), true, '启用科目后恢复练习菜单栏')
  await ui.props('SubjectsModal').onDone({ subjects: [], customSubjects: [] })
  assert.equal(hasToolbar(), false, '停用最后一个科目后立即隐藏练习菜单栏')
}

const settingsNav = fixture(() => { throw new Error('放弃草稿不应提交设置') })
settingsNav.state.set(14,{kind:'subjects'})
const practice = settingsNav.node((node) => node?.props?.className === 'kd-practice-screen')
assert.equal(practice.props.inert, true)
assert(!practice.children.some((node) => node?.type?.name === 'Presence'),
  '设置及其他弹窗在练习页外侧，练习页设为 inert 时仍可操作')
settingsNav.props('SettingsModal').onPick('banks')
assert.deepEqual(settingsNav.state.get(14),{kind:'banks'},'无修改时直接切换')
settingsNav.props('SettingsModal').onPick('subjects')
settingsNav.props('SubjectsModal').onDirtyChange(true)
settingsNav.props('SettingsModal').onClose()
let discard = settingsNav.props('SettingsModal').dialog.props
assert.match(discard.message,/关闭设置/)
discard.onClose()
assert.equal(settingsNav.state.get(14).kind,'subjects','取消关闭后保留草稿页')
settingsNav.props('SettingsModal').onPick('about')
discard = settingsNav.props('SettingsModal').dialog.props
assert.match(discard.message,/切换设置项/)
assert.equal(discard.explicitClose,true)
discard.onConfirm()
assert.equal(settingsNav.state.get(14).kind, 'subjects', '确认框先回位')
settingsNav.props('SettingsModal').onDialogExit()
assert.deepEqual(settingsNav.state.get(14),{kind:'about'},'确认放弃后切到目标设置项')
settingsNav.props('SettingsModal').onPick('subjects')
settingsNav.props('SubjectsModal').onDirtyChange(true)
settingsNav.props('SettingsModal').onClose()
settingsNav.props('SettingsModal').dialog.props.onConfirm()
assert.equal(settingsNav.state.get(14),null,'确认放弃后关闭设置')
settingsNav.state.set(14,{kind:'subjects'})
settingsNav.props('SubjectsModal').onDirtyChange(true)
settingsNav.props('SubjectsModal').onDirtyChange(false)
settingsNav.props('SettingsModal').onClose()
assert.equal(settingsNav.state.get(14),null,'改回原设置后直接关闭')

const scheduleCalls = []
const plan = { today: '2026-11-18', tomorrow: '2026-11-19', pendingStart: true,
  todaySkipped: false, tomorrowSkipped: false, nextDate: '2026-11-18' }
const schedule = fixture((op, args) => {
  scheduleCalls.push([op, args])
  if (op === 'ensureDaily') return { status: 'manual' }
  if (op === 'setDailySkip') return { dailyPlans: { math1: { ...plan, tomorrowSkipped: args.skip } } }
})
const setSchedule = (patch) => schedule.state.set(0, { ...schedule.state.get(0),
  today: plan.today, dailyPlans: { math1: { ...plan, ...patch } } })
const scheduleButton = (label) => schedule.props((node) => node?.type?.name === 'Btn' && node.children.includes(label))
const scheduleBanners = () => schedule.node((node) => node?.props?.className === 'kd-notification-stack').children.map((node) => node.props)
setSchedule({})
assert.equal(scheduleCalls.length, 0)
assert.deepEqual(schedule.props('EmptyState').actions.children,['开始出题'])
await schedule.props('EmptyState').actions.props.onClick()
assert.deepEqual(scheduleCalls.at(-1), ['ensureDaily', { subjectId: 'math1', manual: true }])
setSchedule({})
await scheduleButton('跳过明天').onClick()
assert.deepEqual(scheduleCalls.at(-1), ['setDailySkip', { date: '2026-11-19', skip: true }])
const firstNotice = scheduleBanners()[0]
assert.match(firstNotice.message,/跳过明天.*所有已启用科目/)
await scheduleButton('取消跳过明天').onClick()
assert.deepEqual(scheduleCalls.at(-1), ['setDailySkip', { date: '2026-11-19', skip: false }])
assert.equal(scheduleBanners().length, 2, '新通知加入同一堆叠')
assert.equal(scheduleBanners()[0].key, firstNotice.key, '较早通知保留原组件键和计时器')
assert.match(scheduleBanners()[1].message,/取消跳过明天.*所有科目/)
setSchedule({ pendingStart: false, todaySkipped: true, tomorrowSkipped: true, nextDate: '2026-11-20' })
assert.equal(schedule.props('EmptyState').body, '下次出题：后天（2026年11月20日）')
assert(scheduleButton('取消跳过明天'))
await scheduleButton('取消跳过今天').onClick()
assert.deepEqual(scheduleCalls.at(-2), ['setDailySkip', { date: '2026-11-18', skip: false }])
assert.deepEqual(scheduleCalls.at(-1), ['ensureDaily', { subjectId: 'math1' }])
const [, secondNotice, thirdNotice] = scheduleBanners()
assert.match(thirdNotice.message,/取消跳过今天.*所有科目/)
assert.equal(scheduleBanners().length, 3)
setSchedule({ pendingStart: false })
await scheduleButton('跳过明天').onClick()
const fourthNotice = scheduleBanners().at(-1)
assert.deepEqual(scheduleBanners().map(({ id }) => id), [secondNotice.id, thirdNotice.id, fourthNotice.id],
  '第四条出现时立即移除顶部通知，其余通知保留原键')
firstNotice.onDismiss(firstNotice.id)
assert.equal(scheduleBanners().length, 3, '顶部旧通知的迟到回调不会移除其他通知')
await scheduleButton('取消跳过明天').onClick()
const fifthNotice = scheduleBanners().at(-1)
assert.deepEqual(scheduleBanners().map(({ id }) => id), [thirdNotice.id, fourthNotice.id, fifthNotice.id],
  '连续收到通知时始终最多三条')
fourthNotice.onDismiss(fourthNotice.id)
assert.deepEqual(scheduleBanners().map(({ id }) => id), [thirdNotice.id, fifthNotice.id], '只移除已收起的这一条')

const lateThread=deferred()
{
  const changes = []
  const reader = fixture((op, args) => {
    changes.push([op, args])
    return { question: { id: 'A', favorite: args.value, answerState: 'revealed', answer: { answer: '旧答案' } } }
  }, true)
  reader.state.set(6, { id: 'A', answerState: 'locked', answer: null })
  await reader.props('QuestionPane').onFavorite()
  assert.deepEqual(reader.state.get(6), { id: 'A', answerState: 'locked', answer: null, favorite: true })
  await reader.props('QuestionPane').onFavorite()
  assert.deepEqual(changes,[['favorite',{qid:'A',value:true}],['practiceCounts',{}],['favorite',{qid:'A',value:false}],['practiceCounts',{}]])
  assert.equal(reader.state.get(6).answerState, 'locked', '未看答案也可收藏和取消，收藏响应不覆盖作答状态')
}
const threadRequests = []
f=fixture((op)=>{
  threadRequests.push(op)
  return op==='followup'?lateThread.promise:{thread:{messages:[],suggestions:[]}}
},true)
const preparedSuggestions = ['这道题的切入点是什么？', '这一步有哪些容易混淆的条件？']
f.state.set(6, { ...f.state.get(6), openingSuggestions: preparedSuggestions })
f.props('QuestionPane').onToggleThread()
assert.deepEqual(f.props('ThreadPane').openingSuggestions, preparedSuggestions)
assert.deepEqual(threadRequests, [], '打开追问只显示已准备的建议，不发请求')
const sending=f.props('ThreadPane').onSend('解释','old-message')
await f.props('ThreadPane').onClear()
await f.props('ConfirmModal').onConfirm()
lateThread.resolve({thread:{messages:[{role:'assistant',text:'清空前的回复'}],suggestions:['清空前的建议？']}});await sending
assert.deepEqual(f.state.get(7).messages,[],'清空后不能被网络迟到的旧追问响应恢复')
assert.deepEqual(f.state.get(7).suggestions, [], '清空后丢弃迟到的旧建议')

{
  const failed = { messages: [{ role: 'user', id: 'failed', text: '请解释', status: 'failed' }] }
  const calls = []
  const ui = fixture((op, args) => {
    calls.push([op, args])
    if (op === 'getQuestion') return { thread: failed }
    throw new Error('连接中断')
  }, true)
  ui.props('QuestionPane').onToggleThread()
  await assert.rejects(ui.props('ThreadPane').onSend('请解释', 'failed'), /连接中断/)
  assert.deepEqual(calls.at(-1), ['getQuestion', { qid: 'A', attemptId: 'attempt-A' }])
  const pane = ui.props('ThreadPane')
  pane.onClose()
  assert.equal(ui.props('ThreadPane').active, false)
  assert.equal(ui.props('ThreadPane').key, pane.key)
  ui.props('QuestionPane').onToggleThread()
  assert.deepEqual(ui.props('ThreadPane').thread, failed, '重开侧栏能看到服务端已保存的失败消息')
  await ui.props('QuestionPane').onRevise()
  assert.match(ui.props('QuestionPane').revisionError, /连接中断/)
  assert.equal(ui.props('QuestionPane').q.lastAttempt.id, 'attempt-A', '修订失败仍保留原题及作答')
}

{
  const ui = fixture((op) => {
    if (op === 'revise') return { question: { id: 'A', pendingRevision: { candidateId: 'next' } } }
    throw new Error('保存候选版本失败')
  }, true)
  const trigger = {}
  await ui.props('QuestionPane').onRevise({ currentTarget: trigger })
  assert.equal(ui.props('RevisionModal').returnFocus, trigger)
  await ui.props('RevisionModal').onConfirm()
  assert.match(ui.props('RevisionModal').error, /保存候选版本失败/)
  assert.equal(ui.props('RevisionModal').question.pendingRevision.candidateId, 'next')
}

{
  const deltas = []
  let stream
  const encode = (event) => new TextEncoder().encode(JSON.stringify(event) + '\n')
  const ui = fixture((op, args, headers) => {
    assert.equal(op, 'followup')
    assert.deepEqual(args, { qid: 'A', message: '解释', clientMessageId: 'stream', attemptId: 'attempt-A' })
    assert.equal(headers.accept, 'application/x-ndjson')
    return new Response(new ReadableStream({ start(controller) { stream = controller } }),
      { headers: { 'content-type': 'application/x-ndjson; charset=utf-8' } })
  }, true)
  ui.props('QuestionPane').onToggleThread()
  const sending = ui.props('ThreadPane').onSend('解释', 'stream', (delta) => deltas.push(delta))
  const first = encode({ type: 'delta', text: '先分析' })
  const split = first.indexOf(0xe5) + 1
  stream.enqueue(first.subarray(0, split))
  await tick()
  assert.deepEqual(deltas, [], '网络分片不完整时等待')
  stream.enqueue(first.subarray(split))
  await tick()
  assert.deepEqual(deltas, ['先分析'], '回复未完成即可收到完整的中文分片')
  const thread = { messages: [{ id: 'reply', text: '先分析', role: 'assistant' }], suggestions: [] }
  stream.enqueue(encode({ type: 'result', result: { thread } }))
  stream.close()
  await sending
  assert.deepEqual(ui.state.get(7), thread)
}

const cancellations=[]
f=fixture((op,args)=>{cancellations.push({op,args});return {ok:true}},true)
await f.props('QuestionPane').onCancel()
f.state.set(17,true);await f.props('ThreadPane').onCancel('message-id')
f.state.set(4,'today');f.state.set(6,null);f.state.set(9,'daily')
await f.props('Btn').onClick()
assert.deepEqual(cancellations.map(x=>[x.op,x.args.kind]),[['cancelTask','revise'],['cancelTask','followup'],['cancelTask','daily']])
assert.equal(cancellations[1].args.clientMessageId,'message-id')
console.log('ok   页面取消入口：出题、修订、追问均调用对应任务的取消接口')

const pageRequests=[]
f=fixture((op,args)=>{pageRequests.push({op,args});return args.idsOnly?{ids:['A','B','off-page']}:{page:args.page,totalPages:2,total:60,items:[]}})
f.state.set(4,'all');f.state.set(5,'list');f.state.set(10,true)
f.state.set(8,{page:1,totalPages:2,total:60,items:[{id:'A'}]})
await f.props('ListPane').onSelectAll(true)
assert.deepEqual(f.state.get(11),['A','B','off-page'],'全选包含其他页')
await f.props('ListPane').onPage(2)
assert.equal(f.state.get(8).page,2);assert.equal(pageRequests.at(-1).args.page,2)
assert.equal(f.state.get(11).length,3,'翻页保留跨页选择')
await f.props('ListPane').onSelectAll(false);assert.deepEqual(f.state.get(11),[])
console.log('ok   分页操作：切换页码、跨页全选、保留选择和全不选')
const lateSelection=deferred()
f=fixture((_op,args)=>args.idsOnly?lateSelection.promise:{kind:args.kind,page:1,total:1,totalPages:1,items:[]})
f.state.set(4,'all');f.state.set(5,'list')
const selecting=f.props('ListPane').onSelectAll(true)
f.props('TabBar').onPick('favorite');await tick()
lateSelection.resolve({ids:['old-page-id']});await selecting
assert.equal(f.state.get(4),'favorite');assert.deepEqual(f.state.get(11),[],'全选的迟到结果不串入新栏目')
