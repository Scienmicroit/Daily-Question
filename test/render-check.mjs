import { createMarkdown } from '../ui/markdown.js'
import { createClient } from '../ui/app.js'
import { createStudyMemoryPage } from '../ui/study-memory.js'

const h = (type, props, ...children) => ({ type, props: props || {}, children: children.flat(9) })
function useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}] }
const window = { MathJax: {} }
function factory(h, useState, useMemo, useEffect, useRef, useCallback) {
  return createMarkdown({ createElement: h, useState, useMemo, useEffect, useRef, useCallback }, { window })
}
const api = factory(h, useState, (fn) => fn(), () => {}, (v) => ({ current: v }), (fn) => fn)
const { inlineNodes, renderBlocks, mathState } = api

let failures = 0
function check(name, condition, detail = '') {
  if (condition) console.log(`ok   ${name}`)
  else { failures += 1; console.log(`FAIL ${name} :: ${detail}`) }
}

function walk(node, visit) {
  if (node === null || node === undefined) return
  if (Array.isArray(node)) { for (const item of node) walk(item, visit); return }
  if (typeof node === 'object') {
    visit(node)
    for (const child of node.children || []) walk(child, visit)
  }
}

function textOf(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string') return node
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'object') return (node.children || []).map(textOf).join('')
  return ''
}

/** 取出送进 MathJax 的 TeX 和 display 标记。 */
function texOf(node) {
  let first
  walk(node, (n) => { if (n.type === api.MathFormula) first ??= n.props })
  if (!first) return null
  return { ...first, className: api.MathFormula(first).props.className }
}

mathState.status = 'ready'

// ---- 公式 ----
const inline = texOf(inlineNodes('斜率 $k=\\frac{1}{2}$ 与法线'))
check('行内公式交给 MathJax', inline && inline.tex === 'k=\\frac{1}{2}' && inline.display === false, JSON.stringify(inline))
check('行内公式用 kd-math 包裹', inline && inline.className === 'kd-math', inline && inline.className)

const displayMath = texOf(renderBlocks('$$\\int_0^1 x^2 dx$$'))
check('公式块用 kd-mathblock', displayMath && displayMath.className === 'kd-mathblock', displayMath && displayMath.className)
check('公式块标记为 display', displayMath && displayMath.display === true, JSON.stringify(displayMath))

const arrow = texOf(inlineNodes('$a \\Longleftrightarrow b$'))
check('长箭头原样交给 MathJax（不再自己映射）', arrow.tex.includes('\\Longleftrightarrow'), arrow.tex)

const boxed = texOf(inlineNodes('$\\boxed{x=1}$'))
check('\\boxed 原样交给 MathJax', boxed.tex.includes('\\boxed'), boxed.tex)

const lineBreak = texOf(renderBlocks('$$a\\\\b$$'))
check('公式块里的裸 \\\\ 包进 \\displaylines', lineBreak.tex.startsWith('\\displaylines{'), lineBreak.tex)

const alignedBreak = texOf(renderBlocks('$$\\begin{aligned}a\\\\b\\end{aligned}$$'))
check('环境里的 \\\\ 不会被再包一层', !alignedBreak.tex.includes('\\displaylines'), alignedBreak.tex)

const parenDelim = texOf(inlineNodes('行内 \\(a+b\\) 结束'))
check('\\( \\) 定界符', parenDelim && parenDelim.tex === 'a+b' && parenDelim.display === false, JSON.stringify(parenDelim))

const bracketDelim = texOf(renderBlocks('\\[a+b\\]'))
check('\\[ \\] 定界符按公式块处理', bracketDelim && bracketDelim.display === true, JSON.stringify(bracketDelim))

const dangling = inlineNodes('价格 $5 与 $6 不是公式')
check('不闭合的 $ 不会吃掉正文', textOf(dangling).includes('价格'), textOf(dangling))

const prefix = renderBlocks('解 $x^2$。')
const appended = renderBlocks('解 $x^2$。接着')
check('追加文字复用父段落与已完成公式', prefix[0].props.key === appended[0].props.key && texOf(prefix).key === texOf(appended).key)
const afterMath = renderBlocks('\\[x\\]后文')
check('块公式同行后文单独渲染', texOf(afterMath)?.tex === 'x' && textOf(afterMath) === '后文')
const linked = inlineNodes('[词条](https://example.org/A_(B))')
check('保留 URL 成对括号', linked[0].props?.href === 'https://example.org/A_(B)' && textOf(linked) === '词条')
const cells = []
walk(renderBlocks('| 代码 | 公式 | 转义 |\n| --- | --- | --- |\n| `a|b` | $|x|$ | A\\|B |'), node => {
  if (node.type === 'td') cells.push(node)
})
check('表格保护代码、绝对值和转义竖线', cells.length === 3 && textOf(cells[0]) === 'a|b'
  && texOf(cells[1])?.tex === '|x|' && textOf(cells[2]) === 'A|B')
const nested = renderBlocks('- 父\n  1. 子\n     - 孙\n- 同级')[0]
check('多级有序和无序列表嵌套', nested.children.length === 2 && nested.children[0].children[1]?.type === 'ol'
  && nested.children[0].children[1]?.children[0].children[1]?.type === 'ul')

// ---- Markdown ----
const doc = renderBlocks([
  '# 标题',
  '',
  '普通段落，**加粗**、*斜体*、`代码`、[链接](https://example.com)。',
  '',
  '- 项目一',
  '- 项目二',
  '',
  '> 引用',
  '',
  '```js',
  'const a = 1',
  '```',
].join('\n'))
const types = []
walk(doc, (n) => { if (n.type) types.push(n.type) })
check('标题', types.some((t) => /^h[1-6]$/.test(t)), types.join(','))
check('段落与列表', types.includes('p') && types.includes('ul') && types.includes('li'), types.join(','))
check('引用与代码块', types.includes('blockquote') && types.includes('pre'), types.join(','))
check('粗体斜体与行内代码', types.includes('strong') && types.includes('em') && types.includes('code'), types.join(','))
check('链接', types.includes('a'), types.join(','))

const codeText = 'int F(int n) {\n  puts("<script>\\n\\t");\n  return n + 1;\n}'
for (const [language, requiredTokens] of [['C', ['keyword', 'function', 'string', 'operator', 'number']],
  ['python', ['builtin', 'string', 'operator', 'number']], ['unknown-lang', []], ['', []]]) {
  const blocks = renderBlocks(['```' + language, codeText, '```'].join('\n'))
  let code
  const tokens = new Set()
  walk(blocks, (node) => {
    if (node.type === 'code') code = node
    if (node.type === 'span') node.props.className?.split(' ').forEach((token) => tokens.add(token))
  })
  check(`代码围栏按语言着色并保留原文（${language || '无语言'}）`,
    textOf(code) === codeText && (requiredTokens.length ? requiredTokens.every((token) => tokens.has(token)) : tokens.size === 0))
}
const quotedCode = renderBlocks(['> ~~~c', '>   puts("<b>\\n");', '> ~~~'].join('\r\n'))
let quotedCodeNode
walk(quotedCode, (node) => { if (node.type === 'code') quotedCodeNode = node })
check('引用中的代码保留缩进、反斜杠和 HTML 字面文本', textOf(quotedCodeNode) === '  puts("<b>\\n");')

for (const url of ['javascript:alert%281%29', 'JaVaScRiPt:alert%281%29', 'java\tscript:alert%281%29',
  'data:text/html;base64,PHNjcmlwdD4=', 'file:///private.txt', 'vbscript:evil', '//example.com/page', '/\\example.com/page']) {
  const nodes = inlineNodes(`[危险链接](${url})`)
  check(`阻止 Markdown 链接 ${JSON.stringify(url)}`, !nodes.some((node) => node?.type === 'a') && textOf(nodes) === '危险链接')
}
for (const url of ['http://example.com/page', 'https://example.com/page', 'mailto:help@example.com', './guide', '#topic']) {
  check(`保留 Markdown 链接 ${url}`, inlineNodes(`[链接](${url})`)[0]?.props?.href === url)
}
for (const url of ['javascript:alert%281%29', 'data:image/svg+xml;base64,PHN2Zz4=', 'file:///private.png']) {
  check(`阻止 Markdown 图片 ${url}`, textOf(inlineNodes(`![图片说明](${url})`)) === '图片说明')
}
for (const url of ['https://example.com/diagram.png', 'data:image/png;base64,iVBORw0KGgo=']) {
  const [node] = inlineNodes(`![图](${url})`)
  check(`保留 Markdown 图片 ${url}`, node?.type?.(node.props)?.props?.src === url)
}

const table = renderBlocks('| a | b |\n| --- | --- |\n| 1 | 2 |')
const tableTags = []
walk(table, (n) => { if (n.type) tableTags.push(n.type) })
check('表格', tableTags.includes('table') && tableTags.includes('th') && tableTags.includes('td'), tableTags.join(','))

// ---- 文本清洗 ----
const literalBreak = renderBlocks('段落一\\n\\n段落二')
check('字面量 \\n\\n 还原成两个段落', literalBreak.length === 2
  && literalBreak.every((block) => block && block.type === 'p'), String(literalBreak.length))
const nabla = renderBlocks('$\\nabla f$')
check('\\nabla 不会被当成换行', texOf(nabla).tex === '\\nabla f', JSON.stringify(texOf(nabla)))

const greenAnswer = '\\frac{e^\\pi+1}{2}'
const greenSteps = '令 P=2xy^3-y^2\\cos x，Q=3x^2y^2-2y\\sin x+e^x。则 Q_x-P_y=e^x。由格林公式，沿正向边界的积分为 \\iint_D e^x\\,dA。区域 D 为 0\\le x\\le\\pi,\\ 0\\le y\\le \\sin x，故 I=\\int_0^\\pi e^x\\sin x\\,dx=\\left[\\frac{e^x}{2}(\\sin x-\\cos x)\\right]_0^\\pi=\\frac{e^\\pi+1}{2}。'
const mathSpans = (nodes) => {
  const tex = []
  walk(nodes, (node) => { if (node.type === api.MathFormula) tex.push(node.props.tex) })
  return tex
}
check('答案模式将旧版裸分式送入 MathJax，普通 Markdown 仍要求定界符',
  mathSpans(renderBlocks(greenAnswer, { allowBareMath: true }))[0] === greenAnswer && !mathSpans(renderBlocks(greenAnswer)).length)
const greenBlocks = renderBlocks(greenSteps, { allowBareMath: true })
check('恢复有中文上下文的六段推导，保留标点和正文',
  mathSpans(greenBlocks).join('\n') === [
    'P=2xy^3-y^2\\cos x', 'Q=3x^2y^2-2y\\sin x+e^x', 'Q_x-P_y=e^x', '\\iint_D e^x\\,dA',
    '0\\le x\\le\\pi,\\ 0\\le y\\le \\sin x',
    'I=\\int_0^\\pi e^x\\sin x\\,dx=\\left[\\frac{e^x}{2}(\\sin x-\\cos x)\\right]_0^\\pi=\\frac{e^\\pi+1}{2}',
  ].join('\n') && textOf(greenBlocks).includes('。由格林公式，沿正向边界的积分为'))
const mixedAnswer = renderBlocks([
  'I. $y^2$，II. x^3，III. \\(\\frac{1}{2}\\)。',
  '代码为 `x^2`，路径为 C:\\alpha\\main.txt，变量名 file_count。',
  '', '~~~text', '\\frac{1}{2}', '~~~',
].join('\n'), { allowBareMath: true })
check('显式定界符正常解析，保留编号、代码、路径和普通文本',
  mathSpans(mixedAnswer).join('|') === 'y^2|x^3|\\frac{1}{2}'
  && /I\.\s*，II\.\s*，III\./.test(textOf(mixedAnswer))
  && textOf(mixedAnswer).includes('x^2，路径为 C:\\alpha\\main.txt，变量名 file_count。')
  && textOf(mixedAnswer).endsWith('\\frac{1}{2}'))
const judgeNote = '正确计算为 Q_x-P_y=e^x，积分得 (e^π+1)/2。偏导数为 ∂Q/∂x 与 ∂P/∂y，注意区分 cos x 和 sin x。'
check('旧校验记录可渲染指数、分式、偏导与三角函数',
  mathSpans(renderBlocks(judgeNote, { allowBareMath: true })).join('|')
    === 'Q_x-P_y=e^x|(e^π+1)/2|∂Q/∂x|∂P/∂y|\\cos x|\\sin x')

// ---- 引擎未就绪 / 失败 ----
mathState.status = 'loading'
const pending = inlineNodes('$x^2$')
check('引擎未就绪时先显示原文', textOf(pending).includes('x^2'), textOf(pending))
mathState.status = 'ready'

const htmlNS = 'http://www.w3.org/1999/xhtml'
const svgNS = 'http://www.w3.org/2000/svg'
const mathNS = 'http://www.w3.org/1998/Math/MathML'
function mockMathElement(namespaceURI, localName, values = {}, childNodes = []) {
  const attributes = Object.entries(values).map(([name, value]) => ({ name, value, namespaceURI: null }))
  const node = {
    namespaceURI, localName, id: values.id, attributes, childNodes, parent: null,
    querySelectorAll(selector) {
      const descendants = childNodes.flatMap((element) => [element, ...element.querySelectorAll('*')])
      if (selector === '*') return descendants
      return descendants.filter((element) => element.localName === 'path' && element.parent?.localName === 'defs' && element.id)
    },
    querySelector(name) { return this.querySelectorAll('*').find((element) => element.localName === name) },
    setAttribute(name, value) { attributes.find((attribute) => attribute.name === name).value = value },
    removeAttributeNode(attribute) { attributes.splice(attributes.indexOf(attribute), 1) },
    remove() { this.replaceWith() },
    replaceWith(...children) {
      const parent = this.parent
      parent.childNodes.splice(parent.childNodes.indexOf(this), 1, ...children)
      for (const child of children) child.parent = parent
    },
  }
  for (const child of childNodes) child.parent = node
  return node
}

