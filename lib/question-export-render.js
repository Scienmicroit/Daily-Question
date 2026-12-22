import { readFile } from 'node:fs/promises'
import { lookup } from 'node:dns/promises'
import { get } from 'node:https'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { gfm } from 'micromark-extension-gfm'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { math } from 'micromark-extension-math'
import { mathFromMarkdown } from 'mdast-util-math'
import { toHast } from 'mdast-util-to-hast'
import { toHtml } from 'hast-util-to-html'
import ipaddr from 'ipaddr.js'
import { EXPORT_LIMITS } from './question-export-config.js'
import { safeHttpUrl } from './links.js'
import { withTimeout } from './async.js'
import { bareMathAt, hasBareMath, BARE_MATH_FUNCTION } from './markdown-math.js'

const markdownOptions = { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] }
const parserOptions = { extensions: [...markdownOptions.extensions, math()], mdastExtensions: [...markdownOptions.mdastExtensions, mathFromMarkdown()] }
const printOrigin = 'https://daily-question-print.invalid'
const imageLimit = () => new Error('单张图片超过 8 MiB，请缩小图片后重试')

function walk(node, visit) {
  visit(node)
  for (const child of node.children || []) walk(child, visit)
}

const htmlText = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const mdText = (value) => String(value).replace(/\s+/g, ' ').replace(/[\\[\]*_`#<>|]/g, '\\$&')

function imageType(bytes) {
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return ['png', 'image/png']
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return ['jpg', 'image/jpeg']
  if (/^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))) return ['gif', 'image/gif']
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return ['webp', 'image/webp']
  throw new Error('图片格式无效，仅支持 PNG、JPEG、GIF 和 WebP')
}

async function publicImage(url, signal, redirects = 0) {
  const safe = safeHttpUrl(url)
  const target = safe ? new URL(safe) : null
  if (target?.protocol !== 'https:') throw new Error('远程图片地址必须是公开的 HTTPS 链接')
  if (redirects > 3) throw new Error('图片重定向次数超过 3 次')
  const { address, family } = await lookup(target.hostname.replace(/^\[|\]$/g, ''))
  if (ipaddr.process(address).range() !== 'unicast') throw new Error('图片地址不属于公网')
  signal.throwIfAborted()
  // Connect to the validated address while keeping TLS verification for the original host.
  return new Promise((resolve, reject) => {
    const request = get(target, {
      signal, autoSelectFamily: false, lookup: (_host, _options, callback) => callback(null, address, family),
      headers: { Accept: 'image/png,image/jpeg,image/gif,image/webp' },
    }, async (response) => {
      try {
        if ([301, 302, 303, 307, 308].includes(response.statusCode) && response.headers.location) {
          response.destroy()
          resolve(await publicImage(new URL(response.headers.location, target).href, signal, redirects + 1))
          return
        }
        if (response.statusCode !== 200) throw new Error(`图片服务器返回 HTTP ${response.statusCode}`)
        if (Number(response.headers['content-length']) > EXPORT_LIMITS.imageBytes) throw imageLimit()
        const chunks = []
        let size = 0
        for await (const chunk of response) {
          size += chunk.length
          if (size > EXPORT_LIMITS.imageBytes) throw imageLimit()
          chunks.push(chunk)
        }
        resolve(Buffer.concat(chunks, size))
      } catch (error) {
        response.destroy()
        reject(error)
      }
    })
    request.on('error', reject)
  })
}

export function createExportAssets(signal) {
  const sources = new Map()
  let size = 0
  return {
    async get(url) {
      signal?.throwIfAborted()
      if (sources.has(url)) return sources.get(url)
      if (sources.size >= EXPORT_LIMITS.images) throw new Error('单次最多导出 100 张不同图片，请缩小题目范围')
      const embedded = /^data:image\/(?:png|jpeg|gif|webp);base64,([\da-z+/]+={0,2})$/i.exec(url)
      if (embedded && embedded[1].length > Math.ceil(EXPORT_LIMITS.imageBytes / 3) * 4) throw imageLimit()
      const timeout = AbortSignal.timeout(10_000)
      const bytes = embedded ? Buffer.from(embedded[1], 'base64') : await publicImage(url, signal ? AbortSignal.any([signal, timeout]) : timeout)
      if (bytes.length > EXPORT_LIMITS.imageBytes) throw imageLimit()
      const [extension, mime] = imageType(bytes)
      if (size + bytes.length > EXPORT_LIMITS.totalImageBytes) throw new Error('本批图片超过 40 MiB，请缩小题目范围')
      const image = { bytes, mime, name: `image-${sources.size + 1}.${extension}` }
      size += bytes.length
      sources.set(url, image)
      return image
    },
  }
}

function normalizePrintMath(source) {
  if (!/\$\$|\\[([]/.test(source)) return source
  const literal = []
  walk(fromMarkdown(source, markdownOptions), (node) => {
    if (['code', 'inlineCode', 'html', 'image', 'imageReference', 'definition'].includes(node.type)) {
      literal.push([node.position.start.offset, node.position.end.offset])
    }
  })
  // Pair legacy display delimiters first. A line beginning with “$$ equation”
  // would otherwise start a Markdown math fence and absorb the following prose.
  const delimiters = /^[ \t]*\$\$[ \t]*\r?\n[\s\S]*?^[ \t]*\$\$[ \t]*\r?$|(?<![\\$])\$\$(?!\$)((?:(?!\r?\n[ \t]*\r?\n)[\s\S])*?)(?<![\\$])\$\$(?!\$)|(?<!\\)\\\[([\s\S]+?)(?<!\\)\\\]|(?<!\\)\\\(([^\n]+?)(?<!\\)\\\)/gm
  const normalize = (start, end) => source.slice(start, end).replace(delimiters, (match, dollars, brackets, inline, offset) => {
    if (inline !== undefined) return '$' + inline.trim() + '$'
    const display = (dollars ?? brackets)?.trim()
    if (!display) return match
    const from = start + offset
    const to = from + match.length
    const indent = source.slice(source.lastIndexOf('\n', from - 1) + 1, from)
    const lineEnd = source.indexOf('\n', to)
    const tail = source.slice(to, lineEnd === -1 ? source.length : lineEnd)
    if (/^[ \t]*$/.test(indent) && !tail.trim()) {
      return '$$\n' + display.split(/\r?\n/).map((line) => indent + line.trimStart()).join('\n') + '\n' + indent + '$$'
    }
    if (brackets !== undefined) return '\n$$\n' + display + '\n$$\n'
    return '$$ ' + display.replace(/\r?\n/g, ' ') + ' $$'
  })
  let cursor = 0
  let result = ''
  for (const [start, end] of literal) {
    result += normalize(cursor, start) + source.slice(start, end)
    cursor = end
  }
  return result + normalize(cursor, source.length)
}

function recoverBareFormulas(node) {
  if (!node.children) return
  node.children = node.children.flatMap((child) => {
    if (child.type !== 'text' || !hasBareMath(child.value)) {
      recoverBareFormulas(child)
      return child
    }
    const nodes = []
    let start = 0
    for (let i = 0; i < child.value.length; i++) {
      const formula = bareMathAt(child.value, i)
      if (!formula) continue
      if (i > start) nodes.push({ type: 'text', value: child.value.slice(start, i) })
      const value = formula.replace(BARE_MATH_FUNCTION, '\\$&')
      nodes.push({ type: 'inlineMath', value, data: {
        hName: 'code', hProperties: { className: ['language-math', 'math-inline'] }, hChildren: [{ type: 'text', value }],
      } })
      start = i + formula.length
      i = start - 1
    }
    if (start < child.value.length) nodes.push({ type: 'text', value: child.value.slice(start) })
    return nodes
  })
}

async function richText(value, label, document, assets, format, onProgress, bareMath) {
  let source = typeof value === 'string' && value.trim() ? value : ''
  if (format === 'pdf') source = normalizePrintMath(source)
  const tree = fromMarkdown(source, parserOptions)
  const nodes = []
  const references = new Map()
  const linkedReferences = new Set()
  walk(tree, (node) => {
    if (node.type === 'definition' && !references.has(node.identifier)) references.set(node.identifier, node)
    if (node.type === 'image' || node.type === 'imageReference') nodes.push(node)
    if (node.type === 'linkReference') linkedReferences.add(node.identifier)
  })
  const rewrites = []
  const imageReferences = new Set()
  for (const node of nodes) {
    const url = node.url || references.get(node.identifier)?.url
    try {
      onProgress(`准备图片 · ${label}（本文件已处理 ${document.images.size} 张）`)
      const image = await assets.get(url || '')
      document.images.set(image.name, image)
      rewrites.push({ start: node.position.start.offset, end: node.position.end.offset, alt: node.alt, name: image.name })
      if (node.type === 'imageReference') imageReferences.add(node.identifier)
      if (format === 'pdf') {
        node.type = 'image'
        node.url = `data:${image.mime};base64,${image.bytes.toString('base64')}`
      }
    } catch (error) {
      throw new Error(`${label}图片无法导出，请检查链接或缩小范围（${error.message}）`, { cause: error })
    }
  }
  if (format === 'md') {
    for (const id of imageReferences) {
      const definition = references.get(id)
      if (definition && !linkedReferences.has(id)) {
        rewrites.push({ start: definition.position.start.offset, end: definition.position.end.offset })
      }
    }
    rewrites.sort((a, b) => a.start - b.start)
    return (directory) => {
      let cursor = 0
      let output = ''
      for (const { start, end, alt, name } of rewrites) {
        output += source.slice(cursor, start)
        if (name) output += `![${mdText(alt || '')}](${encodeURIComponent(directory)}/${name})`
        cursor = end
      }
      return output + source.slice(cursor)
    }
  }
  if (bareMath) recoverBareFormulas(tree)
  const html = toHast(tree)
  walk(html, (node) => {
    if (node.tagName === 'a' && !safeHttpUrl(node.properties?.href) && !String(node.properties?.href || '').startsWith('#')) {
      delete node.properties.href
    }
  })
  return `<div data-export-field="${htmlText(label)}">${toHtml(html)}</div>`
}

function metadata(row, config) {
  if (!config.metadata) return ''
  const fields = {
    date: `首次出题日期 ${row.date || '未记录'}`,
    wrongCount: `出错次数 ${row.wrongCount} 次`,
    wrongRate: `出错率 ${row.wrongRate === null ? '无已判定作答' : (row.wrongRate * 100).toFixed(1).replace(/\.0$/, '') + '%'}`,
  }
  return config.fields.map((field) => fields[field]).join(' · ')
}

export async function createExportDocument(file, config, assets, onProgress = () => {}) {
  const document = { title: file.title, subjects: file.groups.map(({ name }) => name), images: new Map() }
  const md = config.format === 'md'
  const parts = []
  const useQuestions = ['questions', 'full'].includes(config.content)
  const useAnswers = config.content !== 'questions'
  const useExplanation = config.content === 'analysis' || (config.content === 'full' && config.includeExplanation)
  const separate = config.content === 'full' && config.layout === 'separate'
  const total = file.groups.reduce((sum, { rows }) => sum + rows.length, 0) * (separate ? 2 : 1)
  let prepared = 0
  const heading = (level, title, cls = '') => parts.push(md ? `${'#'.repeat(level)} ${mdText(title)}`
    : `<h${level}${cls ? ` class="${cls}"` : ''}>${htmlText(title)}</h${level}>`)
  const block = async (value, id, field) => parts.push(await richText(value, `${id} ${field}`, document, assets,
    config.format, onProgress, field === '答案' || field === '解析'))
  const textOr = (value, fallback) => typeof value === 'string' && value.trim() ? value : fallback
  if (md) heading(1, file.title)
  const sections = separate ? [[true, false], [false, true]] : [[useQuestions, useAnswers]]
  for (const [partIndex, [questions, answers]] of sections.entries()) {
    const partTitle = questions ? '题目部分' : useExplanation ? '答案与解析部分' : '答案部分'
    if (md && separate) heading(2, partTitle)
    const level = separate ? 3 : 2
    for (const [groupIndex, group] of file.groups.entries()) {
      if (!md) {
        parts.push(`<section class="subject subject-${groupIndex}${partIndex && !groupIndex && config.sectionPage ? ' new-page' : ''}">`)
        if (separate && !groupIndex) heading(2, partTitle)
      }
      heading(level, group.name)
      let previousType
      for (const [index, row] of group.rows.entries()) {
        if (row.typeLabel !== previousType) {
          heading(level + 1, row.typeLabel, previousType && config.typePage ? 'new-page' : '')
          previousType = row.typeLabel
        }
        const needsIdentifier = separate || (answers && !questions)
        const title = config.numbering ? `第 ${index + 1} 题` : needsIdentifier ? `题目 ${row.id}` : ''
        if (title) heading(level + 2, title)
        const info = md || questions ? metadata(row, config) : ''
        if (info) parts.push(md ? `*${mdText(info)}*` : `<p class="metadata">${htmlText(info)}</p>`)
        const id = `${group.name}第 ${index + 1} 题`
        if (questions) {
          await block(textOr(row.stem, '暂无题干'), id, '题干')
          for (const [optionIndex, option] of row.options.entries()) {
            const key = textOr(option?.key, `选项 ${optionIndex + 1}`)
            parts.push(md ? `**${mdText(key)}.**` : `<div class="option"><strong>${htmlText(key)}.</strong>`)
            await block(textOr(option?.text, '暂无选项内容'), id, `选项 ${key}`)
            if (!md) parts.push('</div>')
          }
          if (config.blank && config.blankTypes.includes(row.type)) {
            parts.push(md ? Array(config.blankSize / 10).fill('---').join('\n\n')
              : `<div class="writing-space" style="height:${config.blankSize}mm"></div>`)
          }
        }
        if (answers) {
          heading(level + 3, '答案')
          await block(textOr(row.answer, '暂无参考答案'), id, '答案')
          if (useExplanation) {
            heading(level + 3, '解析')
            await block(textOr(row.explanation, '暂无解析'), id, '解析')
          }
        }
        onProgress(`整理题目 ${++prepared}/${total}`)
      }
      if (!md) parts.push('</section>')
    }
  }
  if (md) document.markdown = (directory) => parts.map((part) => typeof part === 'function' ? part(directory) : part).join('\n\n') + '\n'
  else document.html = parts.join('\n')
  return document
}

const bodyFont = '"Times New Roman", "Liberation Serif", Times, "Songti SC", SimSun, "Noto Serif CJK SC", DQ, serif'

function printStyles(document, config) {
  const split = config.subjectPage && document.subjects.length > 1
  const named = split ? document.subjects.map((_, i) => `.subject-${i} { page:subject-${i}; }`).join('\n') : ''
  return `
    @font-face { font-family:DQ; src:url('/font.woff2'); }
    @page { size:A4 portrait; margin:${config.margins.map((n) => n + 'mm').join(' ')};
      ${config.footerPage ? `@bottom-right { content:counter(page); font:9pt ${bodyFont}; }` : ''}
    }
    ${named}
    body { font:${config.fontSize}pt/1.65 ${bodyFont}; margin:0; overflow-wrap:anywhere; }
    h1,h2,h3,h4,h5,h6 { break-after:avoid; line-height:1.3; margin:.85em 0 .35em; }
    h2 { font-size:1.5em; } h3 { font-size:1.25em; } h4 { font-size:1.08em; }
    h5,h6 { font-size:1em; }
    .subject > :first-child { margin-top:0; }
    p { margin:.38em 0 .56em; orphans:2; widows:2; }
    .new-page { break-before:page; }
    .metadata { font-size:${Math.max(7, config.fontSize - 4)}pt; color:#50535a; line-height:1.4; break-after:avoid; }
    .writing-space { break-inside:avoid; }
    .option { display:grid; grid-template-columns:max-content minmax(0,1fr); column-gap:.55em;
      align-items:baseline; margin:.18em 0; }
    .option > strong { min-width:1.15em; }
    .option [data-export-field] > :first-child { margin-top:0; }
    .option [data-export-field] > :last-child { margin-bottom:0; }
    .option [data-export-field] > mjx-container[display=true]:first-child { text-align:left; }
    img { max-width:100%; max-height:190mm; object-fit:contain; }
    table { width:100%; table-layout:fixed; border-collapse:collapse; }
    th,td { border:1px solid #888; padding:.25em .4em; }
    tr { break-inside:avoid; }
    code { font: .9em/1.5 ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", monospace; }
    pre { white-space:pre-wrap; overflow-wrap:anywhere; font-size:.88em; line-height:1.5;
      padding:.45em .65em; margin:.6em 0; background:#f6f6f6; border:1px solid #d8d8d8; tab-size:4; }
    pre code { font-size:inherit; }
    mjx-container { font-size:1em; }
    mjx-container svg { max-width:100%; height:auto; }
    mjx-container[display=true] { display:block; text-align:center; margin:.48em 0 .58em; break-inside:avoid; }
    p:has(+ mjx-container[display=true]) { break-after:avoid; }
  `
}

export async function openExportPrinter() {
  const { chromium } = await import('playwright')
  let browser
  try { browser = await chromium.launch({ timeout: 30_000 }) }
  catch (error) {
    throw new Error('无法启动 PDF 引擎。请在宿主插件目录运行 npx playwright install chromium --only-shell，再重试导出。', { cause: error })
  }
  return {
    close: () => browser.close(),
    async render(document, config) {
      const width = Math.floor((210 - config.margins[1] - config.margins[3]) * 96 / 25.4)
      const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width, height: 1000 } })
      const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>${htmlText(document.title)}</title>
        <style>${printStyles(document, config)}</style><body>${document.html}</body></html>`
      await page.route('**/*', async (route) => {
        const url = new URL(route.request().url())
        if (url.origin !== printOrigin) return route.abort()
        const resource = url.pathname
        if (resource === '/') return route.fulfill({
          contentType: 'text/html; charset=utf-8', body: html,
          headers: { 'Content-Security-Policy': "default-src 'none'; script-src 'self'; img-src data:; font-src 'self'; style-src 'unsafe-inline'" },
        })
        if (resource === '/font.woff2') {
          return route.fulfill({ contentType: 'font/woff2',
            body: await readFile(new URL('../vendor/lxgw-wenkai/LXGWWenKai-Regular.woff2', import.meta.url)) })
        }
        if (resource === '/math-output.js') {
          return route.fulfill({ contentType: 'text/javascript', body: await readFile(new URL('./math-output.js', import.meta.url)) })
        }
        const file = resource.match(/^\/mathjax\/(tex-svg\.js|(?:newcm\/svg\/dynamic|input\/tex\/extensions)\/[a-zA-Z0-9_-]+\.js)$/)?.[1]
        if (!file) return route.abort()
        try {
          const body = await readFile(new URL('../vendor/mathjax/' + file, import.meta.url))
          return route.fulfill({ contentType: 'text/javascript', body })
        } catch { return route.abort() }
      })
      try {
        await page.goto(printOrigin + '/', { waitUntil: 'load', timeout: 30_000 })
        if (await page.locator('.math-inline,.math-display').count()) {
          await page.evaluate(() => {
            const root = location.origin + '/mathjax'
            window.MathJax = {
              loader: { paths: { mathjax: root } },
              startup: { typeset: false },
              options: { enableMenu: false, enableEnrichment: false, enableSpeech: false, enableBraille: false,
                enableComplexity: false, enableExplorer: false,
                menuOptions: { settings: { enrich: false, speech: false, braille: false, assistiveMml: false } } },
              tex: { packages: { '[-]': ['require', 'html', 'texhtml', 'setoptions', 'action'] }, autoload: { html: [], action: [] } },
              output: { font: 'mathjax-newcm', fontPath: root + '/newcm', displayOverflow: 'linebreak' },
              svg: { fontCache: 'local' },
            }
            const script = document.createElement('script')
            script.src = root + '/tex-svg.js'
            document.head.append(script)
          })
          await page.waitForFunction(() => typeof window.MathJax?.tex2svgPromise === 'function', null, { timeout: 30_000 })
          await withTimeout(() => page.evaluate(async () => {
            const { cleanMathOutput } = await import('/math-output.js')
            await window.MathJax.startup.promise
            for (const formula of document.querySelectorAll('.math-inline,.math-display')) {
              const display = formula.classList.contains('math-display')
              const placeholder = display ? formula.parentElement : formula
              const bounds = placeholder.closest('th,td,[data-export-field]')
              const em = parseFloat(getComputedStyle(placeholder.parentElement).fontSize)
              const output = await window.MathJax.tex2svgPromise(formula.textContent.trim(), {
                display, em, ex: em / 2, containerWidth: bounds?.clientWidth || document.body.clientWidth,
              })
              const safe = cleanMathOutput(output)
              if (!safe || safe.querySelector('[data-mjx-error]')) {
                throw new Error(`${formula.closest('[data-export-field]')?.dataset.exportField || '题目'}中的公式无法渲染，请检查 LaTeX`)
              }
              placeholder.replaceWith(safe)
            }
          }), { timeoutMs: 25_000, message: 'PDF 公式渲染超时，请减少题目或检查 LaTeX 后重试' })
        }
        await page.evaluate(async () => {
          await document.fonts.ready
          await Promise.all([...document.images].map((img) => img.decode().catch(() => {
            throw new Error(`${img.closest('[data-export-field]')?.dataset.exportField || '题目'}中的图片无法解码，请检查原图`)
          })))
        })
        return await page.pdf({ preferCSSPageSize: true, printBackground: true, timeout: 60_000 })
      } finally { await page.close() }
    },
  }
}
