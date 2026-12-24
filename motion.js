// Anchorback Motion v1.0.6 · PAT-001/002, MOT-001/002.
const reduce = matchMedia('(prefers-reduced-motion: reduce)')
const expand = { duration: 400, easing: 'cubic-bezier(.34,1.2,.64,1)' }
const collapse = { duration: 300, easing: 'ease-out' }

function viewerMotion(dialog, image, play) {
  const shell = dialog.querySelector('.shell')
  const bounds = dialog.querySelector('.bounds')
  const media = dialog.querySelector('.media')
  const shade = dialog.querySelector('.shade')
  const face = dialog.querySelector('.source-face')
  const close = dialog.querySelector('button')
  let entry, flight, surface

  function visible(node) {
    if (!node?.isConnected || !node.getClientRects().length ||
        getComputedStyle(node).visibility !== 'visible') return false
    for (let el = node; el; el = el.parentElement) {
      if (!el.classList.contains('origin-away') && Number(getComputedStyle(el).opacity) === 0) return false
    }
    const r = node.getBoundingClientRect()
    const v = window.visualViewport
    const x = v?.offsetLeft || 0, y = v?.offsetTop || 0
    return r.width > 0 && r.height > 0 && r.right > x && r.bottom > y &&
      r.left < x + (v?.width || innerWidth) && r.top < y + (v?.height || innerHeight)
  }
  const backup = () => document.querySelector(entry === play ? '.actions a' : '.tour [aria-pressed="true"]')
  const anchor = () => [entry, backup()].find(visible)

  function box(node) {
    const {left,top,width,height} = node.getBoundingClientRect()
    const {borderRadius,backgroundColor,boxShadow,borderColor,borderWidth} = node === bounds ? surface : getComputedStyle(node)
    return {left:left+'px',top:top+'px',width:width+'px',height:height+'px',borderRadius,
      backgroundColor,boxShadow,borderColor,borderWidth,opacity:1,scale:'1'}
  }
  function current() {
    const style = getComputedStyle(shell)
    // Read unscaled geometry, including when the fallback shrink is interrupted.
    const state = box(shell)
    for (const key of ['left','top','width','height','scale','opacity']) state[key] = style[key]
    return state
  }
  function transition(opening, origin) {
    if (!opening && (!dialog.open || flight?.opening === false)) return
    const fresh = opening && !dialog.open
    if (fresh) {
      entry = origin
      face.replaceChildren(...[...entry.childNodes].map(child => child.cloneNode(true)))
      face.style.color = getComputedStyle(entry).color
      dialog.showModal()
      surface = box(shell)
      entry.classList.add('origin-away')
      close.focus({preventScroll:true})
    }
    const target = () => opening ? bounds : anchor()
    let end = target()
    const opacity = element => Number(getComputedStyle(element).opacity)
    const cover = fresh ? 0 : opacity(shade)
    const content = fresh ? 0 : opacity(media)
    const label = fresh ? 1 : opacity(face)
    const start = fresh ? box(entry) : flight ? current() : box(bounds)
    flight?.stop()
    const timing = opening ? expand : collapse
    const effects = []
    let frame, timer
    function stop() {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      reduce.removeEventListener('change', finish)
      for (const effect of effects) effect.cancel()
      shell.classList.remove('moving')
      flight = null
    }
    function finish() {
      if (flight?.finish !== finish) return
      stop()
      if (opening) return
      const focus = anchor() || [entry, backup(), document.querySelector('.brand')].find(
        el => el?.getClientRects().length && getComputedStyle(el).visibility === 'visible'
      )
      entry.classList.remove('origin-away')
      face.replaceChildren()
      dialog.close()
      if (focus && focus !== document.activeElement) focus.focus({preventScroll:true})
    }
    flight = {opening, stop, finish}
    if (reduce.matches || !shell.animate) return finish()
    reduce.addEventListener('change', finish)
    shell.classList.add('moving')
    const animate = (element, frames, options) => {
      const effect = element.animate(frames, {...options,fill:'both'})
      effects.push(effect)
      return effect
    }
    const shrink = state => ({...state, scale:'0',opacity:0})
    let to = end ? box(end) : shrink(start)
    const path = animate(shell, [start,to], timing)
    animate(media, [{opacity:content},{opacity:opening?1:0}], opening
      ? {delay:fresh?120:0,duration:240,easing:'ease'} : {duration:120,easing:'ease-out'})
    animate(shade, opening ? [{opacity:cover},{opacity:1}]
      : [{opacity:cover},{opacity:cover,offset:.45,easing:'ease-out'},{opacity:0,offset:.9},{opacity:0}],
      opening ? {duration:200,easing:'ease-out'} : {duration:300})
    const handoff = animate(face, opening ? [{opacity:label},{opacity:0}]
      : [{opacity:label},{opacity:label,offset:.68,easing:'ease-out'},{opacity:end===entry?1:0}],
      {duration:opening?120:300})
    // Retarget from the displayed frame without restarting the original clock.
    function track() {
      if (flight?.finish !== finish) return
      const next = target()
      const dest = next ? box(next) : to
      const progress = path.effect.getComputedTiming().progress
      if (progress != null && progress < 1 && (next !== end ||
          ['left','top','width','height'].some(key => dest[key] !== to[key]))) {
        const here = current()
        to = next ? dest : shrink(here)
        path.effect.setKeyframes([{...start,offset:0},{...here,offset:Math.max(0,progress)},{...to,offset:1}])
        if (!opening && next !== end) {
          const offset = Math.max(progress,.68)
          const alpha = opacity(face)
          handoff.effect.setKeyframes([{opacity:alpha,offset:0},{opacity:alpha,offset},{opacity:next===entry?1:0}])
        }
        end = next
      }
      frame = requestAnimationFrame(track)
    }
    frame = requestAnimationFrame(track)
    path.onfinish = finish
    timer = setTimeout(finish, timing.duration + 80)
  }
  close.onclick = () => transition(false)
  dialog.oncancel = event => { event.preventDefault(); transition(false) }
  dialog.onkeydown = event => {
    if (event.key === 'Escape') {
      event.preventDefault()
      if (!event.repeat) transition(false)
    }
  }
  const first = dialog.querySelector('.before')
  const last = dialog.querySelector('.after')
  first.onfocus = () => (dialog.classList.contains('movie') ? dialog.querySelector('video') : dialog.querySelector('.zoom')).focus({preventScroll:true})
  last.onfocus = () => close.focus({preventScroll:true})
  dialog.onpointerdown = event => {
    if (event.target === shade) event.preventDefault()
  }
  return movie => transition(true, movie ? play : image)
}

