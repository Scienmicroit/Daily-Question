import { motionPolicy } from './motion-policy.js'

// MOT-003. The last child of each place is its current glyph. Earlier
// generations are paint only, and never contribute to the accessible value.
const readings = new WeakMap()
const tracks = new WeakMap()

// Anchorback Motion demo.html, MOT-003. Each row records milliseconds,
// displacement along the exit direction (em), scale, opacity and blur (em).
const digitOut = [
  [0,   0,    1,    1,    0],
  [25,  .01,  .985, .98,  .004],
  [50,  .055, .915, .865, .024],
  [75,  .123, .818, .704, .049],
  [100, .211, .707, .50,  .073],
  [125, .291, .603, .35,  .088],
  [150, .359, .542, .247, .095],
  [180, .425, .477, .157, .103],
  [210, .472, .44,  .098, .106],
  [260, .49,  .43,  .043, .106],
  [310, .50,  .42,  .014, .106],
  [360, .50,  .42,  0,    .106],
  [600, .50,  .42,  0,    .106]
]
const digitIn = [
  [0,   -.44,  .40,  0,    .11],
  [25,  -.425, .42,  .02,  .11],
  [50,  -.382, .467, .108, .106],
  [75,  -.31,  .537, .251, .096],
  [100, -.224, .647, .421, .082],
  [125, -.144, .748, .573, .066],
  [150, -.077, .82,  .699, .05],
  [180, -.012, .882, .81,  .034],
  [210,  .029, .924, .881, .022],
  [260,  .052, .966, .941, .01],
  [310,  .042, .983, .978, .003],
  [360,  .022, .99,  1,    0],
  [410,  .005, 1,    1,    0],
  [450, -.003, 1,    1,    0],
  [500, -.007, 1,    1,    0],
  [600,  0,    1,    1,    0]
]
const digitDuration = digitIn.at(-1)[0]

const exitCurve = digitOut.slice(0, -1)
const shiftCurve = [
  [0, 0], [50, .09], [100, .30], [150, .52], [200, .69], [250, .80],
  [300, .88], [350, .93], [400, .96], [500, .99], [600, 1],
]

// Map new indices to old ones. Match a suffix only after consuming the prefix.
export function retainedDigits(previous, next, integer = true) {
  const keep = new Map()
  if (!integer || previous.length === next.length) {
    for (let i = 0; i < next.length; i++) if (previous[i] === next[i]) keep.set(i, i)
    return keep
  }
  let left = 0
  const limit = Math.min(previous.length, next.length)
  while (left < limit && previous[left] === next[left]) {
    keep.set(left, left)
    left++
  }
  for (let j = 1; j <= limit - left && previous.at(-j) === next.at(-j); j++) {
    keep.set(next.length - j, previous.length - j)
  }
  return keep
}

export function digitDelay(i, count, resizing) {
  if (count < 2) return 0
  const span = resizing ? (count === 2 ? 120 : 160) : (count === 2 ? 7 : 10) * 1000 / 60
  return i * span / (count - 1)
}

// Store signed channels as well as the animation. React may already have
// removed a leading cell by the time we sample an interrupted transition.
function sample({ animation, curve }) {
  const elapsed = (animation.effect.getComputedTiming().progress ?? 0) * curve.at(-1)[0]
  if (elapsed <= 0) return curve[0]
  if (elapsed >= curve.at(-1)[0]) return curve.at(-1)
  const i = curve.findIndex(row => row[0] >= elapsed)
  const a = curve[i - 1], b = curve[i]
  const t = (elapsed - a[0]) / (b[0] - a[0])
  return a.map((v, j) => v + (b[j] - v) * t)
}

function signedCurve(curve, sign, current) {
  const start = curve[0], end = curve.at(-1)
  return curve.map(row => row.map((v, i) => {
    if (!i) return v
    const scale = i === 1 ? -sign : 1
    if (!current) return scale * v
    const target = end[i] * scale
    return target + (current[i] - target) * (v - end[i]) / (start[i] - end[i])
  }))
}

function finish(root) {
  const track = tracks.get(root)
  if (!track) return
  tracks.delete(root)
  track.policy.unwatch(track.complete)
  for (const effect of track.effects) effect.cancel()
  for (const ghost of track.ghosts) ghost.remove()
  for (const face of track.liveFaces) face.classList.remove('kd-digit-transition', 'kd-digit-label-transition')
}