for (const outcome of ['success', 'error', 'unmount']) {
  let output = null, cleanup, mounted
  const { MathFormula } = factory(h, () => [output, (value) => { output = value }], (fn) => fn(),
    (effect) => { if (!cleanup) cleanup = effect() }, () => ({}), (fn) => fn)
  const glyph = mockMathElement(svgNS, 'path', { id: 'MJX-1-TEX-x', d: 'M0 0' })
  const internalRef = mockMathElement(svgNS, 'use', { href: '#MJX-1-TEX-x' })
  const externalRef = mockMathElement(svgNS, 'use', { href: 'https://example.invalid/glyph.svg#x' })
  const foreign = mockMathElement(svgNS, 'foreignObject', {}, [mockMathElement(htmlNS, 'div')])
  const svg = mockMathElement(svgNS, 'svg', { style: 'vertical-align: -0.25ex; position: fixed', onfocus: 'test', viewBox: '0 0 10 10' }, [
    mockMathElement(svgNS, 'defs', {}, [glyph]),
    mockMathElement(svgNS, 'a', { href: 'https://example.invalid/' }, [internalRef]), externalRef, foreign,
  ])
  const assistive = mockMathElement(htmlNS, 'mjx-assistive-mml', {}, [mockMathElement(mathNS, 'math')])
  const safe = mockMathElement(htmlNS, 'mjx-container', { class: 'MathJax outside-class' }, [svg, assistive])
  window.MathJax.tex2svgPromise = async (tex, { display }) => {
    if (outcome === 'error') throw new Error('boom')
    if (tex === 'x^2' && display) return safe
  }
  const props = { tex: 'x^2', display: true }
  check('等待字形分片期间显示原文', textOf(MathFormula(props)) === 'x^2')
  if (outcome === 'unmount') cleanup()
  await new Promise((resolve) => setImmediate(resolve))
  const rendered = MathFormula(props)
  rendered.props.ref?.({ replaceChildren(node) { mounted = node } })
  check(`异步 SVG 渲染处理 ${outcome}`, outcome === 'success'
    ? mounted === safe && !rendered.props.dangerouslySetInnerHTML
    : outcome === 'error' ? rendered.children[0]?.props.className === 'kd-math-error' : output === null)
  if (outcome === 'success') {
    check('只挂载安全的数学节点，保留对齐、局部字形和辅助 MathML',
      svg.attributes.find(({ name }) => name === 'style')?.value === 'vertical-align: -0.25ex'
      && !svg.attributes.some(({ name }) => name === 'onfocus')
      && svg.childNodes.includes(internalRef) && !svg.childNodes.includes(foreign)
      && internalRef.attributes.some(({ name, value }) => name === 'href' && value === '#MJX-1-TEX-x')
      && !externalRef.attributes.some(({ name }) => name === 'href')
      && safe.querySelector('math') === assistive.childNodes[0])
  }
}

let engineScript
window.document = {
  baseURI: 'dsh-app://app/index.html',
  createElement: () => ({}),
  head: { appendChild: (script) => { engineScript = script } },
}
mathState.status = 'idle'
api.ensureMathJax()
const engine = window.MathJax
const assetRoot = 'dsh-app://app/api/daily-question/vendor/mathjax-4.1.3'
check('桌面协议下主程序和分片使用同一个离线资源根目录',
  engineScript.src === assetRoot + '/tex-svg.js'
  && engine.loader.paths.mathjax === assetRoot
  && engine.output.fontPath === assetRoot + '/newcm')
check('危险的 MathJax 扩展无法通过自动加载重新启用',
  ['html', 'action'].every((name) => engine.tex.packages['[-]'].includes(name) && engine.tex.autoload[name]?.length === 0))
engine.startup.defaultReady = () => {
  engine.startup.document = { options: { enableEnrichment: true, enableAssistiveMml: false } }
  engine.startup.output = { options: { displayOverflow: 'scale', linebreaks: { inline: true } } }
}
engine.startup.ready()
check('历史菜单偏好不再开启语音依赖或缩放长公式',
  !engine.startup.document.options.enableEnrichment
  && engine.startup.document.options.enableAssistiveMml
  && engine.startup.output.options.displayOverflow === 'overflow'
  && !engine.startup.output.options.linebreaks.inline)
mathState.status = 'failed'
check('宿主资源未加载时保留原文并提示重启',
  inlineNodes('$x$').some((node) => node?.props?.title.includes('重启 DSH 应用和宿主') && textOf(node) === 'x'))
mathState.status = 'ready'
delete window.document

// ---- 安全过滤 ----
const xss = texOf(inlineNodes('$\\href{javascript:alert(1)}{click}$'))
check('去掉 \\href（防 javascript: 链接）', !xss.tex.includes('\\href') && !xss.tex.includes('javascript:'), xss.tex)
const styled = texOf(inlineNodes('$\\style{color:red}{x}$'))
check('去掉 \\style', !styled.tex.includes('\\style'), styled.tex)
const requireTag = texOf(inlineNodes('$\\require{enclose}x$'))
check('去掉 \\require', !requireTag.tex.includes('\\require'), requireTag.tex)
const normal = texOf(inlineNodes('$\\frac{\\sqrt{2}}{2}$'))
check('正常公式不受过滤影响', normal.tex === '\\frac{\\sqrt{2}}{2}', normal.tex)

// 用实际列表组件检查批量入口、选择状态和动作回调。
let components
let stateHook = useState
let refHook = (v) => ({ current: v })
let effectHook = () => {}
const requests = []
let rpcResult = { items: [] }
let rpcResponder = null
let rpcError = null
const mockWindow = {}
const react = { createElement: h, useState: (v) => stateHook(v), useEffect: (fn, deps) => effectHook(fn, deps),
  useRef: (v) => refHook(v), useMemo: (fn) => fn(), useCallback: (fn) => fn, useId: () => 'test-id' }
components = createClient(react, { window: mockWindow, fetch: async (_, options) => {
  const payload = JSON.parse(options.body)
  requests.push(payload)
  if (rpcError) throw rpcError
  const result = rpcResponder ? await rpcResponder(payload) : rpcResult
  return { ok: true, json: async () => ({ ok: true, result }) }
} })
for (const [navigator, expectedPlatform] of [
  [{ userAgentData: { platform: 'Windows' }, platform: 'Win32' }, 'windows'],
  [{ userAgentData: { platform: 'macOS' }, platform: 'MacIntel' }, 'macos'],
  [{ platform: 'MacIntel' }, 'macos'],
  [{ platform: 'Win32' }, 'windows'],
  [{ platform: 'Linux x86_64' }, undefined],
  [undefined, undefined],
]) {
  const { Page } = createClient(react, { window: { navigator } })
  check(`代码字体平台识别（${navigator?.platform || '未知平台'}）`, Page().props['data-code-platform'] === expectedPlatform)
}
const rect = (left, top, width, height = 18) => ({ left, top, width, height, right: left + width, bottom: top + height })
function fadeFixture(textRects, svgRects = [], lineHeight = 28) {
  let index = 0, selected
  const nodes = textRects.map((rects) => ({ textContent: '示例正文', rects, parentElement: { closest: () => false } }))
  const element = {
    getBoundingClientRect: () => rect(100, 200, 600, lineHeight * 2),
    querySelectorAll: () => svgRects.map((r) => ({ getBoundingClientRect: () => r })),
    ownerDocument: {
      createTreeWalker: () => ({ nextNode: () => nodes[index++] }),
      createRange: () => ({ setStart: (node) => { selected = node }, setEnd() {}, getClientRects: () => selected.rects }),
    },
  }
  return components.previewFadePosition(element, lineHeight)
}
check('自动换行的渐隐跟随最后一行末端', JSON.stringify(fadeFixture([[rect(100, 202, 590), rect(100, 230, 540), rect(100, 258, 590)]]))
  === JSON.stringify({ top: 28, start: 468, end: 540 }))
check('手动换行后的短行也从实际末尾渐隐', JSON.stringify(fadeFixture([[rect(100, 202, 500)], [rect(100, 230, 90)], [rect(100, 258, 500)]]))
  === JSON.stringify({ top: 28, start: 18, end: 90 }))
check('最后一行是公式时使用公式外框且忽略隐藏公式', JSON.stringify(fadeFixture([[rect(100, 210, 500)]], [rect(100, 260, 240, 40), rect(100, 330, 500, 40)], 60))
  === JSON.stringify({ top: 60, start: 168, end: 240 }))
check('公式后的短文字决定渐隐末端', JSON.stringify(fadeFixture([[rect(100, 210, 500)], [rect(350, 282, 40)]], [rect(100, 260, 240, 40)], 60))
  === JSON.stringify({ top: 60, start: 218, end: 290 }))
for (const secondary of ['', '约1个月2天']) {
  const tree = components.CountdownLines({ countdown: { year: 2028, days: secondary ? 32 : 30, approx: true, lines: { secondary, target: '目标日' } } })
  check('倒计时时长行按内容显示或隐藏', tree.children.filter(Boolean).length === (secondary ? 4 : 3))
}
const estimatedCountdown = components.CountdownLines({ countdown: {
  year: 2028, days: 407, approx: true,
  lines: { secondary: '约1年1个月12天', target: '目标日：约2027年12月19日' },
} })
const [countdownTitle, countdownDays, countdownDuration, countdownTarget] = estimatedCountdown.children
check('倒计时标题与天数分行，只有天数使用加粗节点',
  textOf(countdownTitle) === '距离 2028 考研还剩'
  && textOf(countdownDays) === '约 407 天'
  && textOf(countdownDays.children.find((node) => node?.type === 'strong')) === '407')
check('倒计时时长与目标日期的数字、汉字之间加空格',
  textOf(countdownDuration) === '约 1 年 1 个月 12 天'
  && textOf(countdownTarget) === '目标日：约 2027 年 12 月 19 日')
const examDay = { year: 2027, days: 0, approx: false, lines: { target: '目标日：2026年12月19日' } }
const liveClock = { type: 'timer', children: ['01:23:45'] }
const beforeStart = components.CountdownLines({ countdown: examDay, timer: liveClock })
check('首日开考前以实时时钟替换零天', beforeStart.children[1] === liveClock && !textOf(beforeStart).includes('0 天'))
const withoutClock = components.CountdownLines({ countdown: examDay })
check('关闭实时倒计时时不显示零天', textOf(withoutClock.children[0]) === '2027 考研今日开考' && !withoutClock.children[1])
const started = components.CountdownLines({ countdown: examDay, started: true })
check('开考后仅保留已开考提示', textOf(started) === '2027考研已开考' && started.children.length === 1)
const expiredCountdown = components.CountdownLines({ countdown: { days: -1, lines: { primary: '2027考研的考试日期已过' } } })
check('已过期时保留原提示并给年份加空格', textOf(expiredCountdown.children[0]) === '2027 考研的考试日期已过' && !expiredCountdown.children[1])
function resolve(node) {
  if (node == null || typeof node !== 'object') return node
  if (Array.isArray(node)) return node.map(resolve)
  if (typeof node.type === 'function') return resolve(node.type({ ...node.props, children: node.children }))
  return { ...node, children: node.children.map(resolve) }
}
{
  const summary = ['正确计算为 $x^2$，用 `i++` 检查。头结点是 rear->next。',
    '', '~~~c', 'int count = 0;', '~~~'].join('\n')
  const verification = { status: 'passed', summary, method: 'blind-solve', issues: ['核对 `node->next`'],
    trail: [{ independentAnswer: greenAnswer }] }
  const answer = { versionId: 'test-review', answer: 'A', explanation: '', verified: true, verification }
  const question = { id: 'test-review', type: 'solution', options: [], answerState: 'revealed', attemptCount: 1,
    answer, pendingRevision: answer, publishVerification: { ...verification, summary: '仅发布时的校验说明' } }
  for (const [label, view, isDetail] of [
    ['答案下方校验', components.QuestionPane({ q: question }), true],
    ['候选版本校验', components.RevisionModal({ question }), false],
  ]) {
    const rendered = resolve(view)
    const nodes = []
    walk(rendered, (node) => nodes.push(node))
    const math = (tex) => nodes.filter((node) => node.props.className === 'kd-math-pending' && textOf(node) === tex).length
    const inline = (code) => nodes.filter((node) => node.props.className === 'kd-inline-code' && textOf(node) === code).length
    check(label + '渲染公式、行内代码和 C 代码块',
      math('x^2') === 1 && inline('i++') === 1 && inline('rear->next') === 1
      && nodes.filter((node) => node.props.className === 'kd-code-lang' && textOf(node) === 'c').length === 1
      && nodes.some((node) => node.props.className === 'token keyword' && textOf(node) === 'int'))
    if (isDetail) {
      check('独立求解公式和校验问题也走统一渲染', math(greenAnswer) === 1 && inline('node->next') === 1)
      check('详情仅显示答案区内的校验说明和修订入口',
        !/仅发布时的校验说明|试题发布前已通过独立校验/.test(textOf(rendered)) && textOf(rendered).includes('修订答案详解'))
    }
  }
  for (const [answerState, localRedo] of [['locked', false], ['revealed', true]]) {
    const rendered = resolve(components.QuestionPane({ q: { ...question, answerState }, localRedo }))
    check('未查看答案时隐藏校验内容和发布校验提示', !/rear->next|仅发布时的校验说明|结论在提交答案后显示/.test(textOf(rendered)))
  }
}
{
  const answer = { versionId: 'test-version', answer: greenAnswer, explanation: greenSteps }
  const question = { id: 'test-question', stem: greenAnswer, type: 'solution', answerState: 'revealed', attemptCount: 1,
    lastAttempt: { result: 'correct', at: '2026-11-25T04:00:00Z' }, options: [], answer, pendingRevision: answer }
  for (const [name, view] of [
    ['当前题目答案', components.QuestionPane({ q: question })],
    ['历史作答答案', components.AttemptModal({ record: question })],
    ['候选答案', components.RevisionModal({ question })],
  ]) {
    let recovered = 0
    walk(resolve(view), (node) => {
      if (node.props.className === 'kd-math-pending') recovered++
    })
    check(name + '启用旧公式识别', recovered === 7)
  }
}
const examSettings = resolve(components.ExamDateSettings({ boot: { settings: { targetYear: 2028 }, yearOptions: [2028] } }))
let yearSelect
walk(examSettings, (node) => { if (node.type === 'select') yearSelect = node })
check('考研日期显示目标年份和日期待公布状态',
  textOf(examSettings).includes('目标年份') && textOf(examSettings).includes('待官方公布')
  && yearSelect?.props['aria-label'] === '考研年份')
