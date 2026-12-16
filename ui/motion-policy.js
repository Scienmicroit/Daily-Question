export const motionDefaults = { reduced: false, cardOpen: true, cardClose: true, menuOpen: true, menuClose: true, numbers: true, speed: 1 }
const storageKey = 'daily-question.motion.v1'

export function loadMotion(window) {
  const result = { ...motionDefaults }
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey))
    for (const key of Object.keys(result)) {
      if (typeof result[key] === 'boolean' && typeof saved?.[key] === 'boolean') result[key] = saved[key]
    }
    if (Number.isFinite(saved?.speed) && saved.speed >= .5 && saved.speed <= 2) result.speed = Math.round(saved.speed * 20) / 20
  } catch { /* Storage is optional in embedded views. */ }
  return result
}

export function saveMotion(window, value) {
  try { window.localStorage.setItem(storageKey, JSON.stringify(value)) } catch { /* Keep the in-memory preferences. */ }
}

// Read the owning page at the start of each transition, including top-layer popovers.
export function motionPolicy(node, action) {
  const page = node.closest?.('.kd-page')
  const media = node.ownerDocument.defaultView.matchMedia('(prefers-reduced-motion: reduce)')
  const disabled = action && page?.dataset.motionOff?.split(' ').includes(action)
  return {
    reduced: media.matches || !!page?.hasAttribute('data-reduce-motion') || disabled,
    scale: 1 / (Number(page?.dataset.motionSpeed) || 1),
    watch(finish) {
      media.addEventListener('change', finish)
      page?.addEventListener('kd-reduce-motion', finish)
      if (action === 'numbers') page?.addEventListener('kd-stop-numbers', finish)
    },
    unwatch(finish) {
      media.removeEventListener('change', finish)
      page?.removeEventListener('kd-reduce-motion', finish)
      if (action === 'numbers') page?.removeEventListener('kd-stop-numbers', finish)
    },
  }
}
