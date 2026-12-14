// Anchorback Motion MOT-001 / MOT-002. All measurements are viewport rectangles.
// Dialog triggers keep their layout slots while their outlines and labels travel.
const expand = { duration: 400, easing: 'cubic-bezier(.34,1.2,.64,1)' }
const collapse = { duration: 300, easing: 'ease-out' }
const controls = 'button,input,select,textarea,a[href],[tabindex],summary'
const origins = new WeakMap()
const flights = new WeakMap()

export function rememberTrigger(event) {
  const control = event.target.closest(controls)
  if (!control || control.type === 'file') return
  const scope = control.closest('[aria-modal=true],.kd-page')
  if (scope) origins.set(scope, { control, rect: visibleRect(control) })
}

export function visibleRect(node, { ignoreOpacity = false } = {}) {
  if (!node?.isConnected || !node.getClientRects().length) return
  const view = node.ownerDocument.defaultView
  if (node.checkVisibility && !node.checkVisibility({ visibilityProperty: true, opacityProperty: !ignoreOpacity })) return
  let { left, top, right, bottom } = node.getBoundingClientRect()
  left = Math.max(left, 0)
  top = Math.max(top, 0)
  right = Math.min(right, view.innerWidth)
  bottom = Math.min(bottom, view.innerHeight)
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    const style = view.getComputedStyle(parent)
    if (style.overflowX === 'visible' && style.overflowY === 'visible') continue
    const box = parent.getBoundingClientRect()
    if (style.overflowX !== 'visible') {
      left = Math.max(left, box.left)
      right = Math.min(right, box.right)
    }
    if (style.overflowY !== 'visible') {
      top = Math.max(top, box.top)
      bottom = Math.min(bottom, box.bottom)
    }
  }
  if (right > left && bottom > top) return { left, top, width: right - left, height: bottom - top }
}

function signature(node) {
  return node?.dataset.motionId || node?.getAttribute('aria-label') || node?.textContent.trim()
}

export function sourceFor(shell, explicit) {
  const scope = shell.parentElement.closest('[aria-modal=true],.kd-page')
  const saved = origins.get(scope)
  const original = explicit || saved?.control || shell.ownerDocument.activeElement
  // The desktop thread changes the width of the main column in the opening commit.
  const initial = original === saved?.control && shell.matches('.kd-thread') ? saved.rect : null
  const label = signature(original)
  const region = original?.closest('.kd-thread,.kd-modal-foot,.kd-modal-body,.kd-settings-nav,.kd-main,.kd-nav,.kd-mobilebar')
  const nearby = '.kd-thread-head button,.kd-modal-head button,.kd-tab.is-active,.kd-nav-item.is-active,.kd-mobilebar .kd-select'
  const fallback = scope?.matches('.kd-page')
    ? '.kd-nav-item.is-active,.kd-tab.is-active,.kd-header-left,.kd-header'
    : '.kd-settings-option[aria-current],.kd-stats-heading button,.kd-modal-head button'
  const candidates = (root, selector) => [...(root?.querySelectorAll(selector) || [])]
    .filter(node => !shell.contains(node) && !node.matches(':disabled'))
  function resolve() {
    if (!shell.contains(original) && scope?.contains(original) && visibleRect(original)) return original
    const matching = node => label && signature(node) === label && visibleRect(node)
    return candidates(region, controls).find(matching) || candidates(scope, 'button').find(matching)
      || candidates(region, nearby).find(visibleRect) || candidates(scope, fallback).find(visibleRect)
  }
  return {
    initial: initial || (scope?.contains(original) && visibleRect(original)),
    element: resolve,
    // A fallback location may guide the return, but never takes over the
    // trigger's label or hides an unrelated button in the background.
    button() {
      if (!original?.matches('button:not([role=combobox])')) return
      if (scope?.contains(original) && !shell.contains(original)) return original
      const next = resolve()
      if (next?.matches('button:not([role=combobox])') && signature(next) === label) return next
    },
    rect: () => visibleRect(resolve()),
    focus() {
      const target = [resolve(), ...candidates(region, controls), ...candidates(scope, fallback),
        ...candidates(scope, controls)].find(node => node && node.tabIndex >= 0 &&
          !node.matches(':disabled') && !node.closest('[inert]') && visibleRect(node))
      const related = target || (original?.isConnected && !original.matches(':disabled') ? original : scope)
      related?.focus({ preventScroll: true })
    },
  }
}