const verifyUrl = 'https://www.moe.gov.cn/notice'
const examSettingsFor = (status, sourceUrl = verifyUrl) => resolve(components.ExamDateSettings({ boot: {
  settings: { targetYear: 2028 }, examInfo: { endDate: '2027-12-19' },
  countdown: { status, sourceUrl, verifiedAt: '2027-11-01', approx: status === 'estimated',
    targetDate: '2027-12-18', days: 20 },
} }))
let officialSource, estimatedSource
const officialSettings = examSettingsFor('official')
const estimatedSettings = examSettingsFor('estimated')
walk(officialSettings, (node) => { if (node.type === 'a') officialSource = node.props.href })
walk(estimatedSettings, (node) => { if (node.type === 'a') estimatedSource = node.props.href })
check('只有官方日期展示公告链接', officialSource === verifyUrl && !estimatedSource)
const unsafeLinks = []
walk(examSettingsFor('official', 'data:text/plain,notice'), (node) => { if (node.type === 'a') unsafeLinks.push(node) })
const evidencePane = resolve(components.QuestionPane({ q: {
  id: 'source-links', type: 'solution', stem: '资料来源核对', answerState: 'locked', options: [],
  examAlignment: { sources: [{ id: 'outline', kind: 'outline', url: 'data:text/plain,outline', publisherUrl: verifyUrl },
    { id: 'paper', kind: 'paper', url: verifyUrl, publisherUrl: 'about:blank' }] },
} }))
const evidenceLinks = []
walk(evidencePane, (node) => { if (node.type === 'a') evidenceLinks.push(node.props.href) })
check('公告、参考资料及出版社链接只允许绝对 HTTP(S) 地址', !unsafeLinks.length
  && evidenceLinks.length === 2 && evidenceLinks.every((url) => url === verifyUrl))
check('官方日期展示考试首末日及核验日期', textOf(officialSettings).includes('2027年12月18日至2027年12月19日')
  && textOf(officialSettings).includes('上次核验 2027年11月1日'))
check('估算日期预览标明约数', textOf(estimatedSettings).includes('官方未公布 · 估算')
  && textOf(estimatedSettings).includes('约 20 天后开考'))

for (const kind of ['all', 'favorite', 'wrong']) {
  const actions = []
  const props = { list: { total: 3, items: [{ id: 'q1', summary: '题目一', typeLabel: '单选题' }, { id: 'q2', summary: '题目二', typeLabel: '解答题' }] },
    kind, subjectName: '数学', managing: true, selected: ['q1'],
    onSelectAll: (value) => actions.push(value), onBulk: (action) => actions.push(action), onToggle: (id) => actions.push(id),
    onOpen: () => actions.push('open') }
  const tree = resolve(components.ListPane(props))
  const buttons = [], inputs = [], rows = []
  walk(tree, (n) => {
    if (n.type === 'button') buttons.push(n)
    if (n.type === 'input') inputs.push(n)
    if (n.props.className?.startsWith('kd-list-row')) rows.push(n)
  })
  check(`${kind} 列表可逐题选择且保持选中状态`, inputs.length === 2 && inputs[0].props.checked && !inputs[1].props.checked)
  rows[0].props.onClick({ target: { closest: () => null } })
  rows[1].props.onClick({ target: { closest: () => inputs[1] } })
  inputs[1].props.onChange()
  for (const label of ['全选', '全不选', '收藏', '取消收藏', '加入错题本', '移出错题本', '删除题目']) {
    buttons.find((b) => textOf(b) === label).props.onClick()
  }
  check(`${kind} 卡片点击切换选中，复选框只触发一次且不打开详情`,
    JSON.stringify(actions) === JSON.stringify(['q1', 'q2', true, false, 'favorite', 'unfavorite', 'wrong', 'unwrong', 'delete']))
  for (const [selected, allDisabled, clearDisabled] of [
    [[], false, true], [['q1', 'q2'], false, false], [['q1', 'q2', 'off-page'], true, false],
  ]) {
    const currentButtons = []
    walk(resolve(components.ListPane({ ...props, selected })), (node) => { if (node.type === 'button') currentButtons.push(node) })
    const disabled = (label) => Boolean(currentButtons.find((button) => textOf(button) === label).props.disabled)
    check(`${kind} 选中 ${selected.length} 道时按整栏数量控制批量按钮`,
      disabled('全选') === allDisabled && disabled('全不选') === clearDisabled && disabled('删除题目') === clearDisabled)
  }
}

components.mathState.status = 'ready'
mockWindow.MathJax = window.MathJax
const preview = resolve(components.ListPane({ list: { items: [{ id: 'preview', stem: '完整题干\n\n$$x^2+1$$\n\n```js\n  return 42\n```' }] }, kind: 'all', onOpen() {} }))
const previewNodes = []
walk(preview, (n) => previewNodes.push(n))
check('列表预览保留公式块和代码块', previewNodes.some((n) => n.props.className === 'kd-mathblock')
  && previewNodes.some((n) => n.type === 'pre' && textOf(n).includes('  return 42')))
{
  const item = { id: 'lazy', summary: '题干摘要', stem: '原题含公式 $x^2$ 和代码。' }
  let previewProps
  walk(components.ListPane({ list: { items: [item] }, kind: 'all' }), (node) => {
    if (node.type?.name === 'QuestionPreview') previewProps = node
  })
  const effects = []
  let intersection, disconnected = 0, visible = false, firstState = true
  mockWindow.IntersectionObserver = class {
    constructor(handler) { intersection = handler }
    observe() {}
    disconnect() { disconnected++ }
  }
  stateHook = (value) => {
    if (firstState) { firstState = false; return [visible, (next) => { visible = next }] }
    return useState(value)
  }
  refHook = () => ({ current: { closest: () => null } })
  effectHook = (fn) => effects.push(fn)
  const dormant = previewProps.type(previewProps.props)
  check('屏幕外的题目只显示摘要，公式暂不渲染', textOf(dormant) === item.summary)
  for (const effect of effects) effect()
  intersection([{ isIntersecting: false }])
  check('屏幕外预览保持休眠', !visible)
  intersection([{ isIntersecting: true }])
  firstState = true
  let renderedMath = false
  walk(resolve(previewProps.type(previewProps.props)), (node) => {
    if (node.props.className === 'kd-math') renderedMath = true
  })
  check('进入视口后渲染完整 Markdown 预览', visible && disconnected === 1 && renderedMath)
  delete mockWindow.IntersectionObserver
  stateHook = useState
  refHook = (v) => ({ current: v })
  effectHook = () => {}
}
let opened = 0
const card = resolve(components.ListPane({ list: { items: [{ id: 'card', stem: '题干' }] }, kind: 'all', onOpen: () => opened++ }))
const cardNodes = []
walk(card, (n) => cardNodes.push(n))
const row = cardNodes.find((n) => n.props.className === 'kd-list-row')
row.props.onClick({ target: { closest: () => null } })
const openButton = cardNodes.find((node) => node.props.className === 'kd-list-open')
openButton.props.onClick()
check('整张题目卡片可点击，键盘使用独立的原生按钮进入详情',
  opened === 2 && openButton.type === 'button' && !row.props.role && row.props.tabIndex === undefined)

for (const kind of ['today', 'all', 'favorite', 'wrong']) {
  let index = 0
  const initial = { 0: { settings: { subjects: ['math1'] }, subjects: [] }, 1: false, 3: 'math1', 4: kind, 5: kind === 'today' ? 'detail' : 'list', 6: { id: 'q' } }
  stateHook = (value) => { const i = index++; return [Object.hasOwn(initial, i) ? initial[i] : (typeof value === 'function' ? value() : value), () => {}] }
  const page = components.Page()
  const nodes = []
  walk(page, (n) => nodes.push(n))
  const tabs = nodes.find((n) => n.type === components.TabBar)
  check(`${kind} 主栏目不显示返回按钮`, !tabs.props.onBack)
  const before = requests.length
  tabs.props.onPick(kind)
  check(`${kind} 重复点击当前栏目不发请求`, requests.length === before)
  tabs.props.onPick(kind === 'all' ? 'favorite' : 'all')
  check(`${kind} 切换其他栏目正常加载`, requests.length === before + 1 && requests.at(-1).op === 'listQuestions')
  check(`${kind} 追问默认不挂载`, !nodes.some((n) => n.type === components.ThreadPane))
}

for (const [isToday, hasViewed] of [[false, false], [false, true], [true, false], [true, true]]) {
  let index = 0
  const changed = new Map()
  const initial = { 0: { settings: { subjects: ['math1'] }, subjects: [] }, 1: false, 3: 'math1', 4: 'all', 5: 'list', 8: { items: [] } }
  stateHook = (value) => { const i = index++; return [Object.hasOwn(initial, i) ? initial[i] : (typeof value === 'function' ? value() : value), (v) => changed.set(i, v)] }
  const page = components.Page()
  const nodes = []
  walk(page, (n) => nodes.push(n))
  rpcResult = { question: { id: 'q', answerState: hasViewed ? 'revealed' : 'locked', attemptCount: hasViewed ? 1 : 0 }, thread: { messages: [] }, isToday }
  await nodes.find((n) => n.type === components.ListPane).props.onOpen('q')
  check(`列表进入：今日题=${isToday}、已看答案=${hasViewed}`, changed.get(16) === !(isToday && hasViewed))
  initial[5] = 'detail'; initial[6] = rpcResult.question; index = 0
  const detailNodes = []
  walk(components.Page(), (n) => detailNodes.push(n))
  const back = detailNodes.find((n) => n.type === components.TabBar).props.onBack
  detailNodes.find((n) => n.type === components.QuestionPane).props.onRedo()
  check('主动重新作答隐藏答案并收起追问', changed.get(16) === true && changed.get(17) === false)
  rpcResult = { items: [] }
  await back()
  check('详情菜单栏的返回按钮回到原列表', changed.get(5) === 'list'
    && requests.at(-1).op === 'listQuestions' && requests.at(-1).args.kind === 'all')
}
stateHook = useState
const redo = resolve(components.QuestionPane({ localRedo: true, choice: '', q: {
  id: 'q', type: 'single', isChoice: true, typeLabel: '单选题', answerState: 'revealed', attemptCount: 1,
  options: [{ key: 'A', text: '选项 A' }, { key: 'B', text: '选项 B' }], lastAttempt: { choice: 'A', result: 'correct' },
  answer: { answerKey: 'A', answer: 'SECRET ANSWER', explanation: 'SECRET EXPLANATION' },
  publishVerification: { status: 'passed', summary: 'SECRET REVIEW' },
  examAlignment: { outlineYear:2027, rationale:'SECRET FIT', sources:[{ id:'ref-1',url:'https://www.neea.edu.cn/test',title:'官方大纲',year:2027,official:true }], checkedAt:'2026-11-05T00:00:00Z' },
} }))
check('重新作答隐藏答案解析和可能泄题的校验结论', !textOf(redo).includes('SECRET') && textOf(redo).includes('提交答案'))
check('重新作答时隐藏追问按钮', !textOf(redo).includes('本题追问'))
{
  const lastAttempt = { choice: 'AC', result: 'correct', optionOrder: 'CAB', displayOrder: 'CAB' }
  const record = {
    type: 'multiple', answerState: 'revealed', attemptCount: 1, lastAttempt, attempts: [lastAttempt],
    options: [{ key: 'A', text: '甲' }, { key: 'B', text: '乙' }, { key: 'C', text: '以上说法都正确' }],
    answer: { versionId: 'old', answer: 'AC', answerKey: 'AC', explanation: 'A、C两项成立。矩阵 A 中所含元素均为正。' },
  }
  for (const [label, view] of [
    ['重做旧题', components.QuestionPane({ q: record, choice: '', localRedo: true })],
    ['旧题详情', components.QuestionPane({ q: record })],
    ['历史回看', components.AttemptModal({ record })],
  ]) {
    const copy = textOf(resolve(view))
    check(label + '按原顺序和字母显示选项', copy.includes('A甲B乙C以上说法都正确'))
    if (label !== '重做旧题') {
      check(label + '按原字母显示作答和解析', copy.includes('选择 AC') && copy.includes(record.answer.explanation))
    }
  }
}
const scopeOnly = resolve(components.QuestionPane({ q: {
  id:'scope-only',type:'fill',options:[],difficulty:3,attemptCount:0,
  answerStatus:'verified',favorite:true,wrongEver:true,
  examAlignment:{status:'difficulty-unverified',scopeBasis:'built-in',scopeLabel:'内置科目范围',sources:[{id:'ref-1',local:true}]},
} }))
const scopeOnlyList = resolve(components.ListPane({list:{items:[
  {id:'scope-only',stem:'题干',answerStatus:'verified',difficulty:3,difficultyUnverified:true},
]},kind:'all',onOpen(){}}))
check('难度未校验的题目在详情与列表均显示标记，省去未校验的分数',
  [scopeOnly,scopeOnlyList].every((pane)=>textOf(pane).includes('× 真题难度校验')&&!textOf(pane).includes('难度 3/5')))
