import assert from 'node:assert/strict'
import { mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DailyQuestionService } from '../lib/service.js'
import { Store } from '../lib/store.js'
import { addDays, todayISO } from '../lib/exam-dates.js'

const root=await mkdtemp(join(tmpdir(),'dq-daily-attempt-'))
const service=new DailyQuestionService({get:()=>undefined});service.store=new Store(root)
const today=todayISO(),yesterday=todayISO(new Date(Date.now()-86400000))
try {
  await service.store.update(d=>{
    d.settings.subjects=['math1']
    d.questions.q={id:'q',subjectId:'math1',type:'solution',stem:'重复分配的题目',assignedDate:yesterday,currentAnswer:{answer:'历史答案',explanation:'历史解析',firstShownAt:yesterday}}
    d.daily[`${today}|math1`]={questionId:'q'}
    d.attempts.push({id:'old',questionId:'q',at:yesterday+'T00:00:00',result:'correct',mode:'done'})
  })
  let result=await service.ensureDaily('math1')
  assert.equal(result.question.answerState,'locked');assert.equal(result.question.answer,null)
  assert.equal(result.question.lastAttempt,null);assert.equal(result.question.todayAttemptCount,0)
  assert.equal(result.question.assignedDate,today);assert.equal(result.question.attemptCount,1,'历史作答保留')
  assert.equal((await service.getQuestion({qid:'q'})).question.answerState,'locked','列表进入今日重复题也不能提前显示历史答案')
  result=await service.reveal({qid:'q',mode:'done',attemptId:'today'})
  assert.equal(result.question.answerState,'revealed');assert.equal(result.question.lastAttempt.id,'today')
  assert.equal(result.question.todayAttemptCount, 0, '待判定不计入今日作答次数')
  assert.equal(result.question.attemptCount, 1, '待判定时只显示历史已判定次数')
  assert.equal((await service.data()).attempts.at(-1).practiceDate, today)
  const reopened=new DailyQuestionService({get:()=>undefined});reopened.store=new Store(root)
  assert.equal((await reopened.ensureDaily('math1')).question.answerState,'revealed','同一天重启保留已查看答案')
  await service.store.update(d=>{d.attempts=d.attempts.filter(a=>a.id!=='today');d.attempts.push({id:'legacy-today',questionId:'q',at:new Date().toISOString(),result:'correct'})})
  assert.equal((await service.ensureDaily('math1')).question.answerState,'revealed','兼容旧格式的当天作答，按宿主时区判断')
  const tomorrow=todayISO(new Date(Date.now()+86400000))
  await service.store.update(d=>{d.daily[`${tomorrow}|math1`]={questionId:'q'}})
  const nextDay=await service.data()
  assert.equal(service.questionView(nextDay,nextDay.questions.q,{date:tomorrow}).answerState,'locked','新一天再次分配同题，不继承今天的完成状态')
  await service.store.update(d=>{delete d.daily[`${today}|math1`]})
  assert.equal((await service.getQuestion({qid:'q'})).question.attemptCount,2,'历史详情保留全部作答记录')
  console.log('ok   今日重复题按练习日锁定答案，旧记录兼容、当日完成持久保留、历史记录不丢失')
} finally {await rm(root,{recursive:true,force:true})}