function transform(from, to) {
  return 'translate(' + (to.left - from.left) + 'px,' + (to.top - from.top) +
    'px) scale(' + to.width / from.width + ',' + to.height / from.height + ')'
}

function center(box) {
  return { left: box.left + box.width / 2, top: box.top + box.height / 2, width: 0, height: 0 }
}

function moved(a, b) {
  return ['left', 'top', 'width', 'height'].some(key => Math.abs(a[key] - b[key]) > .1)
}

// Animate the outline in layout pixels beside the transformed surface. Putting
// it inside the scaled/fading surface would squash the stroke at the button.
function handoff(shell, entry, opening, timing, snapshot) {
  const doc = shell.ownerDocument
  const style = doc.defaultView.getComputedStyle(entry)
  const frame = doc.createElement('div')
  const action = !entry.closest('.kd-nav-actions,.kd-mobilebar')
  const radius = doc.defaultView.getComputedStyle(shell).borderRadius
  frame.className = 'kd-origin-frame' + (action ? ' is-action' : '')
  if (entry.matches('.kd-btn-danger')) frame.style.setProperty('--kd-origin-color', 'var(--kd-state-error-primary)')
  frame.inert = true
  frame.setAttribute('aria-hidden', 'true')
  const label = doc.createElement('span')
  label.className = 'kd-origin-label'
  const group = doc.createElement('span')
  Object.assign(group.style, {
    font: style.font, color: style.color, paddingInline: style.paddingInlineStart,
    width: entry.clientWidth + 'px', justifyContent: style.justifyContent,
  })
  if (entry.matches('.kd-btn-primary')) label.style.backgroundColor = style.backgroundColor
  label.append(group)
  for (const child of entry.childNodes) group.append(child.cloneNode(true))
  const badge = entry.closest('.kd-preview-entry')?.querySelector('.kd-preview-badge')
  if (badge) {
    const tag = doc.createElement('span')
    tag.className = 'kd-preview-badge'
    tag.textContent = badge.textContent
    group.append(tag)
  }
  frame.append(label)
  shell.after(frame)
  shell.setAttribute('data-kd-handoff', '')
  const initial = snapshot?.opacity ?? (opening ? 1 : 0)
  frame.animate([{ opacity: initial }, { opacity: 1, offset: opening ? .72 : .18 },
    { opacity: opening ? 0 : 1 }], { duration: timing.duration, fill: 'both' })
  const text = snapshot?.text ?? (opening ? 1 : 0)
  const fade = opening
    ? [{ opacity: text }, { opacity: text, offset: action ? .16 : 0 }, { opacity: 0, offset: action ? .45 : .34 }, { opacity: 0 }]
    : [{ opacity: text }, { opacity: 0, offset: action ? .42 : .56 }, { opacity: 1, offset: action ? .86 : 1 }, { opacity: 1 }]
  label.animate(fade, { duration: timing.duration, fill: 'both' })

  let outline
  return {
    snapshot() {
      const read = node => doc.defaultView.getComputedStyle(node)
      return { opacity: read(frame).opacity, text: read(label).opacity, radius: read(frame).borderRadius }
    },
    travel(from, to, options) {
      const parent = frame.offsetParent.getBoundingClientRect()
      const bounds = (rect, borderRadius) => ({
        left: (rect.left - parent.left) + 'px', top: (rect.top - parent.top) + 'px',
        width: rect.width + 'px', height: rect.height + 'px', borderRadius,
      })
      const currentRadius = outline ? this.snapshot().radius : snapshot?.radius ?? (opening ? style.borderRadius : radius)
      outline?.cancel()
      outline = frame.animate([bounds(from, currentRadius), bounds(to, opening ? radius : style.borderRadius)], options)
    },
    remove() {
      frame.remove()
      shell.removeAttribute('data-kd-handoff')
    },
  }
}

