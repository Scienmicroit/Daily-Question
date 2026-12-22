import assert from 'node:assert/strict'
import { mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DailyQuestionService } from '../lib/service.js'
import { registerRoutes } from '../lib/routes.js'
import { Store } from '../lib/store.js'

const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}
const root=await mkdtemp(join(tmpdir(),'dq-followup-check-'))
let calls=0,gate,started,fail=false
const prompts = []
const reply = '这是独立的测试回复'
const suggestions = ['这个结论可否用反证法证明？', '如果换一个条件，还能沿用这个方法吗？']
let modelText = reply + '\n<<<追问建议>>>\n' + JSON.stringify({ suggestions })
let streamedChunks, afterFirstDelta
const ctx={get(name){return name==='agentDefaultModel'?{currentSelection:()=>({provider:'test',model:'test'})}:name==='llm'?{
  async *stream({ messages }) {
    calls++
    prompts.push(messages[0].content[0].text)
    started?.resolve()
    if (gate) await gate.promise
    if (fail) throw new Error('模拟断网')
    if (streamedChunks) {
      yield { type: 'reasoning-delta', text: '不应显示的推理' }
      yield { type: 'text-delta', text: streamedChunks[0] }
      await afterFirstDelta.promise
      for (const text of streamedChunks.slice(1)) yield { type: 'text-delta', text }
    } else yield { type: 'text-delta', text: modelText }
  },
}:undefined}}
const service=new DailyQuestionService(ctx);service.store=new Store(root)
const args={qid:'q',message:'请解释这道题',clientMessageId:'message'}
try {
  await service.store.update(d=>{
    d.questions.q={id:'q',stem:'测试题干',options:[],currentAnswer:{answer:'答案',explanation:'解析'}}
    d.threads.q={messages:[{id:'interrupted',role:'user',text:'重启中断的提问',status:'pending'}]}
  })
  await service.init()
  assert.equal((await service.getQuestion({qid:'q'})).thread.messages[0].status,'failed','重启遗留任务显示为可重试')
  const response = await service.followup({...args,clientMessageId:'interrupted'})
  assert.equal(calls,1);assert.equal((await service.data()).threads.q.messages.length,2)
  assert.equal(response.thread.messages[1].text, reply)
  assert.equal(response.thread.suggestions.length, 3)
  assert.deepEqual(response.thread.suggestions.slice(0, 2), suggestions)
  assert.deepEqual((await service.getQuestion({ qid: 'q' })).thread.suggestions, response.thread.suggestions)
  assert.deepEqual((await service.clearThread({qid:'q'})).thread.suggestions, [])
  gate=deferred();started=deferred()
  const first=service.followup(args),second=service.followup(args)
  await started.promise;assert.equal(calls,2,'同一消息并发只调用一次模型')
  const another = new DailyQuestionService(ctx)
  another.store = new Store(root)
  await another.init()
  assert.equal((await another.getQuestion({ qid: 'q' })).thread.messages[0].status, 'pending', '另一实例启动不改动进行中的追问')
  another.dispose()
  gate.resolve();await Promise.all([first,second])
  assert.equal((await service.data()).threads.q.messages.filter(m=>m.role==='assistant').length,1)
  assert((await service.followup(args)).duplicated);assert.equal(calls,2)

  await service.clearThread({qid:'q'});gate=deferred();started=deferred()
  const late=service.followup({...args,clientMessageId:'late'}).then(()=>false,()=>true)
  await started.promise;await service.clearThread({qid:'q'});gate.resolve()
  assert(await late,'清空后迟到回复必须失效')
  assert.deepEqual((await service.data()).threads.q.messages,[])
  assert.equal(service.inflightFollowups.size,0)

  const persist = service.store.persist.bind(service.store)
  let writes = 0
  service.store.persist = (...args) => { writes++; return persist(...args) }
  gate=null;fail=true
  await assert.rejects(service.followup(args),/模拟断网/)
  assert.equal((await service.data()).threads.q.messages[0].status,'failed')
  assert.equal(writes, 2, '失败只保存待回复、失败两个状态')
  writes = 0
  fail=false;await service.followup(args)
  assert.equal(writes, 2, '重试只保存待回复、成功两个状态')
  service.store.persist = persist
  const messages=(await service.data()).threads.q.messages
  assert.equal(messages.length,2);assert.equal(messages[0].status,'sent')
  modelText = '### 选用定理\n这是下一轮回复。\n<<<追问建议>>>\n{'
  const next = await service.followup({ ...args, message: suggestions[0], clientMessageId: 'suggested' })
  assert(next.thread.messages.at(-1).text.endsWith('这是下一轮回复。'))
  assert.equal(next.thread.suggestions.length, 3)
  assert(next.thread.suggestions[0].includes('选用定理'))
  assert(prompts.at(-1).includes(`【老师】${reply}`))
  assert(prompts.at(-1).includes(`【学生】${args.message}`))
  assert(!prompts.at(-1).includes(suggestions[1]))
  gate = started = null
  await service.clearThread({ qid: 'q' })
  let followupRpc
  const unregister = registerRoutes({ fetch: { register(route) {
    if (route.path === '/api/daily-question/rpc') followupRpc = route.fetch
    return () => {}
  } } }, service, {})
  for (const [op, params, expected] of [
    ['followup', { qid: 'q', message: '' }, 400],
    ['ensureDaily', { subjectId: 'unknown' }, 404],
    ['commitBank', { importId: 'expired' }, 409],
    ['commitStudyImport', { importId: 'expired' }, 409],
    ['getQuestion', { qid: 'missing' }, 404],
    ['importBank', { kind: 'md', mode: 'local', text: '' }, 400],
  ]) {
    const response = await followupRpc(new Request('http://localhost/api/daily-question/rpc', {
      method: 'POST', body: JSON.stringify({ op, args: params }),
    }))
    assert.equal(response.status, expected, op)
    assert.equal((await response.json()).ok, false)
  }
  const openStream = async (clientMessageId) => {
    const response = await followupRpc(new Request('http://localhost/api/daily-question/rpc', {
      method: 'POST',
      headers: { accept: 'application/x-ndjson' },
      body: JSON.stringify({ op: 'followup', args: { ...args, clientMessageId } }),
    }))
    assert.match(response.headers.get('content-type'), /application\/x-ndjson/)
    return response.body.getReader()
  }
  const readEvent = async (reader) => {
    const { done, value } = await reader.read()
    return done ? null : JSON.parse(new TextDecoder().decode(value))
  }
  streamedChunks = ['先看条件。', '\n\n然后代入公式。\n\n  <<', '<追问', '建议>>>\n' + JSON.stringify({ suggestions })]
  afterFirstDelta = deferred()
  const reader = await openStream('stream')
  try {
    assert.deepEqual(await readEvent(reader), { type: 'delta', text: '先看条件。' })
    assert.equal((await service.getQuestion({ qid: 'q' })).thread.messages.length, 1, '模型未结束时只保存用户问题')
  } finally {
    afterFirstDelta.resolve()
  }
  assert.deepEqual(await readEvent(reader), { type: 'delta', text: '\n\n然后代入公式。' })
  const finished = await readEvent(reader)
  assert.equal(finished.type, 'result', '分片中的建议标记和 JSON 不进入正文流')
  assert.equal(finished.result.thread.messages.at(-1).text, '先看条件。\n\n然后代入公式。')
  assert.deepEqual(finished.result.thread.suggestions.slice(0, 2), suggestions)
  assert.equal(await readEvent(reader), null)

  afterFirstDelta = deferred()
  const cancelled = await openStream('cancel-stream')
  try {
    assert.equal((await readEvent(cancelled)).type, 'delta')
    await service.cancelTask({ kind: 'followup', qid: 'q', clientMessageId: 'cancel-stream' })
    assert.equal((await readEvent(cancelled)).type, 'error')
    assert.equal(await readEvent(cancelled), null)
    const after = (await service.getQuestion({ qid: 'q' })).thread.messages
    assert.equal(after.at(-1).status, 'failed')
    assert.equal(after.filter((item) => item.role === 'assistant').length, 1, '取消后不保存半截回复')
  } finally {
    afterFirstDelta.resolve()
    await unregister()
  }
  streamedChunks = null
  await service.clearThread({ qid: 'q' })
  await service.store.update((data) => {
    data.questions.q.currentAnswer = { versionId: 'current', answer: '现行参考答案' }
    data.questions.q.answerVersions = [{ versionId: 'archived', answer: '历史参考答案' }]
    data.attempts.push({ id: 'old-attempt', questionId: 'q', answerVersionId: 'archived' })
    data.attempts.push({ id: 'new-attempt', questionId: 'q', answerVersionId: 'current' })
    data.threads.q.messages = [
      { id: 'sent', role: 'user', text: '同一版本已发送', status: 'sent', answerVersionId: 'archived' },
      { id: 'pending', role: 'user', text: '不应包含尚未发送', status: 'pending', answerVersionId: 'archived' },
      { id: 'failed', role: 'user', text: '不应包含发送失败', status: 'failed', answerVersionId: 'archived' },
      { id: 'different', role: 'user', text: '不应包含其他版本', status: 'sent', answerVersionId: 'current' },
    ]
  })
  const historical = { ...args, clientMessageId: 'historical', attemptId: 'old-attempt' }
  fail = true
  await assert.rejects(service.followup(historical), /模拟断网/)
  fail = false
  const retried = await service.followup({ ...historical, attemptId: 'new-attempt' })
  assert.match(prompts.at(-1), /历史参考答案/)
  assert.match(prompts.at(-1), /同一版本已发送/)
  assert.doesNotMatch(prompts.at(-1), /现行参考答案|不应包含/)
  assert.equal(retried.thread.messages.at(-1).answerVersionId, 'archived')
  await assert.rejects(service.followup({ ...args, clientMessageId: 'unknown', attemptId: 'unknown' }), /作答不存在/)
  console.log('ok   追问模型正文通过 HTTP 增量输出，隐藏推理和分片的建议标记，取消后不保存半截回复')
  console.log('ok   后续建议随回复生成并持久化，清空后丢弃，建议格式异常时保留正文')
  console.log('ok   追问生命周期：重启恢复、并发去重、成功幂等、失败重试及清空后迟到回复丢弃')
} finally {await rm(root,{recursive:true,force:true})}