check('详情显示大纲、独立校验、收藏和错题本的符号标签',
  ['× 考试大纲校验', '✓ 独立校验', '☆ 收藏', '◨ 错题本'].every((label) => textOf(scopeOnly).includes(label)))
check('本地依据只显示实际范围，不伪造大纲年份或核验时间',
  textOf(scopeOnly).includes('范围校验依据 · 内置科目范围') && !/undefined|核验时间/.test(textOf(scopeOnly)))
let fallbackMode, skipped = false
const brokenChoice = resolve(components.QuestionPane({
  q: { id: 'broken', type: 'single', canSelect: false, options: [{ key: 'A', text: '仅一个选项' }] },
  onReveal: (mode) => { fallbackMode = mode }, onSkip: () => { skipped = true },
}))
walk(brokenChoice, (node) => {
  if (node.type !== 'button') return
  const label = textOf(node)
  if (label === '作答完毕' || label === '跳过本题') node.props.onClick()
})
check('残缺选择题有作答完毕和跳过入口', !textOf(brokenChoice).includes('提交答案') && fallbackMode === 'done' && skipped)
{
  const q = { id: 'pending', type: 'solution', answerState: 'revealed', attemptCount: 0,
    lastAttempt: { id: 'pending', result: 'pending', autoJudgeDate: '2026-11-18' },
    answer: { answer: '待判定的参考答案' } }
  const visible = textOf(resolve(components.QuestionPane({ q })))
  check('待判定次数为零时仍可查看答案和判定对错', visible.includes('累计作答 0 次') &&
    visible.includes('待判定的参考答案') && visible.includes('本题请由你自主判定') &&
    visible.includes('如果今天未判定，次日将自动判错。'))
  const expired = textOf(resolve(components.QuestionPane({ q: { ...q, attemptCount: 1,
    lastAttempt: { id: 'pending', result: 'wrong', autoJudged: true } } })))
  check('自动判错增加次数并关闭手动判定入口', expired.includes('累计作答 1 次') &&
    expired.includes('本题当日未判定，已自动判错') && !expired.includes('本题请由你自主判定'))
}
const archivedBoot = { subjects: [
  { id: 'math1', name: '数学一', enabled: true },
  { id: 'math2', name: '数学二', enabled: false },
  { id: 'politics', name: '思想政治理论', enabled: false },
], counts: { math2: { all: 1 } } }
const navLabels = [], mobileOptions = [], navNames = []
walk(components.SubjectNav({ boot: archivedBoot, subjectId:'math2' }), (node) => {
  if (node.props.className === 'kd-nav-group-label') navLabels.push(textOf(node))
  if (node.props.className?.startsWith('kd-nav-item')) navNames.push(node.props.title)
})
walk(components.MobileBar({ boot: archivedBoot, subjectId:'math2' }), (node) => {
  if (node.type === 'option' && node.props.value) mobileOptions.push(node.props.value)
})
check('桌面和窄屏只显示启用科目，省去分组标题',
  navLabels.length === 0 && navNames.join() === '数学一' && mobileOptions.join() === 'math1')
for (const component of [components.SubjectNav, components.MobileBar]) {
  const nav = textOf(resolve(component({ boot: archivedBoot })))
  check('桌面和窄屏各只有一个设置入口', nav.includes('设置') && !/科目管理|题库管理|检查更新|当前版本/.test(nav))
  check('记忆与建议入口位于统计之前', nav.includes('记忆与建议测试') && nav.indexOf('记忆与建议测试') < nav.indexOf('统计'))
}
{
  const subjects = [
    { id: 'math1', name: '数学一', enabled: true },
    { id: 'math2', name: '数学二', enabled: false },
    { id: 'custom', name: '自定义科目', enabled: true },
  ]
  const panel = (enabled) => createStudyMemoryPage({
    createElement: h, useState: (initial) => [initial ?? { enabled, reinforce: false }, () => {}], useEffect() {},
  }, { window, rpc: () => { throw new Error('渲染时不应发起请求') }, Btn: components.Btn, Icon: components.Icon })
  const inspect = (enabled, subjects) => {
    const panels = []
    const switches = []
    let selector = false
    walk(panel(enabled)({ subjects }), (node) => {
      if (node.type === 'article') panels.push(node.props['aria-label'])
      if (node.type === 'select') selector = true
      if (node.props?.role === 'switch') switches.push(node.props.checked)
    })
    return { panels, selector, switches }
  }
  const enabled = inspect(true, subjects)
  check('记忆与建议使用原生开关，关闭主开关后隐藏补弱开关',
    enabled.switches.join() === 'true,false' && inspect(false, subjects).switches.join() === 'false')
  check('记忆页直接列出全部已启用科目且没有科目下拉菜单',
    enabled.panels.join() === '数学一,自定义科目' && !enabled.selector)
  check('关闭记忆或没有启用科目时不渲染学情面板',
    !inspect(false, subjects).panels.length && !inspect(true, subjects.filter((item) => !item.enabled)).panels.length)

  let activeState, hookIndex
  const mergeCalls = []
  const mergeGroups = [
    { target: '矩阵', sources: ['矩阵的秩'], reason: '大纲考点' },
    { target: '专题 8', sources: ['专题 7'], reason: '同义标签' },
  ]
  const withRows = createStudyMemoryPage({
    createElement: h,
    useState(initial) {
      if (!activeState) return [initial ?? { enabled: true }, () => {}]
      const state = activeState
      const index = hookIndex++
      if (!state.has(index)) state.set(index, typeof initial === 'function' ? initial() : initial)
      return [state.get(index), (value) => state.set(index, typeof value === 'function' ? value(state.get(index)) : value)]
    },
    useEffect() {},
  }, { window, rpc: async (op, args) => {
    mergeCalls.push({ op, args })
    if (op === 'suggestMemoryMerges') return { version: 'current', start: 0, reviewed: 9, total: 9, groups: mergeGroups }
    if (op === 'applyMemoryMerges') return { rows: [{ topic: '矩阵', status: 'insufficient' }], canSuggestMerges: false }
    throw new Error('展开知识点不应联网')
  }, Btn: components.Btn, Icon: components.Icon })
  const subjectNodes = []
  walk(withRows({ subjects }), (node) => {
    if (node.type?.name === 'SubjectMemory') subjectNodes.push(node)
  })
  const states = [['矩阵的秩', '行列式'], ['队列']].map((topics) =>
    new Map([[0, { enabled: true, rows: topics.map((topic) => ({ topic, status: 'insufficient' })) }]]))
  const inspectTopics = (index) => {
    activeState = states[index]
    hookIndex = 0
    const { type, props } = subjectNodes[index]
    const topics = []
    let group, expand, collapse, search, filter, next, previous, noteInput
    walk(type(props), (node) => {
      if (node.type === 'details' && node.props.className.includes('kd-memory-topics')) group = node
    })
    walk(group, (node) => {
      if (node.type === 'details' && node !== group) topics.push(node)
      if (node.type === components.Btn && textOf(node) === '全部展开') expand = node.props.onClick
      if (node.type === components.Btn && textOf(node) === '全部收起') collapse = node.props.onClick
      if (node.type === components.Btn && textOf(node) === '下一页') next = node.props.onClick
      if (node.type === components.Btn && textOf(node) === '上一页') previous = node.props.onClick
      if (node.type === 'input' && node.props.type === 'search') search = node.props
      if (node.type === 'select') filter = node.props
      if (node.type === 'textarea' && node.props['aria-label'] === '矩阵的秩的错因笔记') noteInput = node.props
    })
    return { group, topics, expand, collapse, search, filter, next, previous, noteInput }
  }
  const math = inspectTopics(0)
  const custom = inspectTopics(1)
  check('每科知识点整组默认折叠，打开本科后各知识点仍默认收起',
    math.group.props['aria-label'] === '数学一的知识点与错因笔记'
    && custom.group.props['aria-label'] === '自定义科目的知识点与错因笔记'
    && !math.group.props.open && !custom.group.props.open
    && math.topics.length === 2 && custom.topics.length === 1
    && [...math.topics, ...custom.topics].every((topic) => topic.props.open === false))
  math.expand()
  check('一键展开仅展开本科知识点',
    inspectTopics(0).topics.every((topic) => topic.props.open) && inspectTopics(1).topics.every((topic) => !topic.props.open))
  inspectTopics(0).collapse()
  check('一键收起仍能关闭本科全部知识点', inspectTopics(0).topics.every((topic) => !topic.props.open))
  states[0].set(0, { enabled: true, rows: [
    { topic: '矩阵的秩', chapter: '线性代数', status: 'insufficient', aliases: ['矩阵秩'],
      sourceNotes: [{ topic: '矩阵秩', note: '先用初等变换化简' }] },
    ...Array.from({ length: 8 }, (_, index) => ({ topic: '专题 ' + (index + 1), chapter: index === 7 ? '高等数学' : '', status: 'insufficient' })),
  ] })
  const firstPage = inspectTopics(0)
  firstPage.noteInput.onChange({ target: { value: '未保存的错因' } })
  firstPage.next()
  const secondPage = inspectTopics(0)
  check('本科知识点每页最多 8 条，翻页继续显示其余条目',
    firstPage.topics.length === 8 && secondPage.topics.length === 1 && textOf(secondPage.topics[0]).includes('专题 8'))
  secondPage.previous()
  check('跨页保留未提交的笔记草稿', inspectTopics(0).noteInput.value === '未保存的错因')
  inspectTopics(0).filter.onChange({ target: { value: '高等数学' } })
  check('按章节筛选只显示本章内容', inspectTopics(0).topics.length === 1
    && textOf(inspectTopics(0).topics[0]).includes('专题 8'))
  inspectTopics(0).filter.onChange({ target: { value: '' } })
  inspectTopics(0).search.onChange({ target: { value: '专题 ８' } })
  check('搜索可定位其他页，且各科独立', inspectTopics(0).topics.length === 1
    && textOf(inspectTopics(0).topics[0]).includes('专题 8') && inspectTopics(1).search.value === '')
  inspectTopics(0).search.onChange({ target: { value: '矩阵秩' } })
  const matched = inspectTopics(0)
  let sourceNote
  walk(matched.topics[0], (node) => {
    if (node.type === 'textarea' && node.props['aria-label'] === '矩阵秩的错因笔记') sourceNote = node.props.value
  })
  check('用旧标签能找到归并后的知识点，且原笔记继续显示', matched.topics.length === 1
    && textOf(matched.topics[0]).includes('有笔记') && sourceNote === '先用初等变换化简')
  check('展开、搜索和翻页不调用模型', mergeCalls.length === 0)
  states[0].set(0, { ...states[0].get(0), canSuggestMerges: true })
  const mergeControls = () => {
    const { group } = inspectTopics(0)
    let suggest, apply
    const choices = []
    walk(group, (node) => {
      if (node.type === components.Btn && textOf(node) === 'AI 建议归并') suggest = node.props
      if (node.type === components.Btn && textOf(node) === '应用所选归并') apply = node.props
      if (node.type === 'input' && node.props.type === 'checkbox') choices.push(node.props)
    })
    return { suggest, apply, choices }
  }
  await mergeControls().suggest.onClick()
  check('AI 归并先展示建议，保留未保存笔记时禁止直接应用',
    mergeCalls.length === 1 && mergeCalls[0].op === 'suggestMemoryMerges' && mergeControls().choices.length === 2
    && mergeControls().apply.disabled)
  inspectTopics(0).noteInput.onChange({ target: { value: '' } })
  mergeControls().choices[1].onChange({ target: { checked: false } })
  await mergeControls().apply.onClick()
  check('仅应用勾选的归并，刷新当前科目的统计',
    mergeCalls.length === 2 && mergeCalls[1].op === 'applyMemoryMerges'
    && mergeCalls[1].args.version === 'current' && mergeCalls[1].args.groups.length === 1
    && mergeCalls[1].args.groups[0].target === '矩阵' && states[0].get(0).rows[0].topic === '矩阵')
}
let selectedSection, closeRequested = false, settingsKeys
effectHook = (fn) => { settingsKeys = fn }
const settingsNav = resolve(components.SettingsModal({ active: 'subjects', ready: true,
  onPick: (id) => { selectedSection = id }, onClose: () => { closeRequested = true } }))
effectHook = () => {}
check('设置作为独立全屏页面，不响应遮罩点击',
  settingsNav.props.className === 'kd-fullscreen kd-settings-screen' && !settingsNav.props.onMouseDown && settingsKeys?.() === undefined)
const settingsHeaderButtons = []
walk(settingsNav.children[0], (node) => { if (node.type === 'button') settingsHeaderButtons.push(node) })
const [settingsBack] = settingsHeaderButtons
settingsBack?.props.onClick()
check('全屏设置标题左侧提供返回按钮', settingsHeaderButtons.length === 1
  && settingsBack.props['aria-label'] === '返回练习'
  && settingsNav.children[0].children[0].children[0] === settingsBack && closeRequested)