export function stopMotion(shell) {
  flights.get(shell)?.cancel()
}

// The stack is bottom-aligned. Vary only the clipped slot so the full-size
// banner slides across its lower edge and the notices above move with it.
export function slideNotice(slot, opening, done) {
  const view = slot.ownerDocument.defaultView
  const media = view.matchMedia('(prefers-reduced-motion: reduce)')
  const from = flights.get(slot)?.progress() ?? (opening ? 0 : 1)
  stopMotion(slot)
  if (media.matches || !slot.animate) return done()

  const timing = opening ? expand : collapse
  const animation = slot.animate({
    gridTemplateRows: [from + 'fr', opening ? '1fr' : '0fr'],
  }, { ...timing, fill: 'both' })
  const timer = view.setTimeout(finish, timing.duration + 80)
  function cancel() {
    flights.delete(slot)
    view.clearTimeout(timer)
    media.removeEventListener('change', finish)
    animation.cancel()
  }
  function finish() {
    if (flights.get(slot)?.cancel !== cancel) return
    cancel()
    done()
  }
  flights.set(slot, { cancel, progress: () => Math.min(1, animation.effect.getComputedTiming().progress ?? from) })
  media.addEventListener('change', finish)
  animation.onfinish = finish
}

function surface(node) {
  const { borderRadius, borderColor, backgroundColor, boxShadow } = node.ownerDocument.defaultView.getComputedStyle(node)
  return { borderRadius, borderColor, backgroundColor, boxShadow }
}

