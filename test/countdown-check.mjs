import { loadMotion, motionDefaults, saveMotion } from '../ui/motion-policy.js'
import { snapIndex } from '../ui/motion-settings.js'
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

for (const [seconds, expected] of [
  [1000 * 86400, ['1000', '00', '00', '00']],
  [12 * 86400, ['12', '00', '00', '00']],
  [2 * 86400 + 13 * 3600 + 7 * 60 + 24, ['2', '13', '07', '24']],
  [86400, ['1', '00', '00', '00']],
  [86399, ['23', '59', '59']],
  [3607, ['01', '00', '07']],
  [3600, ['01', '00', '00']],
  [3599, ['59', '59']],
  [60, ['01', '00']],
  [59, ['59']],
  [.001, ['01']],
  [0, ['00']],
  [-1, ['00']],
]) assert.deepEqual(clockParts(at, at - seconds * 1000), expected)

const defaults = { enabled: true, mode: 'segments' }
const window = { localStorage: { getItem(key) { return this[key] }, setItem(key, value) { this[key] = value } } }
assert.deepEqual(loadClock(window), defaults)
saveClock(window, { mode: 'invalid', enabled: 'false', scroll: 'other' })
assert.deepEqual(loadClock(window), defaults)
const prefs = { enabled: false, mode: 'plain' }
saveClock(window, { enabled: false, mode: 'roll', direction: 'down' })
assert.deepEqual(loadClock(window), prefs)
saveClock(window, { enabled: false, mode: 'roll', direction: 'up' })
assert.deepEqual(loadClock(window), prefs)
saveClock(window, { ...prefs, scroll: 'up' })
assert.deepEqual(loadClock(window), prefs)
saveClock(window, { ...prefs, scroll: 'none' })
assert.deepEqual(loadClock(window), prefs, '旧倒计时开关不再覆盖全局数字动效')
saveClock(window, { enabled: true, mode: 'plain', direction: 'up' })
assert.deepEqual(loadClock(window), { ...defaults, mode: 'plain' })
saveClock(window, prefs)
assert.deepEqual(loadClock(window), prefs)
const blocked = { get localStorage() { throw new Error('blocked') } }
saveClock(blocked, prefs)
assert.deepEqual(loadClock(blocked), defaults)

assert.deepEqual(loadMotion(window), motionDefaults)
saveMotion(window, { ...motionDefaults, reduced: true, numbers: false, speed: 1.35 })
assert.deepEqual(loadMotion(window), { ...motionDefaults, reduced: true, numbers: false, speed: 1.35 })
saveMotion(window, { speed: 2, menuClose: false })
assert.deepEqual(loadMotion(window), { ...motionDefaults, speed: 2, menuClose: false })
assert.deepEqual(loadMotion(blocked), motionDefaults)
assert.equal(snapIndex(10, 10.69), 10)
assert.equal(snapIndex(10, 10.7), 11)
assert.equal(snapIndex(11, 10.31), 11)
assert.equal(snapIndex(11, 10.3), 10)
assert.equal(snapIndex(10, 28.75), 29)
assert.equal(snapIndex(29, 3.6), 4)
assert.equal(snapIndex(10, 99), 30)
assert.equal(snapIndex(10, -1), 0)
