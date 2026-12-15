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

// Rebase all four channels independently when a moving glyph changes course.
function digitFrames(curve, sign, sample) {
  const first = curve[0], last = curve.at(-1)
  const channel = (value, i) => sample
    ? last[i] + (sample[i] - last[i]) * (value - last[i]) / (first[i] - last[i])
    : value
  return curve.map(([ms, y, scale, opacity, blur]) => ({
    offset: ms / digitDuration,
    transform: 'translateY(' + -sign * channel(y, 1) + 'em) scale(' + channel(scale, 2) + ')',
    opacity: channel(opacity, 3),
    filter: 'blur(' + channel(blur, 4) + 'em)',
  }))
}

function finish(slot) {
  const track = tracks.get(slot)
  if (!track) return
  tracks.delete(slot)
  track.policy.unwatch(track.complete)
  for (const effect of track.effects) effect.cancel()
  slot.firstElementChild?.replaceChildren()
}

function roll(slot, previous, next, sign, timing, policy, dragging) {
  const live = slot.lastElementChild
  const ghosts = slot.firstElementChild
  const view = slot.ownerDocument.defaultView
  const faces = new Map()
  // During rapid scrubbing React has already replaced the live digit. Let it
  // finish the same entrance unless a ghost must reverse back into place.
  const track = tracks.get(slot)
  if (dragging && track?.scrubDirection === sign && track.effects[0].effect.getComputedTiming().progress < .4 &&
      ![...ghosts.children].some(face => face.dataset.glyph === next)) return
  if (track) {
    for (const face of [...ghosts.children, live]) {
      const digit = face === live ? previous : face.dataset.glyph
      const style = view.getComputedStyle(face)
      const matrix = new view.DOMMatrixReadOnly(style.transform === 'none' ? undefined : style.transform)
      const em = parseFloat(style.fontSize) || 1
      const blur = parseFloat(style.filter.slice(5)) || 0
      if (digit && (+style.opacity > (dragging ? .001 : 0) || digit === next)) {
        faces.set(digit, [0, -sign * matrix.m42 / em, matrix.a, Number(style.opacity), blur / em])
      }
    }
    finish(slot)
  } else if (previous) faces.set(previous, null)
  if (next && !faces.has(next)) faces.set(next, null)
  const effects = []
  for (const [digit, sample] of faces) {
    const entering = digit === next
    const face = entering ? live : slot.ownerDocument.createElement('span')
    if (!entering) {
      face.dataset.glyph = digit
      ghosts.append(face)
    }
    const frames = digitFrames(entering ? digitIn : digitOut, sign, sample)
    effects.push(face.animate(frames, timing))
  }
  if (!effects.length) return
  const complete = () => {
    if (tracks.get(slot)?.effects === effects) finish(slot)
  }
  tracks.set(slot, { effects, complete, policy, scrubDirection: dragging ? sign : undefined })
  policy.watch(complete)
  effects[0].onfinish = complete
  effects[0].oncancel = complete
}

export function updateDigits(root, value, direction, dragging = false) {
  if (!root?.animate) return
  const before = readings.get(root)
  if (before?.value === value) return
  const policy = motionPolicy(root)
  const changed = []
  const places = new Map()
  const slots = [...root.querySelectorAll('[data-place]')]
  // Reserved blank places can roll in and out. A new layout must settle immediately.
  const reset = !before || policy.reduced || before.places.size !== slots.length ||
    slots.some(slot => !before.places.has(slot.dataset.place)) || !root.getClientRects().length
  for (const slot of slots) {
    const key = slot.dataset.place
    const previous = before?.places.get(key) || ''
    const next = slot.lastElementChild.textContent
    places.set(key, next)
    if (reset) finish(slot)
    else if (previous !== next) changed.push({ slot, previous, next })
  }
  readings.set(root, { value, places })
  if (!changed.length) return
  const sign = direction ?? (Number(value) > Number(before.value) ? 1 : -1)
  const spreadFrames = dragging ? Math.min(2, changed.length - 1) : changed.length === 1 ? 0 : changed.length === 2 ? 7 : 10
  const spread = spreadFrames * 1000 / 60
  changed.forEach(({ slot, previous, next }, i) => {
    const delay = spread && !tracks.has(slot) ? spread * i / (changed.length - 1) : 0
    roll(slot, previous, next, sign,
      { duration: dragging ? 150 : digitDuration, delay, endDelay: spread - delay, easing: 'linear', fill: 'both' }, policy, dragging)
  })
}

// Keep punctuation and units in the text flow. Each independent count has
// its own direction. Calendar fields use one comparison across year/month/day.
export function numeric(h, value, width = 0, calendar = false, dragging = false) {
  if (value == null) return value
  const text = String(value)
  if (!/\d/.test(text)) return text
  const parts = text.split(/(\d+(?:\.\d+)?)/)
  const digits = calendar && parts.filter((_, i) => i % 2).map(part => part.padStart(2, '0')).join('')
  const content = parts.map((part, i) => {
    if (!(i % 2)) return part
    const [whole, fraction] = part.split('.')
    const field = whole.padStart(calendar ? 2 : width)
    const places = (chars, base) => Array.from(chars, (char, index) => {
      const place = i + ':' + (index + base)
      return h('span', { key: place, className: 'kd-place', 'data-place': place },
        h('span', { className: 'kd-ghosts', 'aria-hidden': true }), h('span', null, char.trim()))
    })
    return h('span', { key: i, className: 'kd-number',
      ref: calendar ? undefined : node => updateDigits(node, part, undefined, dragging) },
      places(field, -field.length), fraction && '.', fraction && places(fraction, 0))
  })
  return h('span', { className: 'kd-reading', ref: calendar ? node => updateDigits(node, digits) : undefined }, content)
}
