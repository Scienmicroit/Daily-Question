import { move, sourceFor, stopMotion, visibleRect } from './motion.js'

// A top-layer popover would cover even a high-z-index trigger. Cut the real
// button out of the viewport layer so both paint and hit testing pass through.
function exposeButton(layer, box, radius) {
  const { left: x, top: y, width, height } = box
  if (!width || !height) {
    layer.style.clipPath = 'none'
    return
  }
  const right = x + width, bottom = y + height
  const r = Math.min(parseFloat(radius) || 0, width / 2, height / 2)
  const arc = `A${r} ${r} 0 0 1`
  const hole = [
    `M${x + r} ${y} H${right - r} ${arc} ${right} ${y + r}`,
    `V${bottom - r} ${arc} ${right - r} ${bottom}`,
    `H${x + r} ${arc} ${x} ${bottom - r}`,
    `V${y + r} ${arc} ${x + r} ${y} Z`,
  ].join(' ')
  layer.style.clipPath = `path(evenodd, "M0 0 H${layer.clientWidth} V${layer.clientHeight} H0 Z ${hole}")`
}

// The popover stays in its dialog's DOM branch for inert/focus handling, but
// renders above scroll containers. Keep focus on the single combobox tab stop.
export function createDropdown(React, window) {
  if (!window?.HTMLElement?.prototype.showPopover) return 'select'
  const { createElement: h, useId, useLayoutEffect, useRef, useState } = React

  return function Dropdown({ value, children, disabled, className, onChange, 'aria-label': label }) {
    const id = useId()
    const button = useRef(null)
    const menu = useRef(null)
    const anchor = useRef(null)
    const restoreAfterSave = useRef(false)
    const search = useRef({ text: '', time: 0 })
    const [phase, setPhase] = useState('closed')
    const [cursor, setCursor] = useState(-1)
    const open = phase === 'open'
    const options = React.Children.toArray(children).map(({ props }) => ({
      value: String(props.value ?? props.children), text: String(props.children), disabled: props.disabled,
    }))
    const selected = options.findIndex(item => item.value === String(value))
    const enabled = options.flatMap((item, i) => item.disabled ? [] : [i])
    const active = enabled.includes(cursor) ? cursor : enabled[0]
    const close = () => setPhase(current => current === 'open' ? 'closing' : current)
    const show = (index = selected) => {
      if (!enabled.length || button.current.matches(':disabled')) return
      button.current.focus({ preventScroll: true })
      setCursor(enabled.includes(index) ? index : enabled[0])
      setPhase('open')
    }
    const choose = index => {
      if (!open || !enabled.includes(index) || button.current.matches(':disabled')) return
      close()
      if (selected !== index) {
        restoreAfterSave.current = true
        onChange({ target: { value: options[index].value } })
      }
    }

    // Saving a year briefly disables its button. Restore only if the browser
    // dropped focus, never if a different control has received it.
    useLayoutEffect(() => {
      if (!restoreAfterSave.current || disabled) return
      restoreAfterSave.current = false
      if (window.document.activeElement === window.document.body) button.current.focus({ preventScroll: true })
    }, [disabled, phase])
    useLayoutEffect(() => {
      const panel = menu.current
      return () => stopMotion(panel)
    }, [])
    useLayoutEffect(() => {
      if (phase === 'closed') return
      const trigger = button.current
      const panel = menu.current
      const layer = panel.parentElement
      const content = panel.firstElementChild
      if (!open) {
        // The enclosing dialog takes ownership of a grouped return.
        if (trigger.closest('[aria-modal=true][data-returning]')) return
        move(panel, anchor.current, false, () => {
          layer.hidePopover()
          setPhase('closed')
        })
        return
      }

      panel.style.visibility = ''
      if (!layer.matches(':popover-open')) layer.showPopover()
      const source = sourceFor(panel, trigger)
      const border = panel.clientLeft * 2
      let last, layout
      function place() {
        if (trigger.matches(':disabled') || trigger.closest('[inert],[data-returning]')) return close()
        const { innerWidth, innerHeight } = window
        const raw = trigger.getBoundingClientRect()
        const key = [raw.left, raw.top, raw.width, raw.height, innerWidth, innerHeight, content.scrollHeight, content.offsetWidth]
        if (last && key.every((n, i) => n === last[i])) return
        last = key
        const box = visibleRect(trigger)
        if (!box) return close()
        exposeButton(layer, box, window.getComputedStyle(trigger).borderRadius)
        // Measure the unscaled scrolling content, independent of the travelling border.
        content.style.minWidth = Math.max(0, Math.min(box.width, innerWidth - 16) - border) + 'px'
        const below = innerHeight - box.top - box.height - 14
        const above = below < Math.min(300, content.scrollHeight + border) && box.top - 14 > below
        content.style.maxHeight = Math.max(0, Math.min(300, above ? box.top - 14 : below) - border) + 'px'
        const bounds = content.getBoundingClientRect()
        const width = bounds.width + border, height = bounds.height + border
        const left = Math.max(8, Math.min(box.left, innerWidth - width - 8))
        const top = above ? box.top - 6 - height : box.top + box.height + 6
        layout = { left, top, width, height }
        panel.style.left = left + 'px'
        panel.style.top = top + 'px'
      }
      place()
      anchor.current = {
        ...source, strokes: trigger.querySelectorAll('.kd-chevron > span'),
        menu: { content, layout: () => layout, expose: (box, radius) => exposeButton(layer, box, radius) },
      }
      move(panel, anchor.current, true)
      const outside = event => {
        if (!trigger.contains(event.target) && !panel.contains(event.target)) close()
      }
      // Also follow a moving ancestor during its opening animation.
      let frame
      function follow() {
        place()
        frame = window.requestAnimationFrame(follow)
      }
      frame = window.requestAnimationFrame(follow)
      window.addEventListener('pointerdown', outside, true)
      return () => {
        window.cancelAnimationFrame(frame)
        window.removeEventListener('pointerdown', outside, true)
      }
    }, [phase])

    useLayoutEffect(() => {
      if (!open) return
      const panel = menu.current.firstElementChild
      const item = panel.children[active]
      if (!item) return close()
      const top = item.offsetTop
      const bottom = top + item.offsetHeight
      if (top < panel.scrollTop) panel.scrollTop = top
      if (bottom > panel.scrollTop + panel.clientHeight) panel.scrollTop = bottom - panel.clientHeight
    }, [open, active])

    const onKeyDown = event => {
      if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey) return
      const { key } = event
      if (key === 'Tab') { close(); return }
      if (key === 'Escape' && phase !== 'closed') {
        event.stopPropagation()
        event.preventDefault()
        close()
        return
      }
      if (!enabled.length) return
      const next = enabled.indexOf(active)
      if (key === 'Enter' || key === ' ') {
        if (!event.repeat) open ? choose(active) : show()
      } else if (key === 'ArrowDown' || key === 'ArrowUp') {
        const delta = key === 'ArrowDown' ? 1 : -1
        if (!open) show(selected >= 0 ? selected : enabled[delta > 0 ? 0 : enabled.length - 1])
        else setCursor(enabled[(next + delta + enabled.length) % enabled.length])
      } else if (key === 'Home' || key === 'End') {
        show(key === 'Home' ? enabled[0] : enabled.at(-1))
      } else if (key.length === 1 && !event.altKey) {
        const now = window.performance.now()
        const text = (now - search.current.time < 700 ? search.current.text : '') + key.toLowerCase()
        search.current = { text, time: now }
        const match = enabled.find(i => options[i].text.toLowerCase().startsWith(text))
        if (match !== undefined) show(match)
      } else return
      event.preventDefault()
      event.stopPropagation()
    }

    return h(React.Fragment, null,
      h('button', {
        ref: button, type: 'button', role: 'combobox', className, disabled: disabled || !enabled.length,
        'aria-label': label, 'aria-haspopup': 'listbox', 'aria-expanded': open, 'aria-controls': id,
        'aria-activedescendant': open && active != null ? id + '-' + active : undefined,
        onClick: () => open ? close() : show(), onKeyDown, onBlur: close,
      },
      h('span', { className: 'kd-select-value' }, (options[selected] || options[0])?.text),
      h('span', { className: 'kd-chevron', 'aria-hidden': true }, h('span'), h('span'))),
      h('span', { className: 'kd-dropdown-layer', popover: 'manual' },
        h('span', {
          id, ref: menu, role: 'listbox', className: 'kd-dropdown-list',
          'aria-label': label, 'aria-hidden': !open, 'data-returning': phase === 'closing' ? '' : undefined,
          onMouseDown: event => event.preventDefault(),
          // Suppress the enclosing label's default click on the trigger.
          onClick: event => event.preventDefault(),
        }, h('span', { className: 'kd-dropdown-content' }, phase !== 'closed' && options.map((item, i) => h('span', {
          key: item.value, id: id + '-' + i, role: 'option', 'aria-selected': selected === i,
          'aria-disabled': item.disabled, className: active === i ? 'is-current' : undefined,
          onMouseMove: () => { if (!item.disabled && i !== active) setCursor(i) },
          onClick: () => choose(i),
        }, item.text))))))
  }
}
