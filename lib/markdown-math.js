const BARE_MATH_START = /[A-Za-z0-9\\({+\-\p{Script=Greek}∂∫∑√]/u
export const BARE_MATH_BOUNDARY = /[\s\p{Script=Han}\u3000-\u303f\uff01-\uff65:;,!?]/u
const BARE_MATH_RUN = /(?:[A-Za-z0-9 \t\\{}()[\]^_+\-=−/,|<>'\p{Script=Greek}∂∫∑√∞≤≥≠±×·]|\.(?=\d))+/uy
const BARE_MATH_SIGNAL = /\\(?:(?:[dtc]?frac|boxed|fbox)(?=\s*\{)|sqrt(?=\s*[\[{])|(?:i{0,2}int|oint|sum|prod|lim|sin|cos|tan|log|ln|leq?|geq?|neq?|infty|pi|theta|alpha|beta|gamma|nabla|partial|times|cdot|pm)(?![A-Za-z]))|[A-Za-z0-9)}\]]\^(?=[\w{\\+\-\p{Script=Greek}])|[∂∫∑√≤≥≠]|[A-Za-z]_\{|\bO\(\s*[\w(]/u
export const BARE_MATH_FUNCTION = /(?<![\\A-Za-z])(?:sin|cos|tan|cot|ln|log)(?=\s+(?:[A-Za-z](?![A-Za-z])|[\p{Script=Greek}\d(]))/gu
const MATH_WORDS = new Set(['sin', 'cos', 'tan', 'cot', 'lim', 'log', 'ln', 'exp', 'det', 'dim', 'min', 'max', 'Cov', 'Var'])

export function hasBareMath(text) {
  return BARE_MATH_SIGNAL.test(text) || text.search(BARE_MATH_FUNCTION) !== -1
}

// 没有定界符的旧内容只在边界和数学记号都明确时交给 MathJax。
export function bareMathAt(text, index) {
  if (!BARE_MATH_START.test(text[index]) || (index > 0 && !BARE_MATH_BOUNDARY.test(text[index - 1]))) return ''
  if (text[index] === '\\' && /[A-Za-z]:$/.test(text.slice(Math.max(0, index - 2), index))) return ''
  BARE_MATH_RUN.lastIndex = index
  const run = BARE_MATH_RUN.exec(text)?.[0] || ''
  const candidate = run.split(/\\[([]|\[[^\]]*\]\(|__/, 1)[0].trimEnd().replace(/(?<!\\),$/, '').trimEnd()
  if (!hasBareMath(candidate)) return ''

  let braces = 0
  for (const [token] of candidate.matchAll(/\\[A-Za-z]+|\\.|[A-Za-z]+|[{}]/g)) {
    if (token === '{') braces++
    else if (token === '}') { if (--braces < 0) return '' }
    else if (/^[A-Za-z]{3,}$/.test(token) && !MATH_WORDS.has(token)) return ''
  }
  return braces === 0 ? candidate : ''
}
