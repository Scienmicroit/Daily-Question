import { settingSwitch } from './common.js'
import { motionDefaults } from './motion-policy.js'
import { numeric } from './numeric.js'

export function createMotionSettings(React, window, useMediaQuery, { Modal, Btn }) {
  const { createElement: h, useRef, useLayoutEffect } = React
  return function MotionSettings({ value, onChange }) {
    const system = useMediaQuery('(prefers-reduced-motion: reduce)')
    const reduced = system || value.reduced
    const fill = useRef(null)
    const pointer = useRef(null)
    const dragging = useRef(false)
    const change = (key, next) => onChange({ ...value, [key]: next })
    const toggle = (key, label) => settingSwitch(h, label, value[key], next => change(key, next))

    // MOT-005. Sample the visible width before interrupting a click or key step.
    // The thumb sits on the end of the fill, so the two never drift apart.
    useLayoutEffect(() => {
      const bar = fill.current
      const target = (value.speed - .5) / 1.5 * 100 + '%'
      if (!reduced && bar.style.width === target) return
      const from = bar.style.width && window.getComputedStyle(bar).width
      for (const effect of bar.getAnimations()) effect.cancel()
      bar.style.width = target
      if (from && !reduced && !dragging.current && from !== window.getComputedStyle(bar).width) {
        bar.animate([{ width: from }, { width: bar.style.width }],
          { duration: 300, easing: 'cubic-bezier(.2,.75,.25,1)' })
      }
    }, [value.speed, reduced])

    function release() {
      pointer.current = null
      dragging.current = false
    }
    const speed = value.speed.toFixed(2)
    return h(Modal, { embedded: true, title: '动效',
      headerActions: h(Btn, { variant: 'ghost', small: true, onClick: () => onChange(motionDefaults) }, '恢复默认') },
    h('div', { className: 'kd-motion-options' },
      h('div', { className: 'kd-motion-group' },
        settingSwitch(h, '减少动效', reduced, next => change('reduced', next), system),
        h('div', { className: 'kd-motion-hint' }, system
          ? '系统已开启减少动效。关闭系统选项后，将恢复本页偏好。'
          : '开启后，卡片、菜单和数字直接切换，保留下方设置。')),
      h('div', { className: 'kd-motion-groups' },
        h('div', { className: 'kd-motion-group' }, toggle('cardOpen', '卡片展开'), toggle('cardClose', '卡片收回')),
        h('div', { className: 'kd-motion-group' }, toggle('menuOpen', '下拉菜单展开'), toggle('menuClose', '下拉菜单收回'))),
      h('div', { className: 'kd-motion-group' },
        h('div', { className: 'kd-motion-line' }, '动效速度',
          h('span', { className: 'kd-motion-value', 'aria-hidden': true }, numeric(h, speed, 0, false, dragging.current), '×')),
        h('div', { className: 'kd-speed' },
          h('input', {
            type: 'range', min: .5, max: 2, step: .05, value: value.speed, 'aria-label': '动效速度', 'aria-valuetext': speed + ' 倍',
            onPointerDown: event => {
              if (!event.isPrimary || event.button !== 0) return
              event.currentTarget.setPointerCapture(event.pointerId)
              pointer.current = event.clientX
            },
            onPointerMove: event => {
              if (!event.isPrimary || pointer.current == null || dragging.current || Math.abs(event.clientX - pointer.current) < 2) return
              dragging.current = true
              for (const effect of fill.current.getAnimations()) effect.cancel()
            },
            onLostPointerCapture: release, onPointerUp: release, onPointerCancel: release,
            onChange: event => change('speed', event.target.valueAsNumber),
          }),
          h('div', { className: 'kd-speed-rail' }, h('div', { className: 'kd-speed-fill', ref: fill }))),
        h('div', { className: 'kd-motion-line kd-motion-hint' }, h('span', null, '0.5×'), h('span', null, '2×')),
        h('div', { className: 'kd-motion-hint' }, '仅调整卡片和下拉菜单的开合速度，1× 为默认速度。'))))
  }
}