const sectionButtons = []
walk(settingsNav, (node) => { if (node.props.className === 'kd-settings-option') sectionButtons.push(node) })
check('设置左侧按顺序列出管理功能和关于', sectionButtons.map(textOf).join() === '科目管理,题库管理,大纲管理,真题管理,考研日期,题目导出,备份与恢复,动效,关于')
for (const [entry, label, expected] of [
  [resolve(components.SubjectNav({ boot: archivedBoot })), '记忆与建议', '薄弱点'],
  [resolve(components.MobileBar({ boot: archivedBoot })), '记忆与建议', '归并建议'],
]) {
  let trigger, tooltip, badge
  walk(entry, (node) => {
    if (node.props['aria-label'] === label + '测试说明') trigger = node
    if (node.props.role === 'tooltip') tooltip = node
    if (node.props.className === 'kd-preview-badge') badge = node
  })
  check(label + '的测试标签直接触发说明', badge === trigger && textOf(badge) === '测试'
    && trigger?.props['aria-describedby'] === tooltip?.props.id
    && typeof trigger?.props.onMouseEnter === 'function'
    && textOf(tooltip).includes('仍在开发中') && textOf(tooltip).includes(expected))
}
sectionButtons.at(-1)?.props.onClick()
check('设置项切换到关于', selectedSection === 'about' && sectionButtons[0]?.props['aria-current'] === 'page')
const about = resolve(components.AboutPanel({ currentVersion: '2.2.0' }))
let repoLink
walk(about, (node) => { if (node.type === 'a') repoLink = node })
check('关于显示简介、GitHub 仓库和当前版本', textOf(about).includes('考研练习插件')
  && textOf(about).includes('当前版本 v2.2.0') && repoLink?.props.href === 'https://github.com/Scienmicroit/Daily-Question'
  && repoLink.props.className.includes('kd-btn') && repoLink.children.some((node) => node.type === 'svg')
  && textOf(repoLink) === 'Github')
const bankImportModes = []
const bankImportPanel = components.BanksModal({ boot: archivedBoot, embedded: true, onPickFile: (mode) => bankImportModes.push(mode) })
for (const [panel, labels] of [
  [components.SubjectsModal({ boot: { settings: { subjects: [] } }, embedded: true }), '撤销保存'],
  [bankImportPanel, '本地解析 Markdown使用默认模型识别'],
]) {
  const tree = resolve(panel)
  const header = tree.children.find((node) => node?.props?.className === 'kd-modal-head')
  check('功能按钮位于各自功能标题旁', textOf(header).endsWith(labels))
  check('功能按钮不占用底栏', !tree.children.some((node) => node?.props?.className === 'kd-modal-foot'))
}
const bankHints = new Map()
const bankImportButtons = []
walk(resolve(bankImportPanel), (node) => {
  if (node.props.id?.startsWith('kd-bank-')) bankHints.set(node.props.id, textOf(node))
  if (node.type === 'button' && node.props['aria-describedby']) bankImportButtons.push(node)
})
for (const button of bankImportButtons) button.props.onClick()
check('确认文件前可了解导入如何处理内容，并选择本地解析或模型识别',
  bankImportModes.join() === 'local,model'
  && bankHints.get(bankImportButtons[0]?.props['aria-describedby'])?.includes('可在本机解析')
  && bankHints.get(bankImportButtons[1]?.props['aria-describedby'])?.includes('正文会发送给 DSH'))
const previousReader=globalThis.FileReader
globalThis.FileReader=class { readAsText() { this.result='考试范围包括函数极限、连续性及导数应用。';this.onload() } }
try {
  const form=new Map()
  let field=0, syllabuses, pastPapers
  stateHook=(initial)=>{
    const key=field++
    if(!form.has(key))form.set(key,typeof initial==='function'?initial():initial)
    return [form.get(key),(value)=>form.set(key,value)]
  }
  const renderImportForm=(Panel,onSaved)=>{
    field=0
    const nodes=[]
    walk(resolve(Panel({boot:archivedBoot,onSaved})),(node)=>nodes.push(node))
    return nodes
  }
  const renderSyllabusForm=()=>renderImportForm(components.SyllabusesModal,(value)=>{syllabuses=value})
  const renderPaperForm=()=>renderImportForm(components.PastPapersModal,(value)=>{pastPapers=value})
  const subjectSelect=(nodes)=>nodes.find((node)=>node.type==='select')
  const importButton=(nodes,label)=>nodes.find((node)=>node.type==='button'&&textOf(node)===label)
  let syllabusNodes=renderSyllabusForm()
  check('大纲管理未预选科目时禁用导入', subjectSelect(syllabusNodes).props.value===''
    && syllabusNodes.some((node)=>node.type==='option'&&textOf(node)==='选择一门科目')
    && importButton(syllabusNodes,'导入大纲').props.disabled)
  subjectSelect(syllabusNodes).props.onChange({target:{value:'math2'}})
  syllabusNodes=renderSyllabusForm()
  check('大纲管理选定科目后允许导入',!importButton(syllabusNodes,'导入大纲').props.disabled)
  const beforeSyllabus = requests.length
  rpcResult={importId:'syllabus-preview',canSave:true,fileName:'范围.txt',text:'函数极限'}
  await syllabusNodes.find((node)=>node.props.type==='file').props.onChange({target:{files:[{name:'范围.txt',size:64}],value:'范围.txt'}})
  check('大纲管理上传后先预览',requests.length===beforeSyllabus+1&&requests.at(-1).op==='importSyllabus'
    && requests.at(-1).args.subjectId==='math2' && requests.at(-1).args.text.includes('函数极限') && !syllabuses)
  rpcResult={syllabuses:[{subjectId:'math2',fileName:'范围.txt'}]}
  await importButton(renderSyllabusForm(),'确认导入').props.onClick()
  check('大纲预览确认后保存', requests.at(-1).op==='commitStudyImport' && syllabuses[0].fileName==='范围.txt')
  form.clear()
  renderPaperForm().find((node)=>node.props.type==='number').props.onChange({target:{value:'2025'}})
  const paperNodes=renderPaperForm()
  check('真题管理有年份但未选科目时禁用导入', subjectSelect(paperNodes).props.value===''
    && paperNodes.some((node)=>node.type==='option'&&textOf(node)==='选择一门科目')
    && importButton(paperNodes,'导入真题').props.disabled)
  subjectSelect(paperNodes).props.onChange({target:{value:'math2'}})
  check('真题管理选定科目和年份后允许导入',!importButton(renderPaperForm(),'导入真题').props.disabled)
  rpcResult={importId:'paper-preview',canSave:true,fileName:'试卷.txt',text:'真题预览'}
  await renderPaperForm().find((node)=>node.props.type==='file').props.onChange({target:{files:[{name:'试卷.txt',size:64}],value:'试卷.txt'}})
  check('真题管理携带所选科目和年份预览',requests.at(-1).op==='importPastPaper'
    && requests.at(-1).args.subjectId==='math2' && requests.at(-1).args.year===2025 && !pastPapers)
  rpcResult={pastPapers:[{subjectId:'math2',year:2025,fileName:'试卷.txt'}]}
  await importButton(renderPaperForm(),'确认导入').props.onClick()
  check('真题预览确认后保存', requests.at(-1).op==='commitStudyImport' && pastPapers[0].fileName==='试卷.txt')
  stateHook=useState
  rpcResult={items:[]}
} finally {
  if(previousReader===undefined)delete globalThis.FileReader
  else globalThis.FileReader=previousReader
}

let previewStateIndex = 0, submittedExclusions
const previewStates = []
stateHook = (value) => {
  const index = previewStateIndex++
  previewStates[index] ??= value
  return [previewStates[index], (next) => { previewStates[index] = typeof next === 'function' ? next(previewStates[index]) : next }]
}
const previewImport = { name: '预览', usable: 2, stats: { total: 3 }, warnings: [], sourceText: '文件末尾参考答案',
  items: [true, false, true].map((usable, index) => ({ index: index + 1, usable, stem: '导入预览测试题', issues: [], options: [] })) }
const bankPreviewNodes = () => {
  previewStateIndex = 0
  const nodes = []
  walk(resolve(components.BanksModal({ importResult: previewImport, onCommit(_result, excluded) { submittedExclusions = excluded } })), (node) => nodes.push(node))
  return nodes
}
const previewChecks = bankPreviewNodes().filter((node) => node.props.type === 'checkbox')
check('文本题库预览可对照完整原文', bankPreviewNodes().some((node) => node.type === 'pre' && textOf(node) === '文件末尾参考答案'))
previewChecks[0].props.onChange({ target: { checked: false } })
bankPreviewNodes().find((node) => node.type === 'button' && textOf(node) === '确认入库').props.onClick()
check('题库预览可取消单题，问题条目默认禁选',
  previewChecks[1].props.disabled && !previewChecks[1].props.checked && String(submittedExclusions) === '1')
previewImport.incomplete = true
previewImport.pages = [{ page: 1, source: 'text', text: '第 1 页正文' },
  { page: 2, source: 'failed', reason: '模型未能完整识别这一页' }]
const incompleteBank = bankPreviewNodes()
check('题库预览明确列出失败页并禁用确认入库', incompleteBank.some((node) => node.props.role === 'alert'
  && textOf(node).includes('识别失败页：2')) && incompleteBank.find((node) => node.type === 'button'
  && textOf(node) === '确认入库').props.disabled)
stateHook = useState
const sessionBoot = { settings: { subjects: ['math1'] }, subjects: [] }
const sessionQuestion = { id: 'session-q', answerState: 'revealed', attemptCount: 1 }
const sessionState = new Map([[0, sessionBoot], [1, false], [3, 'math1'], [4, 'all'], [5, 'list'], [8, { items: [] }]])
const refs = []
let stateIndex, refIndex
stateHook = (value) => {
  const i = stateIndex++
  if (!sessionState.has(i)) sessionState.set(i, typeof value === 'function' ? value() : value)
  return [sessionState.get(i), (v) => sessionState.set(i, typeof v === 'function' ? v(sessionState.get(i)) : v)]
}
refHook = (value) => refs[refIndex++] ||= { current: value }
const sessionNodes = () => {
  stateIndex = refIndex = 0
  const nodes = []
  walk(components.Page(), (n) => nodes.push(n))
  return nodes
}
rpcResult = { ...sessionBoot, question: sessionQuestion, isToday: true, items: [] }
await sessionNodes().find((n) => n.type === components.ListPane).props.onOpen(sessionQuestion.id)
sessionNodes().find((n) => n.type === components.QuestionPane).props.onRedo()
await sessionNodes().find((n) => n.type === components.TabBar).props.onBack()
await sessionNodes().find((n) => n.type === components.ListPane).props.onOpen(sessionQuestion.id)
check('今日题重新作答后离开再进入仍隐藏答案', sessionState.get(16) === true)
await sessionNodes().find((n) => n.type === components.QuestionPane).props.onReveal('done')
check('本次查看答案后恢复答案展示', sessionState.get(16) === false)
stateHook = useState
refHook = (v) => ({ current: v })
for (const [answerState, localRedo] of [['locked', false], ['revealed', false], ['revealed', true]]) {
  const q = { id: 'q', type: 'single', answerState, attemptCount: answerState === 'revealed' ? 1 : 0,
    attempts: [], options: [], lastAttempt: { result: 'correct' },
    answer: { answer: 'VISIBLE ANSWER', explanation: 'VISIBLE EXPLANATION' } }
  const pane = resolve(components.QuestionPane({ q, localRedo }))
  const visible = answerState === 'revealed' && !localRedo
  check(`本次答案展示=${visible} 时追问按钮同步展示`, textOf(pane).includes('本题追问') === visible
    && textOf(pane).includes('VISIBLE EXPLANATION') === visible)
  const focused = resolve(components.QuestionPane({ q: { ...q, stem: '题干', options: [{ key: 'A', text: '选项甲' }, { key: 'B', text: '选项乙' }],
    knowledge: ['示例知识点'] }, localRedo, focused: true, choice: 'A', onToggleFocus() {} }))
  const copy = textOf(focused)
  check(`全屏阅读只展示已揭示的答案（${visible}）并保留作答入口`, copy.includes('题干') && copy.includes('选项甲')
    && copy.includes('VISIBLE EXPLANATION') === visible && copy.includes('提交答案') === !visible
    && !/本题追问|示例知识点|累计作答|收藏/.test(copy))
}

// 科目管理只编辑草稿，完成后才提交。
const subjectsBoot = { settings: { subjects: ['math1'], subjectSource: { math1: 'auto' } }, customSubjects: [],
  referenceExams:[{id:'math1',name:'数学一',code:'301'},{id:'politics',name:'思想政治理论',code:'101'},{id:'cs408',name:'计算机学科专业基础综合',code:'408'}],
  subjects: [{ id: 'math1', name: '数学一', typeLabels: ['解答题'] }, { id: 'politics', name: '思想政治理论', typeLabels: ['单项选择题'] }] }