// Use layout pixels so neither the corner radius nor the option text gets
// stretched. The scroll region keeps its final dimensions inside the shell.
function panelFrame({ left, top, width, height }, style) {
  return { left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px', ...style }
}

// Page navigation replaces its source DOM. Capture it only after the request
// succeeds, while the original card and its scroll position are still live.
export function panelSource(area, node, keepEntry = false) {
  if (!node?.isConnected || !node.animate) return
  const view = node.ownerDocument.defaultView
  if (view.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const previous = flights.get(area)
  const returning = previous?.returnTo === node && previous.frame.parentElement?.querySelector('.kd-panel-return')
  const current = returning || (previous?.target === node && previous.frame)
  const source = current || node
  const box = current ? current.getBoundingClientRect() : visibleRect(node, { ignoreOpacity: keepEntry })
  if (!box) return
  const origin = { box, style: surface(source) }
  if (keepEntry) return { ...origin, entry: node, returnBox: previous?.frame.getBoundingClientRect(), reversing: !!returning }

  const bounds = node.getBoundingClientRect()
  const copy = node.cloneNode(true)
  copy.className = 'kd-panel-copy'
  copy.removeAttribute('data-question-id')
  for (const child of copy.querySelectorAll('[id]')) child.removeAttribute('id')
  const style = view.getComputedStyle(node)
  Object.assign(copy.style, {
    display: style.display, padding: style.padding, width: bounds.width + 'px',
    left: (bounds.left - box.left - 1) + 'px', top: (bounds.top - box.top - 1) + 'px',
  })
  return { ...origin, copy, opacity: style.opacity }
}

// Carry the selected icon and title out of the navigation column before
// growing vertically. Keep the original button in the tab and pointer order.
function settingsLabel(frame, button, start) {
  const view = button.ownerDocument.defaultView
  const style = view.getComputedStyle(button)
  const label = button.ownerDocument.createElement('span')
  label.className = frame.classList.contains('kd-panel-return') ? 'kd-return-label' : 'kd-panel-label'
  for (const child of button.childNodes) label.append(child.cloneNode(true))
  Object.assign(label.style, {
    height: start.height - 2 + 'px', paddingInline: style.paddingInlineStart,
    font: style.font, fontWeight: 650, gap: style.gap,
  })
  frame.append(label)
  return { label, style }
}

function settingsHandoff(frame, button, effects, reversing) {
  const { label, style } = settingsLabel(frame, button, button.getBoundingClientRect())
  if (reversing) label.style.display = 'none'
  const accent = style.getPropertyValue('--kd-brand-primary').trim()
  const fill = style.getPropertyValue('--kd-surface').trim()
  const edge = { borderColor: accent, boxShadow: '0 0 0 1px ' + accent + ', 0 8px 24px rgb(61 86 229 / 14%)' }
  effects.push(
    button.animate([{ opacity: 0 }, { opacity: 0, offset: .82 }, { opacity: 1 }], { duration: expand.duration, fill: 'both' }),
    label.animate([{ opacity: 1 }, { opacity: 1, offset: .45 }, { opacity: 0 }], { duration: 175, fill: 'both' }),
    frame.animate([{ backgroundColor: fill }, { backgroundColor: fill, offset: .46 }, { backgroundColor: 'transparent' }],
      { duration: 155, fill: 'both' }),
    frame.animate([edge, { ...edge, offset: .54 }, { borderColor: 'transparent', boxShadow: 'none' }],
      { duration: expand.duration, fill: 'both' }),
  )
}

// Return the previous section underneath the incoming one. The tab remains
// interactive, so a rapid reversal can start from its current outline.
function returnSection(layer, button, from, local, effects) {
  const frame = layer.ownerDocument.createElement('div')
  frame.className = 'kd-panel-return'
  layer.prepend(frame)
  const destination = () => {
    const rect = visibleRect(button, { ignoreOpacity: true })
    return rect && local(rect)
  }
  let end = destination() || center(from)
  const { label, style } = settingsLabel(frame, button, end)
  label.style.color = style.color
  label.style.fontWeight = style.fontWeight
  const edge = surface(button)
  const arrival = box => panelFrame(box, { ...edge, opacity: box.width ? 1 : 0, borderWidth: box.width ? '1px' : '0px' })
  const frames = [panelFrame(from, { ...edge, backgroundColor: 'var(--kd-surface)' }), arrival(end)]
  if (end.width) frames.splice(1, 0, { ...panelFrame({ ...end, left: from.left,
    width: Math.min(from.width, end.width * 1.25) }, edge), offset: .54 })
  const path = frame.animate(frames, { ...collapse, fill: 'both' })
  const hide = button.animate({ opacity: [0, 0] }, { duration: collapse.duration, fill: 'both' })
  effects.push(path, hide, label.animate([{ opacity: 0, offset: .5 }, { opacity: 1 }], collapse))
  path.onfinish = () => {
    frame.remove()
    hide.cancel()
  }
  return () => {
    if (!frame.isConnected) return
    const next = destination() || (end.width ? center(local(frame.getBoundingClientRect())) : end)
    const progress = path.effect.getComputedTiming().progress ?? 0
    if (moved(next, end) && progress < 1) {
      path.effect.setKeyframes([
        { ...panelFrame(local(frame.getBoundingClientRect()), surface(frame)), opacity: layer.ownerDocument.defaultView.getComputedStyle(frame).opacity, offset: progress },
        { ...arrival(next), offset: 1 },
      ])
      end = next
    }
  }
}

// The real destination stays in flow while its border travels. This keeps
// text, formulas and controls at their final size and preserves scroll metrics.
export function transitionPanel(area, origin, target, opening, done = () => {}) {
  stopMotion(area)
  if (!origin || !area?.isConnected) return done()
  const view = area.ownerDocument.defaultView
  const media = view.matchMedia('(prefers-reduced-motion: reduce)')
  if (media.matches) return done()
  const layer = area.ownerDocument.createElement('div')
  layer.className = 'kd-panel-layer' + (origin.entry ? ' is-settings' : '')
  layer.inert = true
  layer.setAttribute('aria-hidden', 'true')
  const frame = area.ownerDocument.createElement('div')
  frame.className = 'kd-panel-frame'
  layer.append(frame)
  area.after(layer)
  const timing = opening ? expand : collapse
  // A second click in the nav must sample the active flight before cancelling.
  const focusRegion = origin.entry ? target : area
  const effects = []
  let timer, raf
  function cancel() {
    if (flights.get(area)?.frame !== frame) return
    flights.delete(area)
    view.clearTimeout(timer)
    view.cancelAnimationFrame(raf)
    media.removeEventListener('change', finish)
    focusRegion.removeEventListener('focusin', finish)
    for (const effect of effects) effect.cancel()
    layer.remove()
  }
  function finish() {
    if (flights.get(area)?.frame !== frame) return
    cancel()
    done()
  }
  flights.set(area, { frame, cancel, target, returnTo: origin.returnTo })
  const local = box => {
    const parent = layer.getBoundingClientRect()
    const sx = layer.offsetWidth / parent.width, sy = layer.offsetHeight / parent.height
    return { left: (box.left - parent.left) * sx, top: (box.top - parent.top) * sy,
      width: box.width * sx, height: box.height * sy }
  }
  const start = local(origin.box)
  const endStyle = target ? surface(target) : origin.style
  let lost, path
  const destination = () => {
    const box = visibleRect(target, { ignoreOpacity: true })
    if (box) {
      lost = null
      return local(box)
    }
    return lost ??= center(path ? local(frame.getBoundingClientRect()) : start)
  }
  let end = destination()
  if (opening && !end.width) return finish()
  if (origin.copy) {
    frame.append(origin.copy)
    effects.push(origin.copy.animate({ opacity: [origin.opacity, 0] }, { duration: opening ? 145 : 180, easing: 'ease-out', fill: 'both' }))
  }
  // Reveal live content only inside the advancing edge. A fixed-size copy
  // of the outgoing text fades first, so neither side stretches or reflows.
  if (opening) endStyle.backgroundColor = 'transparent'
  const outline = rect => panelFrame(rect, { ...endStyle, borderWidth: rect.width ? '1px' : '0px' })
  const frames = [panelFrame(start, origin.style), outline(end)]
  const exitOffset = .46
  let exit
  if (origin.entry && !origin.reversing) {
    exit = { ...start, left: end.left, width: Math.min(end.width, start.width * 1.25) }
    frames.splice(1, 0, { ...panelFrame(exit, origin.style), offset: exitOffset })
  }
  const followReturn = origin.returnTo && returnSection(layer, origin.returnTo,
    origin.returnBox ? local(origin.returnBox) : end, local, effects)
  path = frame.animate(frames, { ...timing, fill: 'both' })
  if (origin.entry) settingsHandoff(frame, origin.entry, effects, origin.reversing)
  effects.push(path, frame.animate([{ opacity: 1, offset: opening ? .6 : .46 }, { opacity: 0 }],
    { duration: timing.duration, fill: 'both' }))
  let reveal
  const inset = (rect, box) => {
    const top = rect.top - box.top, left = rect.left - box.left
    return 'inset(' + [top, box.width - rect.width - left, box.height - rect.height - top, left]
      .map(n => n + 'px').join(' ') + ' round ' + endStyle.borderRadius + ')'
  }
  if (target) {
    const box = local(target.getBoundingClientRect())
    const clips = [{ clipPath: inset(start, box) }, { clipPath: inset(end, box) }]
    if (exit) clips.splice(1, 0, { clipPath: inset(exit, box), offset: exitOffset })
    reveal = target.animate(clips, { ...timing, fill: 'both' })
    effects.push(reveal, target.animate({ opacity: [0, 1] }, {
      delay: origin.entry ? 120 : opening ? 85 : 130, duration: opening ? 215 : 170, easing: 'ease', fill: 'both',
    }))
  }

  // Re-measure after formula rendering, list scroll restoration or resizing.
  function track() {
    followReturn?.()
    const next = destination()
    const progress = path.effect.getComputedTiming().progress ?? 0
    if (moved(end, next) && progress < 1) {
      const current = local(frame.getBoundingClientRect())
      if (reveal) {
        const box = local(target.getBoundingClientRect())
        reveal.effect.setKeyframes([
          { clipPath: inset(current, box), offset: progress },
          { clipPath: inset(next, box), offset: 1 },
        ])
      }
      path.effect.setKeyframes([
        { ...panelFrame(current, surface(frame)), offset: progress },
        { ...outline(next), offset: 1 },
      ])
      end = next
    }
    raf = view.requestAnimationFrame(track)
  }
  path.onfinish = finish
  raf = view.requestAnimationFrame(track)
  timer = view.setTimeout(finish, timing.duration + 80)
  media.addEventListener('change', finish)
  focusRegion.addEventListener('focusin', finish)
  return cancel
}

export function move(shell, source, opening, done = () => {}) {
  const view = shell.ownerDocument.defaultView
  const media = view.matchMedia('(prefers-reduced-motion: reduce)')
  // Sample both strokes before cancelling an interrupted transition.
  const chevron = Array.from(source.strokes || [], (stroke, i) => {
    const from = view.getComputedStyle(stroke).rotate
    const to = (i === 0 ? 35 : -35) * (opening ? -1 : 1) + 'deg'
    stroke.style.rotate = to
    return { stroke, from, to }
  })
  // Keep the underlying color at the destination. Cancelling the fill effect
  // must not reveal a dark mask while React is still removing the dialog.
  const mask = shell.parentElement?.matches('.kd-overlay') ? shell.parentElement : null
  const background = mask && view.getComputedStyle(mask).backgroundColor
  mask?.classList.toggle('is-open', opening)
  if (media.matches || !shell.animate) {
    stopMotion(shell)
    return done()
  }
  const previous = flights.get(shell)
  const { menu } = source
  const fresh = opening && !previous
  const currentSurface = menu && !fresh && surface(shell)
  const contentOpacity = menu && (fresh ? 0 : view.getComputedStyle(menu.content).opacity)
  const snapshot = previous?.outline?.snapshot()
  const before = shell.getBoundingClientRect()
  const descendants = !opening && shell.matches('[aria-modal=true]') ? [...shell.querySelectorAll('[aria-modal=true]')].map(child => ({
    child, current: view.getComputedStyle(child).transform, alpha: view.getComputedStyle(child).opacity,
  })) : []
  const opacity = view.getComputedStyle(shell).opacity
  previous?.cancel()
  const base = shell.getBoundingClientRect()
  let anchor = opening ? source.initial || source.rect() : source.rect()
  if ((opening && !anchor) || !base.width || !base.height) return done()
  // Freeze the center at the instant the last anchor disappears. Continue
  // measuring through the original deadline in case an entrance returns.
  anchor ??= center(before)

  const timing = opening ? expand : collapse
  const deadline = view.performance.now() + timing.duration
  const effects = chevron.map(({ stroke, from, to }) =>
    stroke.animate({ rotate: [from, to] }, { duration: timing.duration, easing: 'ease-in-out', fill: 'both' }))
  const entry = shell.matches('[aria-modal=true]') && source.button?.()
  let outline = entry && entry === source.element()
    ? handoff(shell, entry, opening, timing, snapshot) : null
  let frame, timer, path, fade
  function fadeTo(value, duration) {
    const from = view.getComputedStyle(shell).opacity
    fade?.cancel()
    fade = shell.animate([{ opacity: from }, { opacity: value }], { duration, fill: 'both' })
  }
  function cancel() {
    outline?.remove()
    flights.delete(shell)
    view.cancelAnimationFrame(frame)
    view.clearTimeout(timer)
    media.removeEventListener('change', finish)
    fade?.cancel()
    path?.cancel()
    for (const effect of effects) effect.cancel()
  }
  function finish() {
    if (flights.get(shell)?.cancel !== cancel) return
    cancel()
    if (!opening) shell.style.visibility = 'hidden'
    done()
  }
  flights.set(shell, { cancel, get outline() { return outline } })
  media.addEventListener('change', finish)
  function travel(from, layout, duration) {
    const options = { duration, easing: timing.easing, fill: 'both' }
    path = shell.animate([
      { transform: transform(layout, from) },
      { transform: opening ? 'none' : transform(layout, anchor) },
    ], options)
    outline?.travel(from, opening ? layout : anchor, options)
    path.onfinish = event => { if (event.target === path) finish() }
  }
  if (menu) {
    const anchorNode = source.element()
    if (opening && (!anchorNode || !menu.layout())) return finish()
    const entryStyle = anchorNode ? surface(anchorNode) : { ...currentSurface, borderWidth: '0px' }
    let destination = opening ? surface(shell) : entryStyle
    let target = opening ? menu.layout() : anchor
    if (!opening) {
      menu.expose(anchor, entryStyle.borderRadius)
      if (!anchor.width) fadeTo(0, timing.duration)
    } else if (+opacity < 1) fadeTo(1, timing.duration)
    path = shell.animate([
      panelFrame(fresh ? anchor : before, fresh ? entryStyle : currentSurface),
      panelFrame(target, destination),
    ], { ...timing, fill: 'both' })
    path.onfinish = finish
    effects.push(menu.content.animate({ opacity: [contentOpacity, opening ? 1 : 0] }, {
      duration: opening ? 240 : 120, easing: opening ? 'ease' : 'ease-out',
      delay: fresh ? 90 : 0, fill: 'both',
    }))
    // Redirect from the displayed frame without restarting the clock or arrow.
    function followMenu() {
      const node = !opening && source.element()
      const next = opening ? menu.layout() : visibleRect(node)
        || (target.width ? center(shell.getBoundingClientRect()) : target)
      const style = opening ? destination : node ? surface(node)
        : { ...destination, borderWidth: '0px' }
      if (Boolean(next.width) !== Boolean(target.width)) fadeTo(next.width ? 1 : 0, Math.max(0, deadline - view.performance.now()))
      const changed = moved(target, next) || Object.keys(style).some(key => style[key] !== destination[key])
      const progress = path.effect.getComputedTiming().progress ?? 0
      if (changed && progress < 1) {
        if (!opening) menu.expose(next, style.borderRadius)
        path.effect.setKeyframes([
          { ...panelFrame(shell.getBoundingClientRect(), surface(shell)),
            borderWidth: view.getComputedStyle(shell).borderWidth, offset: progress },
          { ...panelFrame(next, style), offset: 1 },
        ])
        target = next
        destination = style
      }
      frame = view.requestAnimationFrame(followMenu)
    }
    frame = view.requestAnimationFrame(followMenu)
  } else {
    travel(fresh ? anchor : before, base, timing.duration)
    if (!opening && !outline) fadeTo(0, source.descendant ? 210 : timing.duration)
    if (opening && (!outline || +opacity < 1)) effects.push(shell.animate([{ opacity: fresh ? 0.15 : opacity },
      { opacity: 1 }], { duration: 200, fill: 'both' }))
  }
  if (mask) {
    effects.push(mask.animate([{ backgroundColor: background },
      { backgroundColor: view.getComputedStyle(mask).backgroundColor }], { duration: 200, fill: 'both' }))
  }
  if (!opening && !menu) {
    // Top-layer listboxes do not inherit their dialog's transform. They follow
    // the same viewport target and disappear before the parent hands off focus.
    for (const list of shell.querySelectorAll('.kd-dropdown-list[aria-hidden=false],.kd-dropdown-list[data-returning]')) {
      move(list, { rect: () => anchor, descendant: true }, false)
      effects.push({ cancel: () => stopMotion(list) })
    }
    // Children inherit the parent's transform. Expand their local bounds to the
    // parent footprint so the whole branch converges on one viewport rectangle.
    for (const { child, current, alpha } of descendants) {
      stopMotion(child)
      const box = child.getBoundingClientRect()
      if (!box.width || !box.height) continue
      effects.push(child.animate([{ transform: current }, { transform: transform(box, before) }],
        { ...collapse, fill: 'both' }), child.animate([{ opacity: alpha }, { opacity: 0 }],
        { duration: 210, fill: 'both' }))
    }
    let layout = base
    function track() {
      const remaining = deadline - view.performance.now()
      if (remaining <= 0) return
      const current = shell.getBoundingClientRect()
      const next = source.rect() || (anchor.width ? center(current) : anchor)
      const button = shell.matches('[aria-modal=true]') && source.button?.()
      const transfer = button && button === source.element()
      const changed = Boolean(transfer) !== Boolean(outline)
      if (changed) {
        outline?.remove()
        outline = transfer ? handoff(shell, button, false, { duration: remaining }) : null
        fadeTo(transfer ? 1 : 0, remaining)
      }
      // Read untransformed bounds without disturbing the running animation.
      const matrix = new view.DOMMatrixReadOnly(view.getComputedStyle(shell).transform)
      if (!matrix.a || !matrix.d) return
      const box = { left: current.left - matrix.e, top: current.top - matrix.f,
        width: current.width / matrix.a, height: current.height / matrix.d }
      if (changed || moved(next, anchor) || moved(box, layout)) {
        path.cancel()
        anchor = next
        layout = box
        travel(current, layout, remaining)
      }
      frame = view.requestAnimationFrame(track)
    }
    frame = view.requestAnimationFrame(track)
  }
  timer = view.setTimeout(finish, timing.duration + 80)
}

// Lock siblings all the way up to the plugin boundary, including during return.
// The backdrop remains hit-testable even once its color is transparent.
export function lockDialog(node, source) {
  const page = node.parentElement.closest('[aria-modal=true],.kd-page')
  const document = node.ownerDocument
  const siblings = new Set()
  // The trigger belongs to the dialog lifetime, including the open state,
  // reduced motion and reversals. Only its paint is suppressed.
  let origin
  function sync() {
    if (!page.contains(node)) return
    const button = source.button()
    if (origin !== button) {
      origin?.removeAttribute('data-kd-origin')
      origin = button
      origin?.setAttribute('data-kd-origin', '')
    }
    for (let branch = node; branch !== page; branch = branch.parentElement) {
      for (const sibling of branch.parentElement.children) {
        if (sibling === branch || sibling.tagName === 'STYLE') continue
        siblings.add(sibling)
        sibling.inert = true
      }
    }
  }
  const blockBackground = event => {
    if (!top()) return
    if (!node.contains(event.target) || node.hasAttribute('data-returning')) event.preventDefault()
  }
  const top = () => !node.querySelector('[aria-modal=true]:not([inert])')
  const contain = event => {
    if (top() && !node.contains(event.target)) {
      event.preventDefault()
      node.focus({ preventScroll: true })
    }
  }
  const suppress = event => {
    if (!node.hasAttribute('data-returning')) return
    event.preventDefault()
    event.stopPropagation()
  }
  node.addEventListener('keydown', suppress, true)
  node.addEventListener('click', suppress, true)
  const events = ['wheel', 'touchmove']
  for (const type of events) page.addEventListener(type, blockBackground, { capture: true, passive: false })
  sync()
  const observer = new document.defaultView.MutationObserver(sync)
  observer.observe(page, { childList: true, subtree: true })
  document.addEventListener('focusin', contain, true)
  if (top()) node.focus({ preventScroll: true })
  return {
    sync,
    release() {
      observer.disconnect()
      origin?.removeAttribute('data-kd-origin')
      node.removeEventListener('keydown', suppress, true)
      node.removeEventListener('click', suppress, true)
      for (const type of events) page.removeEventListener(type, blockBackground, true)
      document.removeEventListener('focusin', contain, true)
      for (const sibling of siblings) sibling.inert = false
    },
  }
}