const deadlineRoot = await mkdtemp(join(tmpdir(), 'dq-pending-judgment-'))
const host = new DailyQuestionService({})
const secondHost = new DailyQuestionService({})
host.store = new Store(deadlineRoot)
secondHost.store = new Store(deadlineRoot)
const RealDate = Date
const day = '2026-11-17'
const next = addDays(day, 1)
const beforeMidnight = new RealDate(`${day}T23:59:59`).getTime()
const midnight = new RealDate(`${next}T00:00:00`)
let clock = beforeMidnight
globalThis.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [clock])) }
  static now() { return clock }
}
try {
  await host.store.update((draft) => {
    draft.settings.subjects = ['math1']
    for (const id of ['daily', 'review', 'manual', 'library', 'legacy-review', 'legacy-library', 'late']) {
      draft.questions[id] = { id, subjectId: 'math1', type: 'solution', stem: id }
    }
    draft.daily[`${day}|math1`] = { questionId: 'daily' }
    Object.assign(draft.questions.review, { wrongBookAdded: true, reviewCorrectStreak: 2 })
    for (const id of ['legacy-review', 'legacy-library']) {
      draft.attempts.push({ id, questionId: id, mode: 'done', result: 'pending', practiceDate: day,
        fromReview: id === 'legacy-review' })
    }
  })
  const submit = (id, entry) => host.reveal({ qid: id, mode: 'done', attemptId: id, ...entry })
  const { question } = await submit('daily', { fromToday: true })
  assert.equal(question.attemptCount, 0)
  assert.equal(question.lastAttempt.autoJudgeDate, next)
  await submit('review', { fromReview: true })
  await submit('library')
  await submit('manual', { fromToday: true })
  const pending = await host.studyStats()
  assert.equal(pending.totals.attempts, 0)
  assert.equal(pending.totals.attempted, 0)
  assert.equal(pending.totals.pending, 6)
  assert.equal(pending.streak, 0)
  assert.equal((await host.listQuestions({ subjectId: 'math1' })).items.find(({ id }) => id === 'daily').attemptCount, 0)
  const judge = (id, verdict = 'correct', service = host) => service.judge({ qid: id, attemptId: id, verdict })
  assert.equal((await judge('manual')).question.attemptCount, 1)
  assert.equal((await judge('manual')).question.attemptCount, 1, '重复判定不会重复累计')

  let runAtMidnight
  const realSetTimeout = globalThis.setTimeout
  globalThis.setTimeout = (callback, delay, ...args) => {
    if (delay !== 1000) return realSetTimeout(callback, delay, ...args)
    runAtMidnight = callback
    return { unref() { return this } }
  }
  try { await host.init() }
  finally { globalThis.setTimeout = realSetTimeout }
  assert.equal(typeof runAtMidnight, 'function')
  clock = midnight.getTime()
  await runAtMidnight()
  const saved = await secondHost.store.read()
  for (const id of ['daily', 'review', 'legacy-review']) {
    const attempt = saved.attempts.find((item) => item.id === id)
    assert.equal(attempt.result, 'wrong')
    assert.equal(attempt.autoJudged, true)
    assert.equal(attempt.judgedAt, midnight.toISOString())
  }
  assert.equal(saved.questions.review.reviewCorrectStreak, 0)
  assert((await secondHost.listQuestions({ subjectId: 'math1', kind: 'wrong' })).items.some((item) => item.id === 'daily' && item.attemptCount === 1))
  assert.equal((await judge('daily', 'correct', secondHost)).question.lastAttempt.result, 'wrong', '过期后到达的判定不能覆盖自动判错')
  assert.equal(saved.attempts.find(({ id }) => id === 'manual').result, 'correct')
  assert.equal(saved.attempts.find(({ id }) => id === 'library').result, 'pending')
  assert.equal(saved.attempts.find(({ id }) => id === 'legacy-library').result, 'pending')
  assert.equal((await judge('library')).question.attemptCount, 1, '从其他入口开始的作答跨日仍可人工判定')

  await submit('late', { fromReview: true })
  host.dispose()
  const following = addDays(next, 1)
  clock = new RealDate(`${addDays(following, 2)}T10:00:00`).getTime()
  const late = await secondHost.getQuestion({ qid: 'late' })
  assert.equal(late.question.lastAttempt.result, 'wrong', '宿主关闭期间过期的作答会在下次访问时补判')
  assert.equal(late.question.attempts[0].judgedAt, new RealDate(`${following}T00:00:00`).toISOString())
  assert.equal(late.question.attemptCount, 1)
} finally {
  globalThis.Date = RealDate
  host.dispose()
  secondHost.dispose()
  await rm(deadlineRoot, { recursive: true, force: true })
}