function play(root, plans, policy, drawGhost) {
  const effects = [], ghosts = [], liveFaces = []
  const typed = typeof root.ownerDocument.defaultView.CSS?.registerProperty === 'function'
  const end = Math.max(0, ...plans.map(p => p.delay + (p.curve?.at(-1)[0] || (p.shift ? digitDuration : 0))))
  for (const plan of plans) {
    const { slot, index, digit, delay, curve, shift } = plan
    if (!curve && !shift) continue
    const live = plan.label || slot.lastElementChild
    let face = live
    if (index < 0) {
      face = slot.ownerDocument.createElement('span')
      face.dataset.glyph = digit
      if (drawGhost) drawGhost(face, live, digit)
      slot.firstElementChild.append(face)
      ghosts.push(face)
      face.style.translate = plan.offset * 100 + '%'
    }
    const layout = typed && (plan.resizing || plan.label)
    if (layout) {
      face.classList.add(plan.label ? 'kd-digit-label-transition' : 'kd-digit-transition')
      if (face === live) liveFaces.push(face)
    }
    const animate = (samples, frame) => {
      const duration = samples.at(-1)[0]
      const effect = face.animate(samples.map(([ms, ...v]) => ({ offset: ms / duration, ...frame(...v) })), {
        duration: duration * policy.scale, delay: delay * policy.scale,
        endDelay: Math.max(0, end - delay - duration) * policy.scale, fill: 'both', easing: 'linear',
      })
      effects.push(effect)
      return { animation: effect, curve: samples }
    }
    if (curve) plan.roll = animate(curve, (y, scale, opacity, blur) => layout ? {
      '--kd-digit-y': y + 'em', '--kd-digit-scale': scale, '--kd-digit-alpha': opacity, '--kd-digit-blur': blur + 'em',
    } : ({
      transform: 'translateY(' + y + 'em) scale(' + scale + ')',
      opacity, filter: 'blur(' + blur + 'em)',
    }))
    if (shift) plan.move = animate(shift, x => ({
      [layout ? '--kd-digit-x' : 'translate']: plan.label ? (x - plan.x) * plan.step + 'px' : (x - plan.x) * 100 + '%',
    }))
  }
  if (!effects.length) return
  const complete = () => {
    if (tracks.get(root)?.effects === effects) finish(root)
  }
  tracks.set(root, { plans, effects, ghosts, liveFaces, complete, policy })
  policy.watch(complete)
  effects[0].onfinish = complete
  effects[0].oncancel = complete
}

function readFields(root) {
  const fields = new Map()
  for (const element of root.querySelectorAll('[data-field]')) {
    const slots = [...element.querySelectorAll('[data-place]')]
    const digits = slots.map(slot => slot.lastElementChild.dataset.digit ?? slot.lastElementChild.textContent).join('')
    if (element.classList.contains('kd-integer')) {
      // Keep the largest capacity observed, without including any blank cells
      // in digit matching, copied text, or the accessible reading.
      const width = Math.max(digits.length, +element.dataset.width, parseInt(element.style.minWidth) || 0)
      if (element.style.minWidth !== width + 'ch') element.style.minWidth = width + 'ch'
    }
    fields.set(element.dataset.field, { element, slots, digits })
  }
  return fields
}

function oldFaces(active, key, previous, align) {
  if (!active) return Array.from(previous, (digit, index) => ({ digit, index, x: index - previous.length * align }))
  return active.plans.filter(p => p.key === key).map(p => ({
    digit: p.digit, index: p.index, x: p.move ? sample(p.move)[1] : p.x,
    current: p.roll && sample(p.roll),
  }))
}

function horizontal(from, to) {
  return from === to ? null : shiftCurve.map(([ms, t]) => [ms, from + (to - from) * t])
}

// The clock is right-aligned. Its estimate marker must stay clear of outgoing
// day digits, and the day label follows the center of the changing field.
function clockLabels(root, first, before, after, active, plans) {
  const span = reading => reading.value.length + reading.digitsByField.size - 1
  if (span(before) === span(after) && !active?.plans.some(p => p.label)) return
  function move(label, name, from, x) {
    if (!label) return
    const running = active?.plans.find(p => p.name === name)
    const shift = horizontal(running ? sample(running.move)[1] : from, x)
    if (shift) plans.push({ name, label, shift, x, delay: 0, step: first.slots[0].getBoundingClientRect().width })
  }
  move(root.querySelector('.kd-clock-approx'), 'approx', -span(before), -span(after))
  if (first.previous) {
    move(first.element.nextElementSibling, 'unit', -first.previous.length / 2, -first.digits.length / 2)
  }
}

