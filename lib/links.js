export function safeHttpUrl(value) {
  if (typeof value !== 'string' || /[\u0000-\u001f\u007f\\]/.test(value)) return ''
  const text = value.trim()
  if (!/^https?:\/\//i.test(text)) return ''
  try {
    const url = new URL(text)
    return url.username || url.password ? '' : text
  } catch {
    return ''
  }
}