const originalSubjects = JSON.stringify(subjectsBoot)
let subjectState = new Map(), subjectIndex = 0, subjectSaves = [], closes = 0, failSave = false
const subjectNotices = []
const subjectProps = { boot: subjectsBoot, onClose: () => closes++, onDone: async (value) => {
  if (failSave) throw new Error('模拟保存失败')
  subjectSaves.push(structuredClone(value))
}, onNotify: (message, tone) => subjectNotices.push({ message, tone }) }
stateHook = (value) => {
  const i = subjectIndex++
  if (!subjectState.has(i)) subjectState.set(i, typeof value === 'function' ? value() : value)
  return [subjectState.get(i), (v) => subjectState.set(i, typeof v === 'function' ? v(subjectState.get(i)) : v)]
}
const subjectNodes = () => {
  subjectIndex = 0
  const nodes = []
  walk(resolve(components.SubjectsModal(subjectProps)), (n) => nodes.push(n))
  return nodes
}
const subjectButton = (label) => subjectNodes().find((n) => n.type === 'button' && textOf(n) === label)
const subjectAddDialog = () => subjectNodes().find((n) => n.props.role === 'dialog' && n.props['aria-label'] === '添加科目')
const addDialogButton = (label) => {
  const buttons = []
  walk(subjectAddDialog(), (n) => { if (n.type === 'button') buttons.push(n) })
  return buttons.find((n) => textOf(n) === label)
}
const openAddSubject = () => subjectButton('添加科目').props.onClick()
const subjectNameField = () => subjectNodes().find((n) => n.props.placeholder === '例如：数据结构（自命题）')
const subjectActionsDisabled = () => subjectButton('撤销').props.disabled && subjectButton('保存').props.disabled
const togglePolitics = () => subjectNodes().filter((n) => n.type === 'input' && n.props.type === 'checkbox')[1].props.onChange()
check('无修改时，撤销和保存按钮不可用', subjectActionsDisabled())
togglePolitics()
check('改变科目勾选状态后可以撤销和保存', !subjectButton('撤销').props.disabled && !subjectButton('保存').props.disabled)
togglePolitics()
check('勾选后再取消，撤销和保存重新置灰', subjectActionsDisabled())
const mathSource = (value) => subjectNodes().find((n) => n.props['aria-label'] === '数学一 出题来源').props.onChange({ target: { value } })
mathSource('bank')
check('改变出题来源后可以保存', !subjectButton('保存').props.disabled)
mathSource('auto')
check('恢复原出题来源后按钮重新置灰', subjectActionsDisabled())
subjectNodes().filter((n) => n.type === 'input' && n.props.type === 'checkbox')[1].props.onChange()
subjectNodes().find((n) => n.type === 'select' && n.props['aria-label'] === '思想政治理论 出题来源').props.onChange({ target: { value: 'bank' } })
check('勾选和出题来源只修改草稿', subjectSaves.length === 0 && JSON.stringify(subjectsBoot) === originalSubjects)
subjectButton('撤销').props.onClick()
check('撤销前弹出确认并保留草稿', closes === 0 && subjectButton('确认撤销')
  && subjectNodes().filter((n) => n.type === 'input' && n.props.type === 'checkbox')[1].props.checked)
const undoEffects = []
effectHook = (fn) => undoEffects.push(fn)
const undoNodes = subjectNodes()
effectHook = () => {}
const undoOverlay = undoNodes.filter((node) => node.props.className === 'kd-overlay').at(-1)
const undoDialog = undoOverlay.children[0]
const dialogNode = {}
let stopped = false
undoDialog.props.onKeyDown({ key: 'Escape', currentTarget: dialogNode, target: { closest: () => dialogNode },
  preventDefault() {}, stopPropagation() { stopped = true } })
check('撤销确认屏蔽遮罩点击，Escape 只关闭顶层确认框', !undoOverlay.props.onMouseDown && stopped && !subjectButton('确认撤销'))
check('点击确认框的关闭图标保留草稿', closes === 0 && !subjectButton('确认撤销') && !subjectActionsDisabled())
subjectButton('撤销').props.onClick()
subjectButton('取消').props.onClick()
check('取消撤销保留草稿', closes === 0 && !subjectButton('确认撤销')
  && subjectNodes().filter((n) => n.type === 'input' && n.props.type === 'checkbox')[1].props.checked)
subjectButton('撤销').props.onClick()
subjectButton('确认撤销').props.onClick()
check('确认撤销不提交修改', closes === 1 && subjectSaves.length === 0)
subjectState = new Map()
check('重新打开不保留取消的草稿', subjectNodes().filter((n) => n.type === 'input' && n.props.type === 'checkbox')[1].props.checked === false)
check('确认撤销后按钮重新置灰', subjectActionsDisabled())
const subjectList = subjectNodes().find((n) => n.type === 'section' && n.props['aria-label']?.startsWith('科目列表'))
check('添加入口位于科目卡片下方，初始隐藏表单', subjectList.children.at(-1).props['aria-haspopup'] === 'dialog'
  && !subjectAddDialog() && !subjectNameField())
openAddSubject()
subjectNameField().props.onChange({ target: { value: '关闭时放弃的科目' } })
const addDialogClose = subjectAddDialog().children[0].children.find((n) => n.type === 'button')
addDialogClose.props.onClick()
check('关闭添加窗口不修改科目列表', !subjectAddDialog() && subjectActionsDisabled() && subjectSaves.length === 0)
openAddSubject()
check('再次打开添加窗口显示空白表单', subjectNameField().props.value === '')
subjectNodes().find((n) => n.props['aria-label'] === '自定义科目的参考考试').props.onChange({ target: { value: 'math1' } })
subjectNodes().find((n) => n.props.placeholder === '例如：数据结构（自命题）').props.onChange({ target: { value: '专业课' } })
subjectNodes().find((n) => n.type === 'textarea').props.onChange({target:{value:'顺序表\n单链表'}})
subjectNodes().find((n) => n.props.placeholder === '自定义题型，例如：名词解释').props.onChange({ target: { value: '名词解释' } })
subjectButton('添加题型').props.onClick()
subjectButton('加入科目列表').props.onClick()
subjectNodes().find((n) => n.type === 'textarea' && n.props.value === '顺序表\n单链表').props.onChange({target:{value:'顺序表\n循环链表'}})
check('加入科目列表后关闭弹窗，在草稿显示新增科目', !subjectAddDialog() && subjectSaves.length === 0 && subjectNodes().some((n) => textOf(n).includes('专业课'))
  && JSON.stringify(subjectsBoot) === originalSubjects)
failSave = true
await subjectButton('保存').props.onClick()
check('保存失败保留草稿并发出错误横幅', subjectSaves.length === 0 && subjectNotices.at(-1)?.message === '模拟保存失败'
  && subjectNotices.at(-1)?.tone === 'bad'
  && subjectState.get(0).customSubjects[0].name === '专业课')
failSave = false
await subjectButton('保存').props.onClick()
check('完成一次提交科目和自定义题型', subjectSaves.length === 1 && subjectSaves[0].customSubjects[0].types[0] === '名词解释'
  && subjectSaves[0].subjects.includes(subjectSaves[0].customSubjects[0].id) && subjectSaves[0].customSubjects[0].referenceSubjectId === 'math1')
check('自定义练习范围跟随科目草稿保存', subjectSaves[0].customSubjects[0].outline.join(',')==='顺序表,循环链表')
subjectState = new Map()
openAddSubject()
subjectNodes().find((n) => n.props['aria-label'] === '自定义科目的参考考试').props.onChange({ target: { value: 'cs408' } })
subjectNodes().find((n) => n.props.placeholder === '自定义题型，例如：名词解释').props.onChange({ target: { value: '简答' } })
const beforeBatch = subjectSaves.length
check('缺少科目名称时禁止加入，弹窗没有保存入口',
  !addDialogButton('保存') && addDialogButton('加入科目列表').props.disabled)
subjectNodes().find((n) => n.props.placeholder === '例如：数据结构（自命题）').props.onChange({ target: { value: '待添加科目' } })
addDialogButton('加入科目列表').props.onClick()
togglePolitics()
openAddSubject()
subjectNameField().props.onChange({ target: { value: '另一门科目' } })
subjectNodes().find((n) => n.props.placeholder === '自定义题型，例如：名词解释').props.onChange({ target: { value: '论述' } })
await subjectButton('保存').props.onClick()
check('添加窗口打开时不会触发科目管理保存', subjectSaves.length === beforeBatch)
addDialogButton('加入科目列表').props.onClick()
check('连续添加只更新科目列表草稿', !subjectAddDialog() && subjectSaves.length === beforeBatch)
await subjectButton('保存').props.onClick()
check('科目管理一次保存新增科目和已有科目的变更', subjectSaves.length === beforeBatch + 1
  && subjectSaves.at(-1).subjects.includes('politics')
  && subjectSaves.at(-1).customSubjects.map(({ name, types }) => `${name}:${types[0]}`).join(',') === '待添加科目:简答,另一门科目:论述')
subjectState=new Map()
openAddSubject()
check('参考考试显示408及独立考试且不受每日科目目录限制',subjectNodes().some((n)=>n.type==='option'&&n.props.value==='cs408')
  &&subjectNodes().some((n)=>n.type==='option'&&n.props.value==='independent')&&!subjectsBoot.subjects.some((s)=>s.id==='cs408'))
subjectNodes().find((n)=>n.props['aria-label']==='自定义科目的参考考试').props.onChange({target:{value:'independent'}})
subjectNodes().find((n)=>n.props.placeholder==='例如：数据结构（自命题）').props.onChange({target:{value:'专业课练习'}})
subjectNodes().find((n)=>n.props.placeholder==='自定义题型，例如：名词解释').props.onChange({target:{value:'简答'}})
const savesBeforeIndependent=subjectSaves.length
check('独立参考考试缺少名称时不能加入科目列表', addDialogButton('加入科目列表').props.disabled)
subjectNodes().find((n)=>n.props['aria-label']==='自定义科目的参考考试名称').props.onChange({target:{value:'示例大学数据结构'}})
subjectNodes().find((n)=>n.props['aria-label']==='自定义科目的参考考试代码').props.onChange({target:{value:'801'}})
subjectButton('加入科目列表').props.onClick()
subjectNodes().find((n)=>n.props['aria-label']==='专业课练习 参考考试科目代码').props.onChange({target:{value:'802'}})
check('编辑独立考试名称代码仍只修改草稿',subjectSaves.length===savesBeforeIndependent&&JSON.stringify(subjectsBoot)===originalSubjects)
await subjectButton('保存').props.onClick()
check('点击完成后统一保存独立考试名称代码',subjectSaves.at(-1).customSubjects[0].referenceSubjectId==='independent'
  &&subjectSaves.at(-1).customSubjects[0].referenceExamName==='示例大学数据结构'&&subjectSaves.at(-1).customSubjects[0].referenceExamCode==='802')
subjectState=new Map()
openAddSubject()
check('新自定义科目默认自主检索',subjectNodes().find((n)=>n.props['aria-label']==='自定义科目的参考考试').props.value==='auto')
subjectNodes().find((n)=>n.props.placeholder==='例如：数据结构（自命题）').props.onChange({target:{value:'示例大学计算机科学与技术'}})
subjectNodes().find((n)=>n.props['aria-label']==='自定义科目的参考考试代码（考试科目或专业）').props.onChange({target:{value:'081200'}})
subjectNodes().find((n)=>n.props.placeholder==='自定义题型，例如：名词解释').props.onChange({target:{value:'简答'}})
const beforeAuto=subjectSaves.length
subjectButton('加入科目列表').props.onClick()
subjectNodes().find((n)=>n.props['aria-label']==='示例大学计算机科学与技术 参考考试科目代码（考试科目或专业）').props.onChange({target:{value:'081201'}})
check('自主检索代码编辑仍只修改草稿',subjectSaves.length===beforeAuto&&JSON.stringify(subjectsBoot)===originalSubjects)
await subjectButton('保存').props.onClick()
check('完成后保存自动检索和专业代码',subjectSaves.at(-1).customSubjects[0].referenceSubjectId==='auto'&&subjectSaves.at(-1).customSubjects[0].code==='081201')
subjectState = new Map()
const beforeDelete = subjectSaves.length
const deleteMath = () => subjectNodes().find((n) => n.props['aria-label'] === '删除数学一')
deleteMath().props.onClick()
subjectButton('继续删除').props.onClick()
check('第二次提醒说明会删除题目与追问',subjectNodes().some((n)=>n.props.role==='dialog'&&n.props['aria-label']==='再次确认删除科目')
  && subjectNodes().some((n)=>textOf(n).includes('作答、收藏、错题和追问')))
subjectButton('取消').props.onClick()
check('取消第二次提醒仍保留科目和原草稿',Boolean(deleteMath())&&subjectSaves.length===beforeDelete)
deleteMath().props.onClick()
subjectButton('继续删除').props.onClick()
subjectButton('确认永久删除').props.onClick()
check('回位完成前保留被删除科目的原按钮', Boolean(deleteMath()) && subjectSaves.length === beforeDelete)
subjectIndex = 0
components.SubjectsModal(subjectProps).props.onDialogExit()
check('两次确认仅加入待删除草稿',!deleteMath()&&subjectSaves.length===beforeDelete)
await subjectButton('保存').props.onClick()
check('完成才提交科目删除',subjectSaves.at(-1).deleteSubjectIds.join()==='math1'&&!subjectSaves.at(-1).subjects.includes('math1'))
let pageStateIndex = 0
const pageInitial = { 0: subjectsBoot, 1: false, 3: 'math1', 4: 'all', 5: 'list', 8: { items: [] }, 14: { kind: 'subjects' } }
stateHook = (value) => { const i = pageStateIndex++; return [Object.hasOwn(pageInitial, i) ? pageInitial[i] : (typeof value === 'function' ? value() : value), () => {}] }
const subjectPage = []
walk(components.Page(), (n) => subjectPage.push(n))
const beforeSave = requests.length
const settingsDraft = { subjects: ['math1', 'politics'], subjectSource: { math1: 'bank' }, customSubjects: [] }
rpcResult = { settings: { ...settingsDraft, activeSubject: 'math1' }, subjects: subjectsBoot.subjects }
await subjectPage.find((n) => n.type === components.SubjectsModal).props.onDone(settingsDraft)
check('完成通过单次设置请求统一保存且保留当前科目', requests.length === beforeSave + 1
  && requests.at(-1).op === 'saveSettings' && requests.at(-1).args.activeSubject === 'math1'
  && requests.at(-1).args.subjects.length === 2 && requests.at(-1).args.subjectSource.math1 === 'bank')
