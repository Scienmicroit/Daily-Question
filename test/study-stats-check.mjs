import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DailyQuestionService } from '../lib/service.js'
import { Store } from '../lib/store.js'

const dir = await mkdtemp(join(tmpdir(), 'dq-study-stats-'))
const OriginalDate = Date
globalThis.Date = class extends OriginalDate {
  constructor(...args) { super(...(args.length ? args : [2026, 10, 17, 12])) }
}
try {
  const service = new DailyQuestionService({})
  service.store = new Store(dir)
  const empty = await service.studyStats()
  assert.equal(empty.days.length, 7)
  assert.equal(empty.totals.attempts, 0)
  assert.equal(empty.streak, 0)
  assert.equal(empty.longestStreak, 0)
  assert.equal(empty.ranges.month.length, 31)
  assert.equal(empty.ranges.halfYear.length, 7)
  assert.equal(empty.ranges.year.length, 13)
  assert.deepEqual(empty.subjects, [])

  await service.store.update((draft) => {
    draft.settings.subjects = ['math1', 'math3']
    draft.questions = {
      a: { id: 'a', subjectId: 'math1', favoriteAt: '2026-11-16' },
      b: { id: 'b', subjectId: 'math2', wrongBookRemoved: true },
      c: { id: 'c', subjectId: 'math1' },
    }
    draft.attempts = [
      { questionId: 'b', practiceDate: '2026-11-01', result: 'wrong' },
      { questionId: 'a', practiceDate: '2026-11-15', result: 'correct' },
      { questionId: 'a', practiceDate: '2026-11-16', result: 'wrong' },
      { questionId: 'b', at: new OriginalDate(2026, 10, 16, 12).toISOString(), result: 'pending' },
      { questionId: 'removed', practiceDate: '2026-11-17', result: 'correct' },
    ]
  })
  const result = await service.studyStats()
  assert.deepEqual(result.totals, { attempts: 4, correct: 1, wrong: 2, pending: 1,
    attempted: 2, favorite: 1, wrongBook: 1, review: 1 })
  assert.equal(result.streak, 2, '今天尚未作答时，从昨天计算连续练习')
  assert.deepEqual(result.days.at(-2), { date: '2026-11-16', attempts: 2, correct: 0, wrong: 1, pending: 1 })
  assert.deepEqual(result.subjects.map((row) => [row.id, row.enabled, row.attempted, row.all, row.attempts]),
    [['math1', true, 1, 2, 2], ['math3', true, 0, 0, 0], ['math2', false, 1, 1, 2]])

  await service.store.update((draft) => {
    const dates = ['2025-10-28', '2025-10-29', '2025-10-30', '2025-10-31',
      '2025-11-17', '2025-11-18', '2026-05-17', '2026-05-18', '2026-10-17', '2026-10-18', '2026-11-18']
    draft.attempts.push(...dates.map((practiceDate) => ({ questionId: 'b', practiceDate, result: 'correct' })))
  })
  const historical = await service.studyStats()
  assert.equal(historical.longestStreak, 4, '历史最高纪录包含一年以前的作答，重复日只算一天')
  assert.equal(historical.streak, 2, '历史最高纪录和当前连续天数独立计算')
  assert.deepEqual(historical.ranges.month[0], { date: '2026-10-18', attempts: 1, correct: 1, wrong: 0, pending: 0 })
  assert.deepEqual(historical.ranges.halfYear[0],
    { date: '2026-05-18', endDate: '2026-05-31', attempts: 1, correct: 1, wrong: 0, pending: 0 })
  assert.deepEqual(historical.ranges.year[0],
    { date: '2025-11-18', endDate: '2025-11-30', attempts: 1, correct: 1, wrong: 0, pending: 0 })
  assert.deepEqual(historical.ranges.year.at(-1),
    { date: '2026-11-01', endDate: '2026-11-17', attempts: 4, correct: 1, wrong: 2, pending: 1 })
} finally {
  globalThis.Date = OriginalDate
  await rm(dir, { recursive: true, force: true })
}
