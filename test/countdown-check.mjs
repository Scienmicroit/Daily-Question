import assert from 'node:assert/strict'
import { computeCountdown, OFFICIAL_EXAM_DATES } from '../lib/exam-dates.js'
import { examStart, clockParts, loadClock, saveClock } from '../ui/countdown.js'

const official = computeCountdown(2027, OFFICIAL_EXAM_DATES[2027], '2026-12-12')
const at = Date.parse('2026-12-19T00:30:00Z')
assert.deepEqual(examStart(official), { at, time: '08:30', estimated: false })
assert.deepEqual(examStart({ ...official, schedule: ['12月20日 7:00', '12月19日 13:00', '12月19日 9：15'] }),
  { at: Date.parse('2026-12-19T01:15:00Z'), time: '09:15', estimated: false })
assert.deepEqual(examStart({ ...official, schedule: [] }), { at, time: '08:30', estimated: true })
assert.equal(examStart({ ...official, approx: true }).estimated, true)
for (const input of [undefined, {}, { targetDate: '2027-02-29' }, { ...official, days: -1 }, { ...official, expired: true }]) {
  assert.equal(examStart(input), null)
}

assert.deepEqual(clockParts(at, at - 86400000 * 1000), ['1000', '00', '00', '00'])
assert.deepEqual(clockParts(at, at - 86400000), ['001', '00', '00', '00'])
assert.deepEqual(clockParts(at, at - 86399000), ['000', '23', '59', '59'])
assert.deepEqual(clockParts(at, at - 60000), ['000', '00', '01', '00'])
assert.deepEqual(clockParts(at, at - 1), ['000', '00', '00', '01'])
assert.deepEqual(clockParts(at, at), ['000', '00', '00', '00'])
assert.deepEqual(clockParts(at, at + 1000), ['000', '00', '00', '00'])

const defaults = { enabled: true, mode: 'segments', scroll: 'none' }
const window = { localStorage: { getItem(key) { return this[key] }, setItem(key, value) { this[key] = value } } }
assert.deepEqual(loadClock(window), defaults)
saveClock(window, { mode: 'invalid', enabled: 'false', scroll: 'other' })
assert.deepEqual(loadClock(window), defaults)
const prefs = { enabled: false, mode: 'plain', scroll: 'down' }
saveClock(window, { enabled: false, mode: 'roll', direction: 'down' })
assert.deepEqual(loadClock(window), prefs)
saveClock(window, { enabled: false, mode: 'roll', direction: 'up' })
assert.deepEqual(loadClock(window), prefs)
saveClock(window, { ...prefs, scroll: 'up' })
assert.deepEqual(loadClock(window), prefs)
saveClock(window, { ...prefs, scroll: 'none' })
assert.deepEqual(loadClock(window), { ...prefs, scroll: 'none' })
saveClock(window, { enabled: true, mode: 'plain', direction: 'up' })
assert.deepEqual(loadClock(window), { ...defaults, mode: 'plain' })
saveClock(window, prefs)
assert.deepEqual(loadClock(window), prefs)
const blocked = { get localStorage() { throw new Error('blocked') } }
saveClock(blocked, prefs)
assert.deepEqual(loadClock(blocked), defaults)