stateHook = useState

// 模拟宿主零点，不依赖测试电脑的时区，也不真的等待午夜。
const timers = new Map(), focusListeners = new Map(), visibilityListeners = new Map()
let timerId = 0
mockWindow.setTimeout = (fn, delay) => { const id = ++timerId; timers.set(id, { fn, delay }); return id }
mockWindow.clearTimeout = (id) => timers.delete(id)
mockWindow.addEventListener = (name, fn) => focusListeners.set(name, fn)
mockWindow.removeEventListener = (name) => focusListeners.delete(name)
mockWindow.document = { visibilityState: 'visible', addEventListener: (name, fn) => visibilityListeners.set(name, fn), removeEventListener: (name) => visibilityListeners.delete(name) }
const beforeMidnight = { today: '2026-11-04', now: '2026-11-04T15:59:50Z', nextDayAt: '2026-11-04T16:00:00Z' }
const afterMidnight = { today: '2026-11-05', now: '2026-11-04T16:00:00Z', nextDayAt: '2026-11-05T16:00:00Z', counts: { math1: { all: 3 } } }
const snapshots = []
const stopExamWatch = components.watchDayChange({ ...beforeMidnight, nextDayAt: '2026-11-05T00:00:00Z',
  nextExamDayAt: '2026-11-05T00:00:00+08:00' })
check('宿主时区不同也在北京时间零点刷新考试日期', [...timers.values()][0].delay === 10_000)
stopExamWatch()
const stopWatch = components.watchDayChange(beforeMidnight, (value) => snapshots.push(value))
check('按宿主的零点安排检查，不使用浏览器当前时区', [...timers.values()][0].delay === 10_000)
rpcResult = afterMidnight
await [...timers.values()][0].fn()
check('跨日自动读取新日期与数量，并安排下次零点', snapshots.at(-1).today === '2026-11-05'
  && snapshots.at(-1).counts.math1.all === 3 && [...timers.values()][0].delay === 86_400_000)
const beforeHidden = requests.length
mockWindow.document.visibilityState = 'hidden'
visibilityListeners.get('visibilitychange')()
check('后台状态变化不重复检查', requests.length === beforeHidden)
mockWindow.document.visibilityState = 'visible'
visibilityListeners.get('visibilitychange')()
await new Promise((resolve) => setImmediate(resolve))
check('从后台恢复时补查日期', requests.length === beforeHidden + 1)
rpcError = new Error('offline')
await focusListeners.get('focus')()
check('临时断网后一分钟重试', [...timers.values()][0].delay === 60_000)
rpcError = null
const beforeStop = snapshots.length
const pendingCheck = focusListeners.get('focus')()
stopWatch()
await pendingCheck
check('卸载后清理定时器和监听，不再更新页面', !timers.size && !focusListeners.size && !visibilityListeners.size && snapshots.length === beforeStop)

for (const activeKind of ['today', 'all']) {
  const state = new Map([[0, { ...beforeMidnight, settings: { subjects: ['math1'] }, subjects: [], counts: { math1: { all: 2 } } }],
    [1, false], [3, 'math1'], [4, activeKind], [5, activeKind === 'today' ? 'detail' : 'list'], [8, { page:activeKind==='all'?2:1,items: [] }]])
  const dayRefs = []
  let si, ri, effects
  stateHook = (value) => {
    const n = si++
    if (!state.has(n)) state.set(n, typeof value === 'function' ? value() : value)
    return [state.get(n), (v) => state.set(n, typeof v === 'function' ? v(state.get(n)) : v)]
  }
  refHook = (value) => dayRefs[ri++] ||= { current: value }
  effectHook = (fn, deps) => effects.push({ fn, deps })
  const renderDay = () => { si = ri = 0; effects = []; components.Page(); return effects.find((e) => e.deps?.length === 4 && e.deps[0] === state.get(0).today).fn }
  renderDay()()
  state.set(0, { ...state.get(0), ...afterMidnight })
  rpcResponder = ({ op,args }) => op === 'ensureDaily' ? { question: { id: 'new-day-q' } }
    : op === 'bootstrap' ? { ...state.get(0), todayMap: { math1: { questionId: 'new-day-q' } }, counts: { math1: { all: 3 } } }
    : { page:args.page,items: [{ id: 'new-day-q' }] }
  const requestStart = requests.length
  renderDay()()
  await new Promise((resolve) => setImmediate(resolve))
  check(`跨日时 ${activeKind} 栏目自动生成当前科目今日题`, requests.slice(requestStart).some((r) => r.op === 'ensureDaily' && r.args.subjectId === 'math1'))
  check(`跨日后 ${activeKind} 栏目数量和今日状态自动同步`, state.get(0).counts.math1.all === 3 && state.get(0).todayMap.math1.questionId === 'new-day-q')
  check(`跨日保留 ${activeKind} 栏目并更新内容`, state.get(4) === activeKind && (activeKind === 'today' ? state.get(6).id === 'new-day-q' : state.get(8).items[0].id === 'new-day-q'))
  if (activeKind === 'today') {
    let resolveOld, generation = 0
    rpcResponder = ({ op }) => op === 'ensureDaily'
      ? generation++ === 0 ? new Promise((resolve) => { resolveOld = resolve }) : { question: { id: 'latest-q' } }
      : { ...state.get(0), counts: { math1: { all: 4 } } }
    state.set(0, { ...state.get(0), today: '2026-11-06' })
    renderDay()()
    state.set(0, { ...state.get(0), today: '2026-11-07' })
    renderDay()()
    await new Promise((resolve) => setImmediate(resolve))
    resolveOld({ question: { id: 'late-old-q' } })
    await new Promise((resolve) => setImmediate(resolve))
    check('旧日期的延迟生成结果不会覆盖当前今日题', state.get(6).id === 'latest-q')
  } else {
    check('跨日刷新保留列表当前页',state.get(8).page===2)
    let resolveOldPage
    rpcResponder=({op})=>op==='listQuestions'?new Promise(resolve=>{resolveOldPage=resolve}):op==='bootstrap'?state.get(0):{}
    state.set(0,{...state.get(0),today:'2026-11-08'})
    renderDay()();await new Promise(resolve=>setImmediate(resolve))
    state.set(8,{page:3,items:[{id:'page-three'}]});renderDay()
    resolveOldPage({page:2,items:[{id:'late-page-two'}]});await new Promise(resolve=>setImmediate(resolve))
    check('跨日延迟响应不会覆盖后来切换的列表页',state.get(8).page===3&&state.get(8).items[0].id==='page-three')
  }
  rpcResponder = null
}
stateHook = useState
refHook = (v) => ({ current: v })
effectHook = () => {}

let threadIndex = 0, sent = 0, prevented = 0
stateHook = (value) => [threadIndex++ === 0 ? '请解释这一步' : value, () => {}]
const widths = []
const thread = components.ThreadPane({ thread: { messages: [] }, onSend: async () => { sent++ }, ratio: 33, onRatioChange: (v) => widths.push(v) })
const threadNodes = []
walk(thread, (n) => threadNodes.push(n))
const textarea = threadNodes.find((n) => n.type === 'textarea')
const sendButton = threadNodes.find((n) => n.props.className?.includes('kd-thread-send'))
check('追问输入框无占位文字，发送按钮只有上箭头', !Object.hasOwn(textarea.props, 'placeholder')
  && sendButton.props['aria-label'] === '发送' && sendButton.children[0].props.name === 'arrow-up' && textOf(sendButton) === '')
const key = (extra = {}) => textarea.props.onKeyDown({ key: 'Enter', preventDefault() { prevented++ }, ...extra })
key({ shiftKey: true }); key({ nativeEvent: { isComposing: true } }); key({ keyCode: 229 })
check('换行与中文输入法确认不触发发送', sent === 0 && prevented === 0)
key(); key({ repeat: true })
check('Enter 发送且按住回车不会重复发送', sent === 1 && prevented === 2)
const separator = threadNodes.find((n) => n.props.role === 'separator')
for (const key of ['ArrowLeft', 'ArrowRight', 'Home', 'End']) separator.props.onKeyDown({ key, preventDefault() {} })
check('分隔线支持键盘调整比例且限制范围', JSON.stringify(widths) === JSON.stringify([35, 31, 20, 55]))
for (const clientX of [400, 1100]) separator.props.onPointerMove({ pointerId: 1, clientX, currentTarget: {
  hasPointerCapture: () => true,
  parentElement: { getBoundingClientRect: () => ({ right: 1200 }), closest: () => ({ querySelector: () => ({ getBoundingClientRect: () => ({ left: 200 }) }) }) },
} })
check('拖动分隔线使用主区域宽度并限制比例', JSON.stringify(widths.slice(-2)) === JSON.stringify([55, 20]))
stateHook = useState
const openingSuggestions = ['计算 $\\int e^x\\sin x\\,dx$ 时，可以怎样分部积分？', '这道题有哪些易错点？']
const nextSuggestions = ['如何用 $$x^2$$ 验证刚才的结论？', '[概念](https://example.test) ![配图](https://example.test/example.png)怎么用？']
const sentSuggestions = []
for (const messages of [[], [{ id: 'reply', role: 'assistant', text: '这是回复。' }]]) {
  const suggestionButtons = []
  walk(components.ThreadPane({ thread: { messages, suggestions: nextSuggestions }, openingSuggestions,
    onSend: async (value, id) => sentSuggestions.push({ value, id }),
  }), (n) => {
    if (n.props.className?.split(' ').includes('kd-thread-suggestion')) suggestionButtons.push(n)
  })
  const expected = messages.length ? nextSuggestions : openingSuggestions
  const expectedTex = messages.length ? 'x^2' : '\\int e^x\\sin x\\,dx'
  const firstSuggestion = resolve(suggestionButtons[0])
  const nodes = []
  walk(suggestionButtons.map(resolve), (node) => nodes.push(node))
  check('追问根据对话状态切换建议，并行内渲染数学公式', suggestionButtons.length === 2
    && nodes.some((node) => node.props.className === 'kd-math-pending' && textOf(node) === expectedTex)
    && !textOf(firstSuggestion).includes('$'))
  check('追问按钮内使用行内容器和安全文本', firstSuggestion.children[0].type === 'span'
    && !nodes.some((node) => ['a', 'img'].includes(node.type) || node.props.className === 'kd-mathblock'))
  await suggestionButtons[0].props.onClick()
  check('点击建议直接发送且携带消息 ID', sentSuggestions.at(-1).value === expected[0] && Boolean(sentSuggestions.at(-1).id))
}

{
  const state = [], refs = []
  let stateIndex, refIndex, finish, showDelta, messageId
  stateHook = (value) => {
    const i = stateIndex++
    if (i >= state.length) state.push(value)
    return [state[i], (update) => { state[i] = typeof update === 'function' ? update(state[i]) : update }]
  }
  refHook = (value) => refs[refIndex++] ??= { current: value }
  const renderThread = (messages = []) => {
    stateIndex = refIndex = 0
    const nodes = []
    walk(components.ThreadPane({
      thread: { messages },
      openingSuggestions,
      onSend: (_text, id, onDelta) => {
        messageId = id
        showDelta = onDelta
        return new Promise((resolve) => { finish = resolve })
      },
    }), (node) => nodes.push(node))
    return nodes
  }
  const bubble = (nodes, role) => nodes.filter((node) => node.props.className?.split(' ').includes(`kd-msg-${role}`))
  const suggestion = renderThread().find((node) => node.props.className?.includes('kd-thread-suggestion') && node.type === 'button')
  const sending = suggestion.props.onClick()
  check('点击追问建议后，收到模型响应前就显示用户气泡',
    bubble(renderThread(), 'user')[0]?.children[0].props.text === openingSuggestions[0])
  showDelta('先代入 ')
  showDelta('$x^2$。')
  check('回复未结束时，助手气泡用 Markdown 显示已收到的正文',
    bubble(renderThread(), 'assistant')[0]?.children[0].props.text === '先代入 $x^2$。')
  const saved = [
    { id: messageId, role: 'user', status: 'sent', text: openingSuggestions[0] },
    { id: 'reply', role: 'assistant', text: '先代入 $x^2$。' },
  ]
  const committed = renderThread(saved)
  check('已保存消息替换临时气泡，避免重复显示', ['user', 'assistant'].every((role) => bubble(committed, role).length === 1))
  finish()
  await sending
  stateHook = useState
  refHook = (value) => ({ current: value })
}

