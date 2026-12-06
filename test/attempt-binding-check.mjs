import assert from 'node:assert/strict'
import { mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DailyQuestionService } from '../lib/service.js'
import { Store } from '../lib/store.js'

const root=await mkdtemp(join(tmpdir(),'dq-attempt-binding-'))
const service=new DailyQuestionService({get:()=>undefined});service.store=new Store(root)
try {
  await service.store.update(d=>{for(const id of ['q','other'])d.questions[id]={id,type:'solution',stem:'测试题目',currentAnswer:{answer:'答案'}}})
  const a=await service.reveal({qid:'q',mode:'done',attemptId:'tab-a'})
  const b=await service.reveal({qid:'q',mode:'done',attemptId:'tab-b'})
  assert.equal(a.question.lastAttempt.id,'tab-a');assert.equal(b.question.lastAttempt.id,'tab-b')
  const result=await service.judge({qid:'q',attemptId:'tab-a',verdict:'correct'})
  assert.equal(result.question.lastAttempt.id,'tab-a');assert.equal(result.question.lastAttempt.result,'correct')
  assert.equal((await service.data()).attempts.find(a=>a.id==='tab-b').result,'pending')
  assert((await service.judge({qid:'q',attemptId:'tab-a',verdict:'correct'})).duplicated)
  for(const args of [{qid:'q',verdict:'wrong'},{qid:'q',attemptId:'tab-a',verdict:'wrong'},
    {qid:'other',attemptId:'tab-b',verdict:'correct'},{qid:'q',attemptId:'missing',verdict:'correct'}])await assert.rejects(service.judge(args))
  assert.equal((await service.judge({qid:'q',attemptId:'tab-b',verdict:'wrong'})).question.lastAttempt.id,'tab-b')
  await service.removeFromWrongBook({ qid: 'q' })
  assert.equal((await service.getQuestion({ qid: 'q' })).question.wrongEver, false)
  await service.reveal({ qid: 'q', mode: 'done', attemptId: 'tab-c' })
  const returned = (await service.judge({ qid: 'q', attemptId: 'tab-c', verdict: 'wrong' })).question
  assert.equal(returned.wrongEver, true)
  assert.equal(returned.attemptCount, 3)
  await service.store.update((draft) => {
    draft.questions.choice = { id: 'choice', type: 'single', stem: '测试选项提交',
      options: [{ key: 'A', text: '甲' }, { key: 'B', text: '乙' }], currentAnswer: { answer: 'A', answerKey: 'A' } }
    draft.questions.imported = { ...draft.questions.choice, id: 'imported',
      currentAnswer: { basis: 'imported', answer: 'B', answerKey: 'A' } }
  })
  const suspect = (await service.reveal({ qid: 'imported', choice: 'A' })).question
  assert.equal(suspect.lastAttempt.result, 'pending', '旧题库中原答案与识别字母冲突，禁止自动判分')
  assert.equal(suspect.answer.answerKey, '')
  const original = { qid: 'choice', choice: 'A', attemptId: 'lost-response' }
  await service.reveal({ ...original, optionOrder: 'BA', positionalLabels: true })
  await service.reveal({ ...original, choice: 'B', attemptId: 'other-tab' })
  assert((await service.reveal(original)).duplicated)
  await assert.rejects(service.reveal({ ...original, choice: 'B' }), { code: 'ATTEMPT_CONFLICT' })
  await assert.rejects(service.reveal({ ...original, mode: 'giveup' }), { code: 'ATTEMPT_CONFLICT' })
  const legacy = structuredClone(await service.data())
  const legacyAttempt = legacy.attempts.find((attempt) => attempt.id === original.attemptId)
  assert.equal(Object.hasOwn(legacyAttempt, 'optionOrder'), false)
  assert.equal(Object.hasOwn(legacyAttempt, 'positionalLabels'), false)
  Object.assign(legacyAttempt, { optionOrder: 'BA', positionalLabels: true })
  legacy.settings.shuffleOptions = true
  await service.store.restore(JSON.stringify(legacy))
  assert.equal(Object.hasOwn((await service.data()).settings, 'shuffleOptions'), false)
  const settings = (await service.saveSettings({ shuffleOptions: true })).settings
  assert.equal(Object.hasOwn(settings, 'shuffleOptions'), false)
  const readback = (await service.getQuestion(original)).question
  assert.equal(readback.lastAttempt.id, original.attemptId)
  assert.equal(readback.lastAttempt.choice, 'A')
  assert.equal(readback.options.map((option) => option.key).join(''), 'AB')
  assert.equal(Object.hasOwn(readback.lastAttempt, 'optionOrder'), false)
  assert.equal(Object.hasOwn(readback.lastAttempt, 'displayOrder'), false)
  assert.equal(Object.hasOwn(readback.attempts.find((attempt) => attempt.id === original.attemptId), 'displayOrder'), false)
  assert.equal(readback.lastAttempt.result, 'correct')
  assert.equal(readback.attemptCount, 2)
  assert.equal((await service.getQuestion({ ...original, attemptId: 'unknown' })).question.lastAttempt, null)
  const oldVersion = readback.answer.versionId
  await service.store.update((draft) => {
    const q = draft.questions.choice
    q.subjectId = 'math1'
    q.pendingRevision = { candidateId: 'replacement', answer: 'B', answerKey: 'B',
      explanation: '修订后的解析', verification: { status: 'passed' } }
    draft.attempts.push({ id: 'legacy-unknown', questionId: 'choice', at: '', result: 'correct', choice: 'A' })
  })
  await service.confirmRevision({ qid: 'choice', candidateId: 'replacement' })
  const old = (await service.getQuestion(original)).question
  assert.equal(old.lastAttempt.result, 'correct')
  assert.equal(old.answer.answerKey, 'A')
  assert.equal(old.answer.versionId, oldVersion)
  assert.equal(old.historicalAnswer, true)
  const unresolved = (await service.getQuestion({ qid: 'choice', attemptId: 'legacy-unknown' })).question
  assert.equal(unresolved.answer, null)
  assert.equal(unresolved.answerVersionUnknown, true)
  const current = (await service.reveal({ qid: 'choice', choice: 'B', attemptId: 'new-version' })).question
  assert.equal(current.lastAttempt.result, 'correct')
  assert.equal(current.answer.answerKey, 'B')
  assert.notEqual(current.answer.versionId, oldVersion)
  assert.equal((await service.reveal(original)).question.answer.versionId, oldVersion)
  console.log('ok   判分绑定作答ID：双标签隔离、自己的结果、幂等重试及拒绝缺ID/串题/改判')
} finally {await rm(root,{recursive:true,force:true})}
