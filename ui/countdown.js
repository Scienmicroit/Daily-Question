import { updateDigits } from './numeric.js'
import { settingSwitch } from './common.js'

const STORAGE = 'daily-question.countdown.v1'
const MODES = [['segments', '七段数显'], ['plain', '普通数显']]
const UNITS = ['天', '时', '分', '秒']

export function loadClock(window) {
  let saved
  try { saved = JSON.parse(window.localStorage.getItem(STORAGE)) } catch { /* Storage may be disabled. */ }
  if (saved?.mode === 'roll') return {
    enabled: saved.enabled !== false, mode: 'plain',
  }
  return {
    enabled: saved?.enabled !== false,
    mode: MODES.some(([id]) => id === saved?.mode) ? saved.mode : 'segments',
  }
}

export function saveClock(window, preferences) {
  try { window.localStorage.setItem(STORAGE, JSON.stringify(preferences)) } catch { /* Keep the session preference. */ }
}

// Exam schedules are in Beijing time, even when the browser is in a different zone.
export function examStart(countdown) {
  if (!countdown || countdown.expired || countdown.days < 0) return null
  const date = countdown.targetDate
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const day = Date.parse(date + 'T00:00:00Z')
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== date) return null
  const starts = []
  for (const line of countdown.schedule || []) {
    const match = /^(\d{1,2})月(\d{1,2})日\s*([01]?\d|2[0-3])[:：]([0-5]\d)/.exec(line)
    if (match && +match[1] === +date.slice(5, 7) && +match[2] === +date.slice(8)) {
      starts.push(match[3].padStart(2, '0') + ':' + match[4])
    }
  }
  const time = starts.sort()[0] || '08:30'
  return {
    at: Date.parse(date + 'T' + time + ':00+08:00'), time,
    estimated: countdown.status !== 'official' && Boolean(countdown.approx),
    assumedTime: !starts.length,
  }
}

export function clockParts(at, now) {
  const total = Math.max(0, Math.ceil((at - now) / 1000))
  const parts = [Math.floor(total / 86400), Math.floor(total / 3600) % 24, Math.floor(total / 60) % 60, total % 60]
  // Only trim leading empty units. Seconds remain visible at the deadline.
  const first = parts.findIndex((value, i) => value > 0 || i === parts.length - 1)
  return parts.map((value, i) => i === 0 ? String(value) : String(value).padStart(2, '0')).slice(first)
}

// Conventional a–g order, clockwise from the top with the middle bar last.
const SEGMENTS = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg']
const BARS = ['M3 2H17', 'M18 3V17', 'M18 19V33', 'M17 34H3', 'M2 33V19', 'M2 17V3', 'M3 18H17']

export function createClockSettings(React) {
  const h = React.createElement
  return function ClockSettings({ preferences = {}, onChange }) {
    const { enabled = true, mode = 'segments' } = preferences
    return h('section', { className: 'kd-exam-card kd-manage-card kd-clock-settings', 'aria-label': '实时倒计时' },
      settingSwitch(h, '显示实时倒计时', enabled, value => onChange({ enabled: value })),
      enabled ? h('div', { className: 'kd-clock-controls' },
        h('div', { className: 'kd-clock-modes', role: 'group', 'aria-label': '倒计时显示方式' },
          MODES.map(([id, label]) => h('button', {
            key: id, type: 'button', 'aria-pressed': mode === id, onClick: () => onChange({ mode: id }),
          }, label)))) : null,
      h('p', { className: 'kd-meta' }, enabled
        ? '首页倒计时精确到秒。未公布具体场次时，暂按北京时间 08:30 开考估算。'
        : '首页仍显示目标日期和剩余天数。'))
  }
}

// Recreate the outgoing seven-segment glyph with the same geometry as the live one.
function drawSegmentGhost(face, live, digit) {
  const svg = live.firstElementChild.cloneNode(true)
  Array.from(svg.children).forEach((path, i) => {
    path.setAttribute('opacity', SEGMENTS[digit].includes('abcdefg'[i]) ? 1 : .065)
  })
  face.append(svg)
}

export function createExamClock(React, window, useMediaQuery) {
  const { createElement: h, useEffect, useLayoutEffect, useRef, useState } = React

  function Digital({ digit }) {
    return h('svg', { viewBox: '0 0 20 36', fill: 'none', stroke: 'currentColor', strokeWidth: 2.8 },
      BARS.map((d, i) => h('path', { key: i, d, opacity: SEGMENTS[digit].includes('abcdefg'[i]) ? 1 : .065 })))
  }

  return function ExamClock({ target, preferences, reduced }) {
    const { mode } = preferences
    const reduce = useMediaQuery('(prefers-reduced-motion: reduce)')
    const [now, setNow] = useState(Date.now)
    useEffect(() => {
      let timer
      const tick = () => {
        window.clearTimeout(timer)
        if (window.document.hidden) return
        const time = Date.now()
        setNow(time)
        if (time < target.at) timer = window.setTimeout(tick, 1000 - time % 1000)
      }
      tick()
      window.document.addEventListener('visibilitychange', tick)
      window.addEventListener('focus', tick)
      return () => {
        window.clearTimeout(timer)
        window.document.removeEventListener('visibilitychange', tick)
        window.removeEventListener('focus', tick)
      }
    }, [target.at])

    const values = clockParts(target.at, now)
    const units = UNITS.slice(-values.length)
    const rolling = !reduce && !reduced
    const face = useRef(null)
    const digits = values.join('')
    useLayoutEffect(() => {
      if (rolling) updateDigits(face.current, digits, undefined, mode === 'segments' ? drawSegmentGhost : undefined)
    }, [digits, rolling, mode])
    const hint = (target.estimated ? '预计' : '') + '初试首场 · 北京时间 ' + target.time + (target.assumedTime ? '（暂定）' : '')
    return h('section', { className: 'kd-clock', 'aria-label': '初试实时倒计时' },
      h('div', { key: mode + rolling, ref: face, className: 'kd-clock-face', role: 'timer', title: hint, 'aria-live': 'off',
        'aria-label': hint + '，剩余' + values.map((v, i) => Number(v) + units[i]).join('') },
      values.map((value, i) => h(React.Fragment, { key: units[i] },
        i ? h('span', { className: 'kd-clock-colon', 'aria-hidden': true }) : null,
        h('span', { className: 'kd-clock-part', 'aria-hidden': true },
          h('span', { className: 'kd-clock-digits', 'data-field': units[i] },
            !i && target.estimated ? h('span', { className: 'kd-clock-approx' }, '约') : null,
            ...Array.from(value, (digit, index) => h('span', { className: 'kd-clock-digit', key: value.length - index,
              'data-place': rolling ? index : undefined },
              rolling ? h('span', { className: 'kd-clock-old' }) : null,
              h('span', { 'data-digit': digit }, mode === 'segments' ? h(Digital, { digit }) : digit)))),
          h('span', { className: 'kd-clock-unit' }, units[i]))))))
  }
}