{
  const state = [], refs = []
  let stateIndex, refIndex, copied, sentId
  stateHook = (value) => {
    const i = stateIndex++
    if (i >= state.length) state.push(value)
    return [state[i], (update) => { state[i] = typeof update === 'function' ? update(state[i]) : update }]
  }
  refHook = (value) => refs[refIndex++] ??= { current: value }
  mockWindow.navigator = { clipboard: { writeText: async (text) => { copied = text } } }
  const received = '先计算 $x^2$'
  const failed = { id: 'retry', role: 'user', text: '请给出推导', status: 'failed' }
  const render = (active = true) => {
    stateIndex = refIndex = 0
    const nodes = []
    walk(resolve(components.ThreadPane({ active, thread: { messages: [failed] }, onSend: async (_, id, onDelta) => {
      sentId = id
      onDelta(received)
      throw new Error('已取消')
    } })), (node) => nodes.push(node))
    return nodes
  }
  render().find((node) => node.type === 'textarea').props.onChange({ target: { value: '尚未发送的草稿' } })
  await render().find((node) => node.type === 'button' && textOf(node) === '重试').props.onClick()
  check('追问失败后保留可重试的原问题，继续使用同一消息 ID', sentId === 'retry')
  check('收起追问时隐藏侧栏', render(false).length === 0)
  const reopened = render()
  await reopened.find((node) => node.type === 'button' && textOf(node) === '复制片段').props.onClick()
  check('重开后保留草稿和可复制的回复片段', copied === received
    && reopened.find((node) => node.type === 'textarea').props.value === '尚未发送的草稿')
  delete mockWindow.navigator
  stateHook = useState
  refHook = (value) => ({ current: value })
}

const pageChanges=[]
const pagedNodes=[]
walk(resolve(components.ListPane({list:{total:60,page:1,totalPages:2,items:[{id:'paged-q',stem:'测试题干',summary:'测试题干',typeLabel:'解答题',answerStatus:'verified'}]},
  kind:'all',subjectName:'数学一',selected:[],managing:false,onPage:page=>pageChanges.push(page)})),n=>pagedNodes.push(n))
check('分页显示栏目总量及当前页数',pagedNodes.some(n=>textOf(n).includes('共 60 道'))&&pagedNodes.some(n=>textOf(n)==='第 1 / 2 页'))
check('第一页禁用上一页',pagedNodes.find(n=>n.type==='button'&&textOf(n)==='上一页').props.disabled)
pagedNodes.find(n=>n.type==='button'&&textOf(n)==='下一页').props.onClick()
check('下一页按钮传递正确页码',pageChanges[0]===2)

let updateState,updateEffect,updateRefs=[],updateRefIndex=0,timerDelay,cleared=false,focusListener
stateHook=(initial)=>{updateState??=initial;return [updateState,(value)=>{updateState=typeof value==='function'?value(updateState):value}]}
refHook=(initial)=>{const i=updateRefIndex++;return updateRefs[i]??=( {current:initial} )}
effectHook=(fn)=>{updateEffect=fn}
mockWindow.document={hidden:false}
mockWindow.setInterval=(_fn,delay)=>{timerDelay=delay;return 123}
mockWindow.clearInterval=(id)=>{cleared=id===123}
mockWindow.addEventListener=(name,fn)=>{if(name==='focus')focusListener=fn}
mockWindow.removeEventListener=(name,fn)=>{if(name==='focus'&&focusListener===fn)focusListener=null}
const updateNodes=()=>{updateRefIndex=0;const nodes=[];walk(resolve(components.UpdateCheck({currentVersion:'2.0.0'})),n=>nodes.push(n));return nodes}
rpcResult={currentVersion:'2.0.0',latestVersion:'2.0.1',updateAvailable:true,packageUrl:'https://www.npmjs.com/package/daily-question'}
updateNodes();const stopUpdates=updateEffect()
await new Promise(resolve=>setImmediate(resolve))
check('打开页面自动检查且每6小时重查',requests.at(-1).op==='checkUpdates'&&requests.at(-1).args.force===false&&timerDelay===6*60*60*1000)
check('同时展示当前版本及新版npm链接',updateNodes().some(n=>textOf(n)==='当前版本 v2.0.0')&&updateNodes().some(n=>n.type==='a'&&textOf(n).includes('2.0.1')&&n.props.href===rpcResult.packageUrl))
await updateNodes().find(n=>n.type==='button'&&textOf(n)==='检查更新').props.onClick()
check('手动检查强制重查npm',requests.at(-1).args.force===true)
rpcResult={...rpcResult,latestVersion:'2.0.0',updateAvailable:false}
await updateNodes().find(n=>n.type==='button'&&textOf(n)==='检查更新').props.onClick()
check('无新版时显示已是最新版本',updateNodes().some(n=>n.props.role==='status'&&textOf(n)==='已是最新版本'))
rpcError=new Error('模拟npm断网')
await updateNodes().find(n=>n.type==='button'&&textOf(n)==='检查更新').props.onClick()
check('断网提示重试且保留当前版本',updateNodes().some(n=>n.props.role==='status'&&textOf(n).includes('请重试'))&&updateNodes().some(n=>textOf(n)==='当前版本 v2.0.0'))
rpcError=null;stopUpdates()
check('关闭页面清理更新检查定时器与事件',cleared&&focusListener===null)

{
  const backupState = new Map()
  let backupIndex, backupEffects, restored = false
  stateHook = (initial) => {
    const index = backupIndex++
    if (!backupState.has(index)) backupState.set(index, initial)
    return [backupState.get(index), (value) => backupState.set(index, value)]
  }
  refHook = (value) => ({ current: value })
  effectHook = (fn) => backupEffects.push(fn)
  const nodes = () => {
    backupIndex = 0
    backupEffects = []
    const result = []
    walk(resolve(components.BackupModal({ embedded: true, onRestored: () => { restored = true } })), (node) => result.push(node))
    return result
  }
  const button = (label) => nodes().find((node) => node.type === 'button' && textOf(node) === label)
  rpcResult = [
    { kind: 'before-delete', at: '2026-11-17T08:00:00Z', version: 'test-version', label: '删除数学一前' },
    { kind: 'before-restore', at: '2026-11-17T09:00:00Z', version: 'legacy' },
  ]
  check('备份页分别展示下载、文件恢复和本机恢复点', button('下载备份文件') && button('选择备份文件')
    && nodes().some((node) => node.type === 'h3' && textOf(node) === '导出备份文件')
    && nodes().some((node) => node.type === 'h3' && textOf(node) === '本机恢复点'))
  const unload = backupEffects[0]()
  await new Promise((resolve) => setImmediate(resolve))
  const beforeRestore = requests.length
  check('列表显示具体名称，旧恢复点沿用通用描述', nodes().some((node) => node.type === 'strong' && textOf(node) === '删除数学一前')
    && nodes().some((node) => node.type === 'strong' && textOf(node) === '恢复数据前'))
  button('使用恢复点').props.onClick()
  check('选择恢复点后先确认且显示来源', requests.length === beforeRestore
    && nodes().filter((node) => node.type === 'strong' && textOf(node) === '删除数学一前').length === 2)
  button('取消').props.onClick()
  check('取消确认不会发起恢复', requests.length === beforeRestore && !button('确认恢复'))
  button('删除恢复点').props.onClick()
  check('删除恢复点先显示确认', requests.length === beforeRestore && button('确认删除'))
  button('取消').props.onClick()
  check('取消删除保留恢复点', requests.length === beforeRestore && button('删除恢复点'))
  button('删除恢复点').props.onClick()
  rpcResult = { points: [] }
  await button('确认删除').props.onClick()
  const deletion = requests.at(-1)
  check('确认后删除指定恢复点并刷新列表', deletion.op === 'deleteRecoveryPoint'
    && deletion.args.kind === 'before-delete' && deletion.args.version === 'test-version'
    && deletion.args.confirmed && !button('删除恢复点'))
  const beforeFileRestore = requests.length
  nodes().find((node) => node.type === 'input' && node.props.type === 'file').props.onChange({
    target: { value: 'backup.json', files: [{ name: 'backup.json', text: async () => '{"schemaVersion":1}' }] },
  })
  check('从文件恢复显示文件名并等待确认', requests.length === beforeFileRestore
    && nodes().some((node) => node.type === 'strong' && textOf(node) === 'backup.json'))
  rpcResult = {}
  await button('确认恢复').props.onClick()
  check('确认后提交所选文件并完成恢复', restored && requests.at(-1).op === 'restoreBackup'
    && requests.at(-1).args.confirmed && requests.at(-1).args.data.schemaVersion === 1
    && requests.at(-1).args.fileName === 'backup.json')
  unload()
}

let notificationClock = 0
mockWindow.performance = { now: () => notificationClock }
// The render harness has no DOM. Model the reduced-motion layout commit.
const noticeNode = { ownerDocument: { defaultView: { matchMedia: () => ({ matches: true }) } } }
let commitNotice
function captureNotice(fn, deps, timer) {
  if (deps.length === 1) commitNotice = fn
  if (deps.length === 3) timer(fn)
}
const notificationBody = (node) => node?.children[0]?.children[0]
for (const action of ['auto', 'warn', 'close', 'undo']) {
  let phase, bannerEffect, dismissed, undone = false
  stateHook = (initial) => initial === 'visible' ? [phase ?? initial, (value) => { phase = value }] : useState(initial)
  effectHook = (fn, deps) => captureNotice(fn, deps, timer => { bannerEffect = timer })
  refHook = value => ({ current: value ?? noticeNode })
  const banner = () => resolve(components.NotificationBanner({ id: action, message: '测试通知',
    tone: action === 'close' ? 'bad' : action === 'warn' ? 'warn' : 'ok', onUndo: action === 'undo' ? () => { undone = true } : undefined,
    onDismiss: (id) => { dismissed = id } }))
  const nodes = []
  walk(banner(), (node) => nodes.push(node))
  const closeButton = nodes.find((node) => node.props['aria-label'] === '关闭通知')
  const stopDisplay = bannerEffect()
  const [[showTimer, show]] = timers
  const undoButton = nodes.find((node) => node.type === 'button' && textOf(node) === '撤销')
  check('所有通知统一显示两秒，撤销按钮与关闭按钮互斥', show.delay === 2000
    && (action === 'undo' ? undoButton && !closeButton : closeButton && !undoButton))
  if (action === 'undo') {
    undoButton.props.onClick()
    check('点击撤销会执行操作', undone)
  } else if (action === 'close') closeButton.props.onClick()
  else show.fn()
  stopDisplay()
  check('手动或自动关闭都会进入收回动画', notificationBody(banner()).props.className.includes('is-leaving') && !timers.has(showTimer))
  commitNotice()
  check('减少动效时同步移除横幅', dismissed === action && banner() === null && timers.size === 0)
}

{
  let phase = 'visible', hovering = false, focused = false, stateIndex, bannerEffect, cleanup
  const remaining = { current: 2000 }
  stateHook = () => [
    [phase, (value) => { phase = value }],
    [hovering, (value) => { hovering = value }],
    [focused, (value) => { focused = value }],
  ][stateIndex++]
  refHook = value => value === null ? { current: noticeNode } : remaining
  effectHook = (fn, deps) => captureNotice(fn, deps, timer => { bannerEffect = timer })
  const refresh = () => {
    cleanup?.()
    stateIndex = 0
    const banner = resolve(components.NotificationBanner({ message: '悬停测试' }))
    cleanup = bannerEffect()
    return notificationBody(banner)?.props
  }
  let controls = refresh()
  notificationClock += 900
  controls.onMouseEnter()
  controls = refresh()
  notificationClock += 8000
  check('鼠标停在通知内时暂停，不会自动收回', timers.size === 0 && phase === 'visible')
  controls.onMouseLeave()
  controls = refresh()
  check('移出后仅等待第一次悬停前的剩余时间', [...timers.values()][0].delay === 1100)
  controls.onFocus()
  controls = refresh()
  controls.onMouseEnter()
  controls = refresh()
  controls.onMouseLeave()
  controls = refresh()
  check('鼠标移出时键盘仍在通知内则继续暂停', timers.size === 0)
  notificationClock += 8000
  check('键盘聚焦通知时暂停收回', timers.size === 0)
  controls.onBlur({ currentTarget: { contains: () => false }, relatedTarget: null })
  controls = refresh()
  notificationClock += 600
  controls.onMouseEnter()
  controls = refresh()
  notificationClock += 5000
  controls.onMouseLeave()
  refresh()
  const [expiry] = timers.values()
  check('反复移入移出只累计鼠标在外部的时间', expiry.delay === 500)
  notificationClock += 500
  expiry.fn()
  controls = refresh()
  check('累计两秒后开始收回，退出动画不会再暂停', controls.className.includes('is-leaving') && !controls.onMouseEnter
    && timers.size === 0)
  cleanup?.()
}

{
  const mountBanner = (id) => {
    let phase = 'visible', hovering = false, effect, cleanup
    const remaining = { current: 2000 }
    const update = () => {
      cleanup?.()
      stateHook = (initial) => initial === 'visible' ? [phase, (value) => { phase = value }] : [hovering, (value) => { hovering = value }]
      refHook = value => value === null ? { current: noticeNode } : remaining
      effectHook = (fn, deps) => captureNotice(fn, deps, timer => { effect = timer })
      const body = notificationBody(resolve(components.NotificationBanner({ id, message: id })))
      cleanup = effect()
      return body?.props
    }
    return { update, get phase() { return phase }, unmount: () => cleanup?.() }
  }
  const first = mountBanner('较早通知')
  let firstControls = first.update()
  notificationClock += 500
  const second = mountBanner('较晚通知')
  second.update()
  check('新通知加入后两条横幅仍有各自的计时器', timers.size === 2)
  firstControls.onMouseEnter()
  firstControls = first.update()
  notificationClock += 2000
  const [latestExpiry] = timers.values()
  latestExpiry.fn()
  second.update()
  commitNotice()
  second.update()
  check('悬停旧通知时，新通知独立超时并移除', first.phase === 'visible' && second.phase === 'hidden' && timers.size === 0)
  firstControls.onMouseLeave()
  first.update()
  check('移出旧通知只补足其剩余时间', [...timers.values()][0]?.delay === 1500)
  first.unmount()
  second.unmount()
}

console.log(failures === 0 ? '全部通过' : `${failures} 项失败`)
process.exit(failures === 0 ? 0 : 1)