// MOT-003. Only the units position changes in the three-question sample.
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


// Keep the old face in front until its trailing edge clears the stack.
function sendToBack(deck, outgoing) {
  const cards = [...deck.children]
  const start = cards.map(card => getComputedStyle(card).transform)
  deck.append(outgoing)
  if (reduce.matches || !outgoing.animate) return

  const clear = {transform:'translate(-106%, -3%) rotate(-5deg) scale(.95)', offset:.46}
  cards.forEach((card, i) => {
    const layer = Number(getComputedStyle(card).zIndex)
    // A rapid second turn must let the previous card clear the edge first.
    if (card !== outgoing && layer > 3) {
      const frames = card.turn.effect.getKeyframes()
      frames[0].zIndex = frames[1].zIndex = layer + 1
      frames[2].zIndex = frames[3].zIndex = cards.length - i + 1
      card.turn.effect.setKeyframes(frames)
      return
    }
    card.turn?.cancel()
    const from = {transform:start[i]}
    // The implicit end transform tracks the card's current place in the deck.
    card.turn = card === outgoing ? card.animate([
      {...from, zIndex:4, easing:'cubic-bezier(.32,0,.34,1)'},
      {...clear, zIndex:4},
      {...clear, zIndex:0, easing:'cubic-bezier(.24,0,.2,1)'},
      {zIndex:0}
    ], 600) : card.animate([from, {}], expand)
  })
}