export function updateDigits(root, value, direction, drawGhost) {
  if (!root?.animate) return
  const before = readings.get(root)
  if (before?.value === value) return
  const fields = readFields(root)
  const digitsByField = new Map(Array.from(fields, ([key, field]) => [key, field.digits]))
  const after = { value, digitsByField }
  readings.set(root, after)
  const policy = motionPolicy(root, 'numbers')
  if (!before || policy.reduced || !root.getClientRects().length) return finish(root)

  const sign = direction ?? (Number(value) > Number(before.value) ? 1 : -1)
  // The finish event may arrive one frame after the timeline reaches its end.
  if (tracks.get(root)?.effects[0].playState === 'finished') finish(root)
  const active = tracks.get(root)
  const plans = []
  let equalCount = 0, order = 0
  for (const [key, field] of fields) {
    field.previous = before.digitsByField.get(key) || ''
    field.resizing = field.previous.length !== field.digits.length
    field.keep = retainedDigits(field.previous, field.digits, !key.endsWith(':fraction'))
    if (!field.resizing) equalCount += field.digits.length - field.keep.size
  }
  for (const [key, { element, slots, digits, previous, keep, resizing }] of fields) {
    // Use the very same layout cells as the final static reading. A translate
    // of one cell is 100% of its actual width, including in seven-segment mode.
    let align = key.endsWith(':fraction') ? 0 : 1
    if (element.classList.contains('kd-integer')) {
      const { textAlign } = root.ownerDocument.defaultView.getComputedStyle(element)
      align = textAlign === 'left' ? 0 : textAlign === 'center' ? .5 : 1
    }
    const old = oldFaces(active, key, previous, align)
    const moving = new Set(old.filter(p => p.current).map(p => p.x))
    const start = plans.length
    let incoming = 0
    for (let i = 0; i < digits.length; i++) {
      const digit = digits[i], x = i - digits.length * align
      const retained = keep.has(i)
      // A returning glyph can reclaim a departing copy at the same place only.
      const match = old.findIndex(p => retained ? p.index === keep.get(i)
        : p.index < 0 && p.digit === digit && p.x === x)
      const from = match < 0 ? null : old.splice(match, 1)[0]
      const current = from?.current
      const settled = retained && (!current || (current[1] === 0 && current[2] === 1 && current[3] === 1))
      const shift = from && horizontal(from.x, x)
      const delay = retained ? 0 : resizing ? digitDelay(incoming++, digits.length - keep.size, true)
        : digitDelay(order++, equalCount, false)
      plans.push({ key, digit, index: i, slot: slots[i], x, shift, resizing,
        curve: settled ? null : signedCurve(digitIn, sign, current), delay: current || shift || moving.has(x) ? 0 : delay })
    }
    let outgoing = 0
    for (const { digit, index, x, current } of old) {
      const delay = index < 0 ? 0 : resizing ? digitDelay(outgoing++, previous.length - keep.size, true)
        : plans[start + index].delay
      if (current?.[3] === 0) continue
      const pos = x + digits.length * align
      const host = Math.max(0, Math.min(slots.length - 1, Math.round(pos)))
      plans.push({ key, digit, index: -1, slot: slots[host], x, offset: pos - host, resizing,
        curve: signedCurve(resizing ? exitCurve : digitOut, sign, current), delay: current ? 0 : delay })
    }
  }
  if (fields.size && root.classList.contains('kd-clock-face')) {
    clockLabels(root, fields.values().next().value, before, after, active, plans)
  }
  finish(root)
  play(root, plans, policy, drawGhost)
}

// Keep punctuation and units in the text flow. Each independent count has
// its own direction. Calendar fields use one comparison across year/month/day.
export function numeric(h, value, width = 0, calendar = false) {
  if (value == null) return value
  const text = String(value)
  if (!/\d/.test(text)) return text
  const parts = text.split(/(\d+(?:\.\d+)?)/)
  const digits = calendar && parts.filter((_, i) => i % 2).map(part => part.padStart(2, '0')).join('')
  const content = parts.map((part, i) => {
    if (!(i % 2)) return part
    const [whole, fraction] = part.split('.')
    const capacity = calendar ? 2 : width
    const places = (chars, base) => Array.from(chars, (char, index) => {
      const place = i + ':' + (index + base)
      return h('span', { key: place, className: 'kd-place', 'data-place': place },
        h('span', { className: 'kd-ghosts', 'aria-hidden': true }), h('span', null, char.trim()))
    })
    return h('span', { key: i, className: 'kd-number',
      ref: calendar ? undefined : node => updateDigits(node, part) },
      h('span', { className: 'kd-integer', 'data-field': i, 'data-width': capacity }, places(whole, -whole.length)),
      fraction && '.', fraction && h('span', { 'data-field': i + ':fraction' }, places(fraction, 0)))
  })
  return h('span', { className: 'kd-reading', ref: calendar ? node => updateDigits(node, digits) : undefined }, content)
}
