import { settingSwitch } from './common.js'
import { motionDefaults } from './motion-policy.js'
import { numeric } from './numeric.js'

const count = 30
const stops = Array.from({ length: count + 1 }, (_, i) => .5 + i / 20)
const indexOfSpeed = speed => Math.round((speed - .5) * 20)

// MOT-005. Each newly selected stop becomes the origin of the next threshold.
export function snapIndex(index, position) {
  while (index < count && position >= index + .7) index++
  while (index > 0 && position <= index - .7) index--
  return index
}

export function createMotionSettings(React, window, useMediaQuery, { Modal, Btn }) {
  const { createElement: h, useRef, useLayoutEffect } = React

  function SpeedSlider({ speed, onChange }) {
    const fill = useRef(null)
    const pointer = useRef(null)
    const index = indexOfSpeed(speed)
    const snap = useRef(false)

    useLayoutEffect(() => {
      const bar = fill.current
      const target = index / count * 100 + '%'
      const from = bar.style.width && window.getComputedStyle(bar).width
      for (const effect of bar.getAnimations()) effect.cancel()
      bar.style.width = target
      if (from && from !== window.getComputedStyle(bar).width) {
        bar.animate([{ width: from }, { width: target }], snap.current
          ? { duration: 100, easing: 'cubic-bezier(.12,.9,.22,1)' }
          : { duration: 300, easing: 'cubic-bezier(.2,.75,.25,1)' })
      }
      snap.current = false
    }, [index])

    // Use the raw pointer coordinate, before the native range rounds to a step.
    function position(event) {
      const box = event.currentTarget.getBoundingClientRect()
      return Math.max(0, Math.min(count, (event.clientX - box.left - 10) * count / Math.max(1, box.width - 20)))
    }
    function press(event) {
      if (!event.isPrimary || event.button !== 0) return
      event.preventDefault()
      const input = event.currentTarget
      input.focus({ preventScroll: true })
      input.setPointerCapture(event.pointerId)
      input.dataset.pressed = ''
      const next = Math.round(position(event))
      pointer.current = { id: event.pointerId, index: next }
      if (next !== index) onChange(stops[next])
    }
    function drag(event) {
      const current = pointer.current
      if (!current || current.id !== event.pointerId) return
      const next = snapIndex(current.index, position(event))
      if (next === current.index) return
      current.index = next
      snap.current = true
      onChange(stops[next])
    }
    function release(event) {
      if (pointer.current?.id !== event.pointerId) return
      delete event.currentTarget.dataset.pressed
      pointer.current = null
    }
    const text = speed.toFixed(2)
    return h('div', { className: 'kd-motion-group' },
      h('div', { className: 'kd-motion-line' }, '动效速度',
        h('span', { className: 'kd-motion-value', 'aria-hidden': true }, numeric(h, text), '×')),
      h('div', { className: 'kd-speed' },
        h('input', {
          type: 'range', min: .5, max: 2, step: .05, value: speed, 'aria-label': '动效速度', 'aria-valuetext': text + ' 倍',
          onPointerDown: press, onPointerMove: drag, onPointerUp: release, onPointerCancel: release, onLostPointerCapture: release,
          onChange: event => { if (!pointer.current) onChange(event.target.valueAsNumber) },
        }),
        h('div', { className: 'kd-speed-rail' },
          h('div', { className: 'kd-speed-fill', ref: fill }),
          h('div', { className: 'kd-speed-ticks', 'aria-hidden': true },
            stops.map((n, i) => h('span', { key: i, 'data-selected': i === index ? '' : undefined },
              i % 10 === 0 ? h('span', null, n + '×') : null))))),
      h('div', { className: 'kd-motion-hint' }, '每档 0.05×，1× 为默认速度。倍率同时调整卡片、菜单、追问侧栏和数字滚动的速度。'))
  }

  return function MotionSettings({ value, onChange }) {
    const system = useMediaQuery('(prefers-reduced-motion: reduce)')
    const reduced = system || value.reduced
    const change = (key, next) => onChange({ ...value, [key]: next })
    const toggle = (key, label) => settingSwitch(h, label, value[key], next => change(key, next))

    return h(Modal, { embedded: true, title: '动效',
      headerActions: h(Btn, { variant: 'ghost', small: true, onClick: () => onChange(motionDefaults) }, '恢复默认') },
    h('div', { className: 'kd-motion-options' },
      h('div', { className: 'kd-motion-group' },
        settingSwitch(h, '减少动效', reduced, next => change('reduced', next), system),
        h('div', { className: 'kd-motion-hint' }, system
          ? '系统已开启减少动效。关闭系统选项后，将恢复本页偏好。'
          : reduced ? '已保留其他动效设置，关闭后恢复。' : '开启后，界面和数字直接切换，保留下方设置。')),
      !reduced && h(React.Fragment, null,
        h('div', { className: 'kd-motion-groups' },
          h('div', { className: 'kd-motion-group' }, toggle('cardOpen', '卡片展开'), toggle('cardClose', '卡片收回')),
          h('div', { className: 'kd-motion-group' }, toggle('menuOpen', '下拉菜单展开'), toggle('menuClose', '下拉菜单收回'))),
        h('div', { className: 'kd-motion-group' }, toggle('numbers', '数字滚动'),
          h('div', { className: 'kd-motion-hint' }, '适用于倒计时、进度、统计等全局数字变化。')),
        h(SpeedSlider, { speed: value.speed, onChange: speed => change('speed', speed) }))))
  }
}