function pageNumber(value) {
  const node = document.querySelector('#number')
  const slot = node.querySelector('.digit')
  const next = String(value)
  const previous = slot.dataset.value || slot.textContent
  slot.dataset.value = next
  node.setAttribute('aria-label', '第 ' + next + ' 题，共 3 题')
  if (previous === next) return
  const direction = value > Number(previous) ? 1 : -1
  const faces = new Map()
  for (const face of slot.children) {
    const style = getComputedStyle(face)
    const matrix = new DOMMatrixReadOnly(style.transform)
    const em = parseFloat(style.fontSize)
    faces.set(face.textContent, [0,-direction*matrix.m42/em,matrix.a,+style.opacity,(parseFloat(style.filter.slice(5))||0)/em])
  }
  const settle = () => {
    if (slot.finish === settle) {
      slot.textContent = next
      reduce.removeEventListener('change', settle)
      slot.finish = null
    }
  }
  slot.finish?.()
  slot.finish = settle
  if (reduce.matches || !slot.animate) return settle()
  if (!faces.size) faces.set(previous,null)
  if (!faces.has(next)) faces.set(next,null)
  slot.replaceChildren()
  reduce.addEventListener('change', settle)
  for (const [digit,sample] of faces) {
    const face = document.createElement('span')
    face.textContent = digit
    slot.append(face)
    const curve = digit === next ? digitIn : digitOut
    const end = curve.at(-1)
    const channel = (value,i) => sample ? end[i]+(sample[i]-end[i])*(value-end[i])/(curve[0][i]-end[i]) : value
    const frames = curve.map(([ms,y,scale,alpha,blur])=>({
      offset:ms/600, transform:'translateY('+(-direction*channel(y,1))+'em) scale('+channel(scale,2)+')',
      opacity:channel(alpha,3), filter:'blur('+channel(blur,4)+'em)'
    }))
    const effect = face.animate(frames,{duration:600,fill:'both'})
    if (digit === next) effect.onfinish = settle
  }
}

// Inline disclosures stay in the document flow and expand from their own heading.
function disclose(button, panel, open, details) {
  const start = panel.getBoundingClientRect().height
  const alpha = start ? getComputedStyle(panel).opacity : 0
  panel.effect?.cancel()
  panel.effect = null
  if (details) details.open = true
  panel.hidden = false
  button.setAttribute('aria-expanded', open)
  const done = () => {
    if (details) details.open = open
    else panel.hidden = !open
    panel.effect = null
  }
  if (reduce.matches || !panel.animate) return done()
  panel.effect = panel.animate([
    {height:start+'px',opacity:alpha},{height:(open?panel.scrollHeight:0)+'px',opacity:open?1:0}
  ], open?expand:collapse)
  const animation = panel.effect
  const finish = () => { if (panel.effect === animation) done() }
  const settle = () => animation.finish()
  reduce.addEventListener('change', settle)
  animation.onfinish = finish
  animation.finished.catch(() => {}).finally(() => reduce.removeEventListener('change', settle))
}

let scrollFrame
function stopScroll() { cancelAnimationFrame(scrollFrame) }
for (const type of ['wheel','pointerdown','keydown','popstate','touchstart']) {
  window.addEventListener(type,stopScroll,{passive:true})
}
document.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#"]')
  if (!link || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  const target = document.getElementById(link.hash.slice(1))
  if (!target) return
  event.preventDefault()
  stopScroll()
  const start = scrollY
  const top = target.getBoundingClientRect().top + start - (parseFloat(getComputedStyle(target).scrollMarginTop)||0) - 24
  const end = Math.max(0, Math.min(top,document.documentElement.scrollHeight-innerHeight))
  if (location.hash !== link.hash) history.pushState(null,'',link.hash)
  target.focus({preventScroll:true})
  const then = performance.now()
  function step(now) {
    const p = reduce.matches ? 1 : Math.min(1,Math.max(0,(now-then)/550))
    scrollTo(0,start+(end-start)*(1-(1-p)**3))
    if (p<1) scrollFrame=requestAnimationFrame(step)
  }
  step(then)
})
