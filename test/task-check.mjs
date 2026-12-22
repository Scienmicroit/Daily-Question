import assert from 'node:assert/strict'
import { mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { generateText } from '../lib/llm-json.js'
import { DailyQuestionService } from '../lib/service.js'
import { registerRoutes } from '../lib/routes.js'
import { Store } from '../lib/store.js'
import { todayISO } from '../lib/exam-dates.js'
import { fitResponse } from './reference-fixture.mjs'

const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}
let mode='hang',started,gate,modelSignal,writerOutput,modelCalls=0
async function waitFor(test) {
  for (let i = 0; i < 100; i++) {
    if (await test()) return
    await delay(20)
  }
  assert.fail('未及时观察到另一个宿主的状态')
}
const candidate={type:'single',stem:'设函数f(x)=x，求其在零点的导数。',options:[{key:'A',text:'0'},{key:'B',text:'1'}],answer:'B',answerKey:'B',explanation:'依据导数的定义计算差商，线性函数的斜率恒为一，因此在零点的导数也是一。',knowledge:[]}
const ctx={get(name){return name==='agentDefaultModel'?{currentSelection:()=>({provider:'test',model:'test'})}:name==='llm'?{
  async *stream(options){
    modelCalls++
    modelSignal=options.signal;started?.resolve()
    if(mode==='hang' || (mode==='hold-solver' && options.system.includes('独立解题专家')))await gate.promise
    const response=options.system.includes('考研范围评审员')?{
      ...fitResponse(),coverageMatched:true,
      outlineEvidence:[{sourceId:'ref-1',quote:JSON.parse(options.messages[0].content[0].text).references.sources[0].text.split('\n')[0]}],
    }:options.system.includes('范围与难度评审员')?fitResponse(JSON.parse(options.messages[0].content[0].text).question.type):options.system.includes('独立解题专家')?{...candidate,solvable:true,issues:[]}
      :options.system.includes('答案比对专家')?{agree:true,writerValid:true,solverValid:true,issues:[]}:
        {...candidate,type:/"targetType":"([^"]+)"/.exec(options.messages[0].content[0].text)?.[1]||candidate.type}
    const text = JSON.stringify(response)
    if (mode === 'hold-writer-output') {
      const split = Math.floor(text.length / 2)
      const chunks = [
        { type: 'reasoning-delta', text: '推理'.repeat(400) },
        { type: 'text-delta', text: text.slice(0, split) },
      ]
      for (const [index, chunk] of chunks.entries()) {
        await writerOutput[index].release.promise
        yield chunk
        writerOutput[index].received.resolve()
      }
      await gate.promise
      yield { type: 'text-delta', text: text.slice(split) }
      return
    }
    yield {type:'text-delta',text}
  },
}:undefined}}
gate=deferred()
await assert.rejects(generateText(ctx,{system:'测试不响应取消的模型',prompt:'测试',timeoutMs:20}),/模型调用超时/)
assert(modelSignal.aborted)
const preAborted=new AbortController();preAborted.abort(new Error('预先取消'))
await assert.rejects(generateText(ctx,{system:'测试',prompt:'测试',signal:preAborted.signal}),/预先取消/)
const deltas = []
let streamAttempt = 0
await generateText({ get(name) {
  if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'test', model: 'test' }) }
  if (name === 'llm') return { async *stream() {
    if (streamAttempt++ === 0) yield { type: 'reasoning-delta', text: '推理中' }
    else yield { type: 'text-delta', text: '正文' }
  } }
} }, { system: '测试', prompt: '测试', onOutput: (chars) => deltas.push(chars) })
assert.deepEqual(deltas, [0, 3, 0, 2], '模型重试会重新标记等待输出')

const root=await mkdtemp(join(tmpdir(),'dq-task-check-'))
const service=new DailyQuestionService(ctx,{taskTimeoutMs:100})
service.store=new Store(root)
const peer = new DailyQuestionService(ctx)
peer.store = new Store(root)
try {
  await service.store.update(d=>{d.settings.subjects=['math1'];d.settings.subjectSource.math1='online';d.questions.q={...candidate,stem:'已有的其他题目用于验证答案修订，与本次生成题目不同。',id:'q',subjectId:'math1',currentAnswer:{...candidate,verified:true}}})
  for(const kind of ['daily','revise','followup']) {
    mode='hang';gate=deferred();started=deferred()
    const operation=kind==='daily'?service.ensureDaily('math1'):kind==='revise'?service.revise({qid:'q'}):service.followup({qid:'q',message:'解释',clientMessageId:'timeout'})
    const rejected=assert.rejects(operation,/超时/)
    await started.promise;await rejected
    assert.equal(service.tasks.size,0);assert.equal(service.inflightDaily.size,0);assert.equal(service.inflightFollowups.size,0)
    assert(modelSignal.aborted)
    if(kind==='daily') {
      const failed=await service.ensureDaily('math1')
      assert.equal(failed.status,'failed')
      assert.match(failed.message,/超时/)
    }
    if(kind==='followup')assert.equal((await service.data()).threads.q.messages.at(-1).status,'failed')
    gate.resolve()
  }
  service.taskTimeoutMs=10000
  for(const kind of ['daily','revise','followup']) {
    mode='hang';gate=deferred();started=deferred()
    const cancelledModel = gate
    const operation=kind==='daily'?service.ensureDaily('math1',{manual:true}):kind==='revise'?service.revise({qid:'q'}):service.followup({qid:'q',message:'解释',clientMessageId:'cancel'})
    const rejected=assert.rejects(operation,/取消/)
    await started.promise
    let waiting
    if (kind === 'daily') {
      const before = modelCalls
      const cancelledWait = assert.rejects(peer.ensureDaily('math1', { manual: true }), /取消/)
      await waitFor(() => peer.tasks.size === 1)
      assert.equal((await peer.cancelTask({ kind: 'daily', subjectId: 'math1' })).cancelled, 1)
      await cancelledWait
      assert.equal(modelCalls, before)
      assert.equal(modelSignal.aborted, false, '取消等待不影响实际出题的宿主')
      waiting = peer.ensureDaily('math1', { manual: true })
      await waitFor(() => peer.tasks.size === 1)
    }
    assert.equal((await service.cancelTask({kind,subjectId:'math1',qid:'q',clientMessageId:'cancel'})).cancelled,1)
    await rejected;assert.equal(service.tasks.size,0)
    mode='ok'
    if(kind==='daily') {
      const failed = await waiting
      assert.equal(failed.status, 'failed')
      assert.match(failed.message, /任务已取消/)
      assert.equal((await service.dailyProgress('math1')).progress, null, '取消后不会报告完成')
      const reopened=new DailyQuestionService(ctx)
      reopened.store=new Store(root)
      assert.match((await reopened.bootstrap()).failures.math1.message,/任务已取消/)
      assert.match((await reopened.ensureDaily('math1')).message,/任务已取消/)
      assert.equal((await service.ensureDaily('math1')).status,'failed')
      let dailyRoute
      const unregister = registerRoutes({ fetch: { register(route) {
        if (route.path === '/api/daily-question/rpc') dailyRoute = route.fetch
        return () => {}
      } } }, service, {})
      const callDaily = async (op, args) => {
        const response = await dailyRoute(new Request('http://localhost/api/daily-question/rpc', {
          method: 'POST',
          body: JSON.stringify({ op, args: { subjectId: 'math1', ...args } }),
        }))
        assert.match(response.headers.get('content-type'), /^application\/json/)
        return (await response.json()).result
      }
      mode = 'hold-writer-output'; gate = deferred(); started = deferred()
      writerOutput = Array.from({ length: 2 }, () => ({ release: deferred(), received: deferred() }))
      const writerGate = gate
      const data = await service.data()
      const staleFile = service.dailyLeaseFile('math1')
      await service.store.persist(JSON.stringify({ key: JSON.stringify([`${todayISO()}|math1`,
        data.settings.dailySchedule.math1?.activation, data.restoreToken]), id: 'expired', ownerPid: process.pid,
        expiresAt: Date.now() - 1, progress: { percent: 70, label: '已失效的任务' } }), staleFile)
      assert.equal((await peer.dailyProgress('math1')).progress, null)
      const before = modelCalls
      const background = callDaily('ensureDaily', { manual: true })
      await started.promise
      const joined = peer.ensureDaily('math1', { manual: true })
      await waitFor(() => peer.tasks.size === 1)
      const { startedAt, elapsedMs, ...writer } = (await callDaily('dailyProgress')).progress
      assert(Number.isInteger(startedAt) && elapsedMs >= 0 && elapsedMs < 1000)
      assert.deepEqual(writer, { percent: 20, label: '正在生成题目', elapsedSeconds: 0, modelState: 'waiting' })
      const transaction = service.store.transaction.bind(service.store)
      let writes = 0
      service.store.transaction = run => { writes++; return transaction(run) }
      let previousPercent = 20
      for (const chunk of writerOutput) {
        chunk.release.resolve()
        await chunk.received.promise
        const { progress } = await callDaily('dailyProgress')
        assert.equal(progress.label, '正在生成题目')
        assert.equal(progress.modelState, 'receiving')
        assert(progress.percent > previousPercent && progress.percent < 45, '同一次命题的推理和正文增量分别推进进度')
        previousPercent = progress.percent
      }
      assert.equal((await callDaily('dailyProgress')).progress.percent, previousPercent, '无新输出时保持进度')
      await waitFor(async () => {
        const { progress } = await peer.dailyProgress('math1')
        return progress?.percent === previousPercent && progress.modelState === 'receiving'
      })
      service.store.transaction = transaction
      assert.equal(writes, 0, '跨实例同步进度无需抢占主库锁')
      const systemNow = Date.now
      try {
        Date.now = () => systemNow() + 3500
        const { progress } = await callDaily('dailyProgress')
        assert.equal(progress.modelState, 'waiting')
        assert.equal(progress.percent, previousPercent)
        assert.equal(progress.startedAt, startedAt, '接收模型输出和等待状态切换不重置阶段起点')
        assert(progress.elapsedMs >= 3500)
        assert.equal(progress.elapsedSeconds, Math.floor(progress.elapsedMs / 1000))
      } finally { Date.now = systemNow }
      mode = 'hold-solver'; gate = deferred(); started = deferred()
      writerGate.resolve()
      await started.promise
      const { startedAt: solverStart, elapsedMs: solverMs, ...solver } = (await callDaily('dailyProgress')).progress
      assert(solverStart > startedAt && solverMs >= 0 && solverMs < 1000)
      assert.deepEqual(solver, { percent: 45, label: '正在独立解题', elapsedSeconds: 0, modelState: 'waiting' })
      assert.equal(Object.keys((await service.data()).daily).length, 0, '同一次出题尚未完成时，短请求已读到不同阶段')
      await service.store.update((draft) => { draft.settings.activeSubject = 'math1' })
      await waitFor(async () => (await peer.dailyProgress('math1')).progress?.label === '正在独立解题')
      mode = 'ok'; gate.resolve()
      const [published, shared] = await Promise.all([background, joined])
      assert(published.created)
      assert.equal(shared.question.id, published.question.id)
      assert.equal(shared.created, false)
      assert.equal(shared.completed, true)
      assert.equal(modelCalls - before, 4, '两个独立服务共享同一轮的四次模型调用')
      assert.equal(await service.store.readRaw(staleFile), null)
      assert.equal((await callDaily('dailyProgress')).progress.percent, 100)
      unregister()
      assert.equal((await reopened.bootstrap()).failures.math1,undefined)
    }
    if(kind==='revise')assert((await service.revise({qid:'q'})).question.pendingRevision)
    if(kind==='followup')await service.followup({qid:'q',message:'解释',clientMessageId:'cancel'})
    cancelledModel.resolve();await new Promise(r=>setImmediate(r))
    if(kind==='daily')assert.equal(Object.keys((await service.data()).questions).length,2,'取消后的旧模型输出不能发布第二题')
  }
  const midnight = new DailyQuestionService(ctx)
  midnight.store = new Store(join(root, 'midnight'))
  await midnight.saveSettings({ subjects: ['math1'], subjectSource: { math1: 'online' } })
  const SystemDate = Date
  let hour = 23, day = 7
  globalThis.Date = class extends SystemDate {
    constructor(...args) { super(...(args.length ? args : [2026, 11, day, hour, 59])) }
  }
  try {
    gate = deferred(); started = deferred(); mode = 'hold-solver'
    const old = midnight.ensureDaily('math1', { manual: true })
    await started.promise
    day = 8; hour = 0; mode = 'ok'; gate.resolve()
    assert.equal((await old).status, 'date-changed')
    const after = await midnight.data()
    assert.deepEqual(Object.keys(after.daily), [])
    assert.deepEqual(Object.keys(after.questions), [])
    assert.deepEqual(Object.keys(after.failures), [])
    assert.equal((await midnight.ensureDaily('math1', { manual: true })).question.assignedDate, '2026-12-08')
  } finally {
    globalThis.Date = SystemDate
    midnight.dispose()
  }
  mode='hang';gate=deferred();started=deferred()
  const stopped=assert.rejects(service.followup({qid:'q',message:'卸载',clientMessageId:'dispose'}),/插件已停止/)
  await started.promise;service.dispose();await stopped;gate.resolve()
  console.log('ok   任务超时与取消：忽略信号的模型、出题/修订/追问总时限、释放占用、重试和卸载终止')
} finally {peer.dispose();service.dispose();await rm(root,{recursive:true,force:true})}
