// Run from the repository root with React 18/19, react-dom and Playwright Chromium installed.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const { outputFiles } = await build({
  bundle: true, write: false,
  stdin: {
    resolveDir: process.cwd(),
    contents: `
      import React from 'react'
      import { createRoot } from 'react-dom/client'
      import { createClient } from './ui/app.js'
      import { numeric } from './ui/numeric.js'
      import { addDays, computeCountdown, examToday, resolveExamDate, yearOptions } from './lib/exam-dates.js'
      import { flushSync } from 'react-dom'
      if (window.numericTest) {
        const root = createRoot(document.getElementById('digits'))
        window.reading = value => flushSync(() => root.render(numeric(React.createElement, value, 3)))
      }
      const boot = { settings: { subjects: [], targetYear: 2028 }, yearOptions: [2027, 2028, 2029], subjects: [], counts: {},
        countdown: { targetDate: '2027-12-18', year: 2028, days: 371, approx: true } }
      const memory = { enabled: false, reinforce: false }
      const fetch = async (_, options) => {
        const { op, args } = JSON.parse(options.body)
        if (op === 'bootstrap' && window.examDates) {
          const today = examToday()
          const years = yearOptions(today, window.examDates)
          const examInfo = resolveExamDate(years[0], window.examDates, today)
          const midnight = addDays(today, 1) + 'T00:00:00+08:00'
          return { ok: true, json: async () => ({ ok: true, result: {
            ...boot, today, now: new Date().toISOString(), nextDayAt: midnight,
            yearOptions: years, settings: { subjects: [], targetYear: years[0] },
            examInfo, countdown: computeCountdown(years[0], examInfo, today),
          } }) }
        }
        if (op === 'saveMemoryPreferences') {
          await new Promise(resolve => setTimeout(resolve, 60))
          if (window.saveFailure) {
            await window.saveFailure
            window.saveFailure = null
            return { ok: false, json: async () => ({ error: { message: '模拟保存失败' } }) }
          }
          Object.assign(memory, args)
        }
        if (op === 'getStudyMemory' || op === 'saveMemoryPreferences') {
          return { ok: true, json: async () => ({ ok: true, result: { ...memory } }) }
        }
        if (op === 'saveSettings' && args.targetYear) {
          await new Promise(resolve => setTimeout(resolve, 40))
          boot.settings = { ...boot.settings, targetYear: args.targetYear }
          return { ok: true, json: async () => ({ ok: true, result: {} }) }
        }
        if (window.failedDaily && op === 'bootstrap') {
          const result = { ...boot, settings: { subjects: ['math1'], activeSubject: 'math1' },
            subjects: [{ id: 'math1', name: '数学一', enabled: true, types: ['single'], typeLabels: ['单项选择题'] },
              { id: 'politics', name: '思想政治理论', enabled: false, types: ['single'], typeLabels: ['单项选择题'] }],
            banks: [{ id: 'sample', name: '测试题库', importedAt: '2026-01-02T15:30:00Z', itemCount: 5 }],
            failures: { math1: { message: '离线测试' } } }
          return { ok: true, json: async () => ({ ok: true, result }) }
        }
        if (window.failedDaily) {
          const result = op === 'importBank'
            ? { mode: 'local', name: '测试', importId: 'sample', items: [], usable: 0, stats: { total: 0 }, warnings: [] }
            : op === 'deleteBank' ? { banks: [], message: '已删除' }
              : { canSave: true, importId: 'sample', fileName: 'demo.md', text: '离线样例' }
          return { ok: true, json: async () => ({ ok: true, result }) }
        }
        if (op === 'bulkQuestions') {
          return { ok: true, json: async () => ({ ok: true, result: { requiresConfirmation: true, protectedCount: 1 } }) }
        }
        if (window.cards) {
          const subject = { id: 'math1', name: '数学一', enabled: true, types: ['single'], typeLabels: ['单项选择题'] }
          const result = op === 'listQuestions' ? { items: window.cards, page: 1, totalPages: 1 }
            : op === 'getQuestion' ? { question: window.cards.find(item => item.id === args.qid) }
            : { ...boot, subjects: [subject], settings: { subjects: ['math1'], activeSubject: 'math1' },
              todayQuestion: { question: window.cards[0] } }
          return { ok: true, json: async () => ({ ok: true, result }) }
        }
        if (op !== 'bootstrap') throw new Error('Offline fixture')
        return { ok: true, json: async () => ({ ok: true, result: boot }) }
      }
      const { Page } = createClient(React, { window, fetch })
      createRoot(document.getElementById('root')).render(React.createElement(Page))
    `,
  },
})
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(3500)
  const errors = []
  page.on('pageerror', error => errors.push(error))
  await page.setContent('<style>html,body,#root{height:100%;margin:0}</style><div id="root"></div>')
  const tenMinutesLeft = Date.parse('2027-12-18T08:20:00+08:00')
  await page.clock.setFixedTime(new Date(tenMinutesLeft))
  await page.evaluate(() => {
    window.numericTest = true
    const digits = document.createElement('div')
    digits.id = 'digits'
    digits.className = 'kd-page'
    digits.style.position = 'fixed'
    digits.style.top = '100%'
    document.body.append(digits)
  })
  await page.addScriptTag({ content: outputFiles[0].text })
  const dialog = page.locator('.kd-fullscreen')
  const child = page.locator('.kd-modal')
  const source = page.locator('.kd-nav').getByRole('button', { name: '设置' })
  const escape = () => page.keyboard.press('Escape')
  const settled = node => node.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished.catch(() => {}))))
  const focused = node => node.evaluate(el => document.activeElement === el)
  const locked = () => page.locator('.kd-practice-screen').evaluate(el => el.inert)
  const absent = node => node.waitFor({ state: 'detached' })
  const add = page.locator('.kd-add-subject')

  async function checkChevron(button, moving = false) {
    const error = await button.evaluate((button, moving) => {
      const center = node => {
        const rect = node.getBoundingClientRect()
        return rect.top + rect.height / 2
      }
      const strokes = [...button.querySelectorAll('.kd-chevron > span')]
      const animations = strokes.flatMap(stroke => stroke.getAnimations())
      if (strokes.length !== 2 || (moving && animations.length !== 2)) throw new Error('Missing chevron strokes or motion')
      const times = animations.map(a => a.currentTime)
      let worst = 0
      for (const fraction of moving ? [0, .125, .25, .375, .5, .625, .75, .875, 1] : [0]) {
        for (const a of animations) a.currentTime = fraction * a.effect.getTiming().duration
        for (const stroke of strokes) worst = Math.max(worst, Math.abs(center(stroke) - center(button)))
      }
      animations.forEach((a, i) => { a.currentTime = times[i] })
      return worst
    }, moving)
    assert(error < .1, 'Chevron off center by ' + error + 'px')
  }

  const clock = page.locator('.kd-clock')
  await clock.getByRole('timer').waitFor()
  assert.equal(await clock.locator('svg').count(), 4)
  assert.deepEqual(await clock.locator('.kd-clock-unit').allTextContents(), ['分', '秒'])
  assert.equal(await clock.locator('.kd-clock-colon').count(), 1)
  assert.equal(await clock.locator('button,select').count(), 0)
  assert.equal(await clock.evaluate(el => getComputedStyle(el, '::after').width), '1px')
  // Keep one page open through the first midnight, the first session and the final midnight.
  const exam = await browser.newPage({ viewport: { width: 1150, height: 760 }, timezoneId: 'America/New_York' })
  exam.setDefaultTimeout(4000)
  exam.on('pageerror', error => errors.push(error))
  await exam.clock.install({ time: new Date('2026-12-18T23:59:50+08:00') })
  await exam.clock.pauseAt(new Date('2026-12-18T23:59:58+08:00'))
  await exam.setContent('<style>html,body,#root{height:100%;margin:0}</style><div id="root"></div>')
  await exam.evaluate(() => { window.examDates = { 2027: { status: 'official', date: '2026-12-19', endDate: '2026-12-20' } } })
  await exam.addScriptTag({ content: outputFiles[0].text })
  const summary = exam.locator('.kd-cd-lines')
  const live = exam.locator('.kd-clock')
  await live.waitFor()
  assert.equal(await live.locator('.kd-clock-approx').count(), 0)
  assert.equal(await exam.locator('.kd-header-top > .kd-clock').count(), 1)
  assert(await live.evaluate(el => Math.abs(el.getBoundingClientRect().right -
    el.firstElementChild.getBoundingClientRect().right - 20) < 1))
  await exam.clock.fastForward(2000)
  await summary.locator('.kd-clock').waitFor()
  assert.equal(await live.count(), 1)
  assert.equal(await summary.locator('.kd-cd-days').count(), 0)
  assert.equal(await live.evaluate(el => getComputedStyle(el, '::after').content), 'none')
  await exam.clock.fastForward(30_599_000)
  await exam.waitForFunction(() => document.querySelector('.kd-clock-face')?.ariaLabel.endsWith('剩余1秒'))
  await exam.clock.fastForward(1000)
  await exam.locator('.kd-cd-started').waitFor()
  assert.equal(await summary.textContent(), '2027考研已开考')
  assert.equal(await live.count(), 0)
  await exam.clock.fastForward(39.5 * 3600_000 - 1000)
  assert.equal(await summary.textContent(), '2027考研已开考')
  await exam.clock.fastForward(1000)
  await live.locator('.kd-clock-approx').waitFor()
  assert.match(await summary.textContent(), /2028/)
  // Move across the three-to-two digit boundary without changing the smaller units.
  const hundred = Date.parse('2027-12-18T08:30:00+08:00') - 100 * 86400_000
  await exam.clock.fastForward(hundred - await exam.evaluate(() => Date.now()))
  await exam.waitForFunction(() => document.querySelector('.kd-clock-face')?.ariaLabel.includes('剩余100天'))
  await exam.evaluate(() => document.querySelector('.kd-page').dispatchEvent(new Event('kd-stop-numbers')))
  const marker = live.locator('.kd-clock-approx')
  const originalX = (await marker.boundingBox()).x
  await exam.clock.fastForward(86400_000)
  await exam.waitForFunction(() => document.querySelector('.kd-clock-face')?.ariaLabel.includes('剩余99天'))
  const onChange = await live.evaluate(el => {
    const day = el.querySelector('.kd-clock-digits')
    for (const a of el.getAnimations({ subtree: true })) { a.pause(); a.currentTime = 0 }
    const delays = selector => [...day.querySelectorAll(selector)].map(n => n.getAnimations()[0].effect.getTiming().delay)
    return { x: day.querySelector('.kd-clock-approx').getBoundingClientRect().x,
      old: delays('[data-glyph]'), next: delays('[data-digit]') }
  })
  assert(Math.abs(onChange.x - originalX) < .1)
  assert.deepEqual(onChange.old, [0, 80, 160])
  assert.deepEqual(onChange.next, [0, 120])
  await exam.close()

  const sample = await page.evaluate(() => {
    const root = document.getElementById('digits')
    const live = () => [...root.querySelectorAll('.kd-place > span:last-child')]
    window.reading('120 天')
    const initial = root.getAnimations({ subtree: true }).length
    window.reading('119 天')
    const delays = live().flatMap(el => el.getAnimations().map(a => a.effect.getTiming().delay))
    const down = live()[2].getAnimations()[0].effect.getKeyframes()[0].transform
    for (const a of root.getAnimations({ subtree: true })) {
      a.pause()
      a.currentTime = 95
    }
    const channels = node => {
      const { transform, opacity, filter } = getComputedStyle(node)
      return [transform, opacity, filter]
    }
    const before = channels(root.querySelector('[data-glyph="2"]'))
    window.reading('120 天')
    const after = channels(live()[1])
    const resumed = live().flatMap(el => el.getAnimations().map(a => a.effect.getTiming().delay))
    const current = root.textContent
    window.reading('131 天')
    const up = live()[2].getAnimations()[0].effect.getKeyframes()[0].transform
    window.reading('1000 天')
    const resized = root.getAnimations({ subtree: true })
    const reflow = resized.length
    for (const a of resized) a.finish()
    window.reading('1111 天')
    const triple = live().flatMap(el => el.getAnimations().map(a => a.effect.getTiming().delay))
    return { initial, delays, down, up, before, after, resumed, current, reflow, triple }
  })
  assert.equal(sample.initial, 0)
  const frames = ms => Math.round(ms * 60 / 1000)
  assert.deepEqual(sample.delays.map(frames), [0, 7])
  assert.deepEqual(sample.triple.map(frames), [0, 5, 10])
  assert.deepEqual(sample.resumed, [0, 0])
  assert(sample.reflow > 0)
  assert.match(sample.down, /translateY\(-0.44em\)/)
  assert.match(sample.up, /translateY\(0.44em\)/)
  assert.deepEqual(sample.before, sample.after)
  assert.equal(sample.current, '120 天')
  // MOT-003: old and new integers have independent delays and share an end time.
  const widths = await page.evaluate(() => {
    const root = document.getElementById('digits')
    const animations = () => root.getAnimations({ subtree: true })
    const glyphs = () => [...root.querySelectorAll('.kd-place > span:last-child')]
    const finish = () => animations().forEach(a => a.finish())
    const seek = ms => animations().forEach(a => { a.pause(); a.currentTime = ms })
    const rects = () => glyphs().map(el => {
      const { x, y, width, height } = el.getBoundingClientRect()
      return [x, y, width, height]
    })
    const timing = el => el.getAnimations().map(a => Math.round(a.effect.getTiming().delay))
    const cases = []
    for (const [from, to] of [['100','10'], ['100','99'], ['99','100'], ['67','1242'], ['2346','3'], ['123','13']]) {
      window.reading(from)
      finish()
      window.reading(to)
      const outgoing = [...root.querySelectorAll('[data-glyph]')]
      const data = { from, to, exit: outgoing.map(el => el.dataset.glyph).join(''),
        out: outgoing.flatMap(timing), enter: glyphs().flatMap(el => el.getAnimations().filter(a =>
          a.effect.getKeyframes()[0].transform || a.effect.getKeyframes()[0]['--kd-digit-y']).map(a => Math.round(a.effect.getTiming().delay))),
        end: Math.round(Math.max(...animations().map(a => a.effect.getComputedTiming().endTime))) }
      seek(data.end)
      const last = rects()
      root.dispatchEvent(new Event('kd-stop-numbers'))
      data.stable = root.textContent === to && !animations().length && !root.querySelector('[data-glyph]') &&
        JSON.stringify(last) === JSON.stringify(rects())
      cases.push(data)
    }
    const shifts = []
    for (const align of ['left', 'center', 'right']) {
      root.querySelector('.kd-integer').style.textAlign = align
      window.reading('100')
      finish()
      const [[x,, step]] = rects()
      window.reading('10')
      seek(150)
      const mid = rects()[0][0]
      shifts.push((mid - x) / step)
      window.reading('100')
      seek(0)
      if (Math.abs(rects()[0][0] - mid) > .05) throw new Error('Jump on reversal')
      root.dispatchEvent(new Event('kd-reduce-motion'))
      if (animations().length || root.textContent !== '100') throw new Error('Stale digits')
    }
    window.reading('9.25 米')
    finish()
    const fractionX = rects().at(-1)[0]
    root.dataset.motionSpeed = '2'
    window.reading('10.25 米')
    const decimal = { x: rects().at(-1)[0] - fractionX, moving: glyphs().slice(2).flatMap(timing),
      end: Math.max(...animations().map(a => a.effect.getComputedTiming().endTime)) }
    delete root.dataset.motionSpeed
    return { cases, shifts, decimal }
  })
  for (const [i, [exit, out, enter, end]] of [
    ['0', [0], [], 600], ['100', [0, 80, 160], [0, 120], 720], ['99', [0, 120], [0, 80, 160], 760],
    ['67', [0, 120], [0, 53, 107, 160], 760], ['2346', [0, 53, 107, 160], [0], 600], ['2', [0], [], 600],
  ].entries()) {
    const { from, to, ...actual } = widths.cases[i]
    assert.deepEqual(actual, { exit, out, enter, end, stable: true }, from + ' → ' + to + ' ' + JSON.stringify(actual))
  }
  widths.shifts.forEach((cells, i) => assert(Math.abs(cells - i * .26) < .005))
  assert.deepEqual(widths.decimal, { x: 0, moving: [], end: 360 })

  await source.click()
  await settled(dialog)
  async function checkPath(root, from, to, duration) {
    const path = root.locator('.kd-panel-frame')
    const frames = await path.evaluate(el => {
      const animation = el.getAnimations().find(a => a.effect.getKeyframes()[0].width)
      const duration = animation.effect.getTiming().duration
      const at = ms => {
        animation.currentTime = ms
        const { x, y, width, height } = el.getBoundingClientRect()
        return { x, y, width, height }
      }
      const first = at(0), last = at(duration)
      animation.finish()
      return { duration, first, last }
    })
    assert.equal(frames.duration, duration)
    for (const [actual, expected] of [[frames.first, from], [frames.last, to]]) {
      for (const key in expected) assert(Math.abs(actual[key] - expected[key]) < 1.2,
        JSON.stringify({ actual, expected, key }))
    }
    await absent(path)
  }
  const nav = dialog.locator('.kd-settings-option')
  const panel = dialog.locator('.kd-settings-content')
  // A settings switch must leave all nine real buttons visible, stationary and clickable.
  const navState = buttons => buttons.evaluateAll(nodes => nodes.map(button => {
    const box = node => {
      const { x, y, width, height } = node.getBoundingClientRect()
      return [x, y, width, height]
    }
    const label = document.createRange()
    label.selectNodeContents(button.lastChild)
    const { x, y } = label.getBoundingClientRect()
    return [button.textContent, ...box(button), ...box(button.querySelector('svg')), x, y, getComputedStyle(button).opacity]
  }))
  const closing = dialog.locator('.kd-panel-layer.is-settings[data-phase=closing]')
  const openingLayer = dialog.locator('.kd-panel-layer.is-settings[data-phase=opening]')
  const navBaseline = await navState(nav)
  assert.equal(navBaseline.length, 9)
  for (const i of [1, 2, 3, 5, 6, 7, 8, 0, 4]) {
    const selected = dialog.locator('.kd-settings-option[aria-current]')
    const previous = await selected.boundingBox()
    const oldLabel = await selected.textContent()
    const oldContent = await panel.locator('.kd-settings-card > :first-child').elementHandle()
    const button = nav.nth(i)
    if (i === 1) {
      await button.hover()
      await page.mouse.down()
      await page.waitForTimeout(100)
      assert.deepEqual(await navState(nav), navBaseline)
      await page.mouse.up()
    } else await button.click()
    // The real outgoing content and its border must complete the reverse
    // path before the incoming section is even mounted.
    const reverse = await closing.locator('.kd-panel-frame').evaluate(frame => {
      const card = document.querySelector('.kd-settings-card')
      const effects = [...frame.getAnimations({ subtree: true }), ...card.getAnimations()]
      const widths = [0, 50, 100].map(ms => {
        for (const a of effects) {
          a.pause()
          a.currentTime = ms
        }
        const box = card.getBoundingClientRect(), border = frame.getBoundingClientRect()
        const error = Math.max(...['x', 'y', 'width', 'height'].map(k => Math.abs(box[k] - border[k])))
        return { error, width: box.width }
      })
      for (const a of effects) a.currentTime = 50
      const durations = effects.map(a => a.effect.getTiming().duration)
      return { widths, durations, inert: card.inert, label: frame.textContent }
    })
    assert.deepEqual(reverse.durations, [100, 100, 100, 100]) // frame, stroke, label and live card
    assert(reverse.inert)
    assert.equal(reverse.label, oldLabel)
    assert(reverse.widths.every(s => s.error < 1), JSON.stringify(reverse))
    assert(reverse.widths[0].width > reverse.widths[1].width && reverse.widths[1].width > reverse.widths[2].width)
    assert(await oldContent.evaluate(el => el.isConnected))
    assert.equal(await openingLayer.count(), 0)
    assert.deepEqual(await navState(nav), navBaseline)
    await checkPath(closing, await panel.boundingBox(), previous, 100)
    assert.equal(await openingLayer.locator('.kd-origin-label').textContent(), await button.textContent())
    assert.equal(await oldContent.evaluate(el => el.isConnected), false)
    await oldContent.dispose()
    assert.equal(await openingLayer.locator('.kd-origin-label svg').count(), 1)
    assert.equal(await openingLayer.locator('button').count(), 0)
    const measurements = await openingLayer.evaluate(layer => {
      const frame = layer.querySelector('.kd-panel-frame')
      const card = layer.previousElementSibling.querySelector('.kd-settings-card')
      const title = card.querySelector('h2')
      const selected = layer.previousElementSibling.querySelector('button[aria-current]')
      const { x, y, width, height } = selected.getBoundingClientRect()
      const path = card.getAnimations().find(a => a.effect.getKeyframes()[0].transform)
      const label = frame.querySelector('.kd-origin-label')
      const effects = [path, ...frame.getAnimations({ subtree: true })]
      const levels = [selected.closest('nav'), card, frame]
        .map(node => Number(getComputedStyle(node).zIndex))
      const samples = [0, 20, 35, 50, 100, 165, 300, 400].map(ms => {
        for (const a of effects) {
          a.pause()
          a.currentTime = ms
        }
        const box = card.getBoundingClientRect(), border = frame.getBoundingClientRect()
        const error = Math.max(...['x', 'y', 'width', 'height'].map(k => Math.abs(box[k] - border[k])))
        return { error, width: box.width, heading: title?.getBoundingClientRect().width,
          opacity: +getComputedStyle(label).opacity,
          clickable: selected.contains(document.elementFromPoint(x + width / 2, y + height / 2)) }
      })
      for (const a of effects) a.currentTime = 165
      return { inert: layer.inert, levels, samples, duration: path.effect.getTiming().duration }
    })
    assert(measurements.inert)
    assert(measurements.levels.every((z, i, levels) => !i || z > levels[i - 1]))
    assert.equal(measurements.duration, 400)
    const { samples } = measurements
    assert(samples.every(s => s.clickable && s.error < 1), JSON.stringify(samples))
    assert.equal(samples[0].opacity, 1)
    assert.equal(samples[5].opacity, 0)
    assert(samples[0].width < samples[1].width && samples[1].width < samples[5].width)
    if (samples[0].heading) assert(samples[1].heading < samples[5].heading)
    assert.deepEqual(await navState(nav), navBaseline)
    await checkPath(dialog, await button.boundingBox(), await panel.boundingBox(), 400)
    assert.deepEqual(await navState(nav), navBaseline)
  }
  await nav.nth(4).click()
  assert.equal(await dialog.locator('.kd-panel-frame').count(), 0)
  await nav.nth(7).click()
  const interrupted = await closing.locator('.kd-panel-frame').evaluate(el => {
    const path = el.getAnimations().find(a => a.effect.getKeyframes()[0].width)
    path.pause()
    path.currentTime = 45
    const { x, y, width, height } = el.getBoundingClientRect()
    return { x, y, width, height }
  })
  await nav.nth(4).click()
  assert.deepEqual(await navState(nav), navBaseline)
  await checkPath(dialog, interrupted, await panel.boundingBox(), 400)
  const controls = dialog.locator('.kd-clock-settings')
  const clockSwitch = controls.getByRole('switch', { name: '显示实时倒计时' })
  const thumb = controls.locator('.kd-switch-thumb')
  async function checkSwitch(enabled, input = clockSwitch) {
    assert.equal(await input.isChecked(), enabled)
    const result = await input.evaluate(node => {
      const el = node.nextElementSibling
      const track = node.getBoundingClientRect()
      const dot = el.getBoundingClientRect()
      const marks = [...el.querySelectorAll('path')].map(path => {
        const mark = path.getBoundingClientRect()
        return [getComputedStyle(path).strokeOpacity, Math.abs(mark.x + mark.width / 2 - dot.x - dot.width / 2),
          Math.abs(mark.y + mark.height / 2 - dot.y - dot.height / 2)]
      })
      return { left: dot.left - track.left, right: track.right - dot.right, top: dot.top - track.top, marks }
    })
    assert.equal(enabled ? result.right : result.left, 3)
    assert.equal(result.top, 3)
    assert.deepEqual(result.marks, enabled ? [['0', 0, 0], ['1', 0, 0]] : [['1', 0, 0], ['0', 0, 0]])
  }
  await checkSwitch(true)
  await clockSwitch.focus()
  await page.keyboard.press('Space')
  assert(await clockSwitch.evaluate(el => el.matches(':focus-visible')))
  const slide = await thumb.evaluate(el => {
    const track = el.previousElementSibling
    const animations = el.parentElement.getAnimations({ subtree: true })
    const sample = time => {
      for (const a of animations) { a.pause(); a.currentTime = time }
      return { left: el.getBoundingClientRect().x - track.getBoundingClientRect().x,
        color: getComputedStyle(track).backgroundColor,
        marks: [...el.querySelectorAll('path')].map(path => Number(getComputedStyle(path).strokeOpacity)) }
    }
    const samples = [0, 50, 100, 150, 200].map(sample)
    animations.forEach(a => a.finish())
    return samples
  })
  const [start, early, mid, late, end] = slide
  assert(start.left > mid.left && mid.left < (start.left + end.left) / 2 && mid.left > end.left)
  assert(mid.color !== start.color && mid.color !== end.color)
  assert(early.marks[0] === 0 && early.marks[1] > 0 && early.marks[1] < 1)
  assert.deepEqual(mid.marks, [0, 0])
  assert(late.marks[0] > 0 && late.marks[0] < 1 && late.marks[1] === 0)
  await checkSwitch(false)
  const reversal = await clockSwitch.evaluate(input => {
    const dot = input.nextElementSibling
    const left = () => dot.getBoundingClientRect().left - input.getBoundingClientRect().left
    input.click()
    const motion = dot.getAnimations().find(a => a.transitionProperty === 'left')
    motion.currentTime = 70
    const before = left()
    input.click()
    return [before, left()]
  })
  assert(reversal[0] > end.left && reversal[0] < start.left && Math.abs(reversal[0] - reversal[1]) < .1)
  const settledSwitch = () => thumb.evaluate(el => Promise.all(el.parentElement.getAnimations({ subtree: true }).map(a => a.finished)))
  await settledSwitch()
  await checkSwitch(false)
  await clockSwitch.click()
  await settledSwitch()
  await checkSwitch(true)

  const yearButton = dialog.getByRole('combobox', { name: '考研年份' })
  assert.equal(await controls.getByRole('button').count(), 2)
  assert.equal(await controls.getByRole('combobox').count(), 0)
  await controls.getByRole('button', { name: '普通数显', exact: true }).click()
  const digitStyle = await clock.locator('.kd-clock-digit').first().evaluate(el => {
    const { fontFamily, fontVariantNumeric } = getComputedStyle(el)
    return { fontFamily, fontVariantNumeric }
  })
  assert.match(digitStyle.fontFamily, /DQ LXGW WenKai/)
  assert.equal(digitStyle.fontVariantNumeric, 'tabular-nums')
  assert.equal(await clock.locator('svg').count(), 0)
  assert.equal(await controls.getByRole('combobox').count(), 0)
  assert.equal(await clock.locator('.kd-clock-old').count(), 4)
  // Inspect the same real control with room below and with only room above.
  const viewport = page.viewportSize()
  const dropdown = dialog.locator('.kd-exam-year .kd-dropdown-list')
  for (const above of [false, true]) {
    if (above) {
      const box = await yearButton.boundingBox()
      await page.setViewportSize({ width: viewport.width, height: Math.ceil(box.y + box.height + 70) })
    }
    await yearButton.click()
    const sample = await yearButton.evaluate(button => {
      const list = document.getElementById(button.getAttribute('aria-controls'))
      const path = list.getAnimations()[0]
      const rect = node => {
        const { x, y, width, height } = node.getBoundingClientRect()
        return [x, y, width, height, parseFloat(getComputedStyle(node).borderRadius)]
      }
      const trigger = rect(button)
      path.pause()
      const frames = [0, 60, 400].map(time => {
        path.currentTime = time
        const [x, y, w, h] = trigger
        for (const dy of [2, h / 2, h - 2]) {
          if (!button.contains(document.elementFromPoint(x + w / 2, y + dy))) throw new Error('Obscured menu trigger')
        }
        return rect(list)
      })
      path.currentTime = 60
      return { trigger, frames, duration: path.effect.getTiming().duration }
    })
    const [first, mid, last] = sample.frames
    assert.equal(sample.duration, 400)
    assert.deepEqual(first, sample.trigger)
    assert(first[3] < mid[3] && mid[3] < last[3])
    assert(first[4] < mid[4] && mid[4] < last[4])
    assert(above ? last[1] < mid[1] && mid[1] < first[1] : last[1] > mid[1] && mid[1] > first[1])
    await yearButton.click()
    const returning = await dropdown.evaluate(list => {
      const path = list.getAnimations()[0]
      path.pause()
      path.currentTime = 0
      const { y, height } = list.getBoundingClientRect()
      const button = list.parentElement.previousElementSibling
      button.style.translate = '16px 0'
      return { y, height, duration: path.effect.getTiming().duration }
    })
    assert.deepEqual(returning, { y: mid[1], height: mid[3], duration: 300 })
    await dropdown.evaluate(async list => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const path = list.getAnimations()[0]
      path.currentTime = 300
      const button = list.parentElement.previousElementSibling
      const end = list.getBoundingClientRect(), target = button.getBoundingClientRect()
      for (const key of ['x', 'y', 'width', 'height']) {
        if (Math.abs(end[key] - target[key]) > .1) throw new Error('Menu missed moved trigger on ' + key)
      }
      if (getComputedStyle(list).borderRadius !== getComputedStyle(button).borderRadius) throw new Error('Wrong return radius')
      path.finish()
    })
    await dropdown.waitFor({ state: 'hidden' })
    await yearButton.evaluate(button => button.style.removeProperty('translate'))
    assert.equal(await yearButton.textContent(), '2028 考研')
    assert(await focused(yearButton))
  }
  await page.setViewportSize(viewport)
  await checkChevron(yearButton)
  await yearButton.click()
  await checkChevron(yearButton, true)
  const options = dialog.getByRole('option')
  assert.deepEqual(await options.allTextContents(), ['2027 考研', '2028 考研', '2029 考研'])
  await options.nth(1).click()
  await checkChevron(yearButton, true)
  await dialog.locator('.kd-exam-year .kd-dropdown-layer:popover-open').waitFor({ state: 'detached' })
  assert.equal(await yearButton.textContent(), '2028 考研')
  await escape()
  await absent(dialog)
  assert.equal(await clock.locator('button,select').count(), 0)
  await clock.locator('.kd-clock-old').first().waitFor({ state: 'attached' })

  // 10:00 → 09:59. Only minutes and seconds remain.
  await page.clock.setFixedTime(new Date(tenMinutesLeft + 1000))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.waitForFunction(() => document.querySelector('[role=timer]').ariaLabel.includes('9分59秒'))
  const incoming = await clock.locator('.kd-clock-digit > span:last-child').evaluateAll(nodes =>
    nodes.flatMap((node, index) => node.getAnimations().map(({ effect }) => ({
      index, ...effect.getTiming(), keys: effect.getKeyframes(),
    }))))
  assert.deepEqual(incoming.map(item => item.index), [0, 1, 2, 3])
  for (const [i, { delay, duration, endDelay, easing, keys }] of incoming.entries()) {
    assert.equal(duration, 600)
    assert.equal(easing, 'linear')
    assert(Math.abs(delay - i * 1000 / 18) < .001)
    assert.equal(frames(delay + duration + endDelay), 46)
    const key = ms => keys.find(k => Math.round(k.offset * duration) === ms)
    assert.equal(key(0).transform, 'translateY(-0.44em) scale(0.4)')
    assert.equal(key(100).transform, 'translateY(-0.224em) scale(0.647)')
    assert.equal(Number(key(100).opacity), .421)
    assert.equal(key(100).filter, 'blur(0.082em)')
    assert.equal(key(260).transform, 'translateY(0.052em) scale(0.966)')
    assert.match(key(500).transform, /translateY\(-0.007em\)/)
    assert.equal(Number(key(600).opacity), 1)
  }
  const outgoing = await clock.locator('.kd-clock-old > span').last().evaluate(node =>
    node.getAnimations()[0].effect.getKeyframes().map(k => [Math.round(k.offset * 600), k.transform, +k.opacity, k.filter]))
  assert.deepEqual(outgoing.find(([ms]) => ms === 100), [100, 'translateY(0.211em) scale(0.707)', .5, 'blur(0.073em)'])
  assert.equal(outgoing.find(([ms]) => ms === 360)[2], 0)
  await clock.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(a => a.finished)))
  assert.equal(await clock.locator('.kd-clock-old').last().evaluate(el => getComputedStyle(el).opacity), '0')

  const frame = page.locator('.kd-origin-frame')
  async function checkOrigin(button, hidden) {
    const state = await button.evaluate(el => ({
      clipped: getComputedStyle(el).clipPath === 'inset(50%)',
      marked: el.hasAttribute('data-kd-origin'),
      sized: el.offsetHeight > 0 && el.offsetWidth > 0,
    }))
    assert.deepEqual(state, { clipped: hidden, marked: hidden, sized: true })
  }
  async function checkOutline(duration, panel = dialog) {
    const samples = await panel.evaluate((shell, duration) => {
      const frame = document.querySelector('.kd-origin-frame')
      const animations = [...shell.getAnimations(), ...frame.getAnimations({ subtree: true })]
      const errors = []
      for (const fraction of [0, .25, .5, .75]) {
        for (const animation of animations) {
          animation.pause()
          animation.currentTime = fraction * duration
        }
        const box = shell.getBoundingClientRect()
        const edge = frame.getBoundingClientRect()
        for (const key of ['left', 'top', 'width', 'height']) errors.push(Math.abs(box[key] - edge[key]))
      }
      for (const animation of animations) {
        animation.currentTime = 0
        animation.play()
      }
      return errors
    }, duration)
    assert(Math.max(...samples) < 1, 'The border must follow the dialog within one pixel')
  }
  await source.click()
  await checkOutline(400)
  const opening = await dialog.evaluate(el => {
    const motion = el.getAnimations().find(a => a.effect.getKeyframes()[0].transform)
    motion.pause()
    motion.currentTime = 0
    const { x, y, width, height } = el.getBoundingClientRect()
    motion.play()
    return { x, y, width, height, duration: motion.effect.getTiming().duration }
  })
  const rect = await page.locator('.kd-nav .kd-btn').last().boundingBox()
  for (const key of Object.keys(rect)) assert(Math.abs(opening[key] - rect[key]) < 1, key)
  assert.equal(opening.duration, 400)
  await settled(dialog)
  assert.equal(await frame.count(), 0)
  // Focus moves into the dialog just before expansion and back to the trigger
  // after animation cleanup but before React detaches the mask.
  await add.evaluate(trigger => {
    window.maskAtFocus = []
    function sample(event) {
      const mask = document.querySelector('.kd-overlay')
      if (!mask || !(event.target === trigger || event.target.matches('.kd-modal'))) return
      window.maskAtFocus.push(getComputedStyle(mask).backgroundColor)
      if (event.target === trigger) document.removeEventListener('focusin', sample)
    }
    document.addEventListener('focusin', sample)
  })
  const originalBox = await add.boundingBox()
  await add.click()
  await checkOrigin(add, true)
  assert.equal(await frame.textContent(), '添加科目')
  await checkOutline(400, child)
  await settled(child)
  await checkOrigin(add, true)
  assert.deepEqual(await add.boundingBox(), originalBox)
  assert.equal(await page.locator('.kd-overlay').evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(18, 27, 52, 0.24)')
  const combo = child.getByRole('combobox', { name: '自定义科目的参考考试' })
  const list = child.locator('.kd-dropdown-list')
  const hidden = node => node.waitFor({ state: 'hidden' })
  const stroke = combo.locator('.kd-chevron span').first()
  const original = await combo.textContent()
  await combo.click()
  const midpoint = await stroke.evaluate(el => {
    const animation = el.getAnimations()[0]
    animation.pause()
    animation.currentTime = animation.effect.getTiming().duration / 2
    return parseFloat(getComputedStyle(el).rotate)
  })
  assert(Math.abs(midpoint) < .1)
  assert.equal(await combo.textContent(), original)
  await combo.click()
  assert.equal(await combo.getAttribute('aria-expanded'), 'false')
  const reverse = await stroke.evaluate(el => el.getAnimations()[0].effect.getKeyframes()[0].rotate)
  assert(Math.abs(parseFloat(reverse)) < .1)
  await checkChevron(combo, true)
  await combo.click()
  await settled(list)
  assert.equal(await combo.getAttribute('aria-expanded'), 'true')
  assert(await list.isVisible())
  assert.equal(await stroke.evaluate(el => getComputedStyle(el).rotate), '-35deg')
  await checkChevron(combo)
  await escape()
  await hidden(list)
  assert(await focused(combo))
  assert(await child.isVisible())
  assert.equal(await stroke.evaluate(el => getComputedStyle(el).rotate), '35deg')
  await combo.press('ArrowDown')
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await hidden(list)
  assert.match(await combo.textContent(), /手动填写/)
  assert(await focused(combo))
  await combo.click()
  await child.getByRole('option', { name: original }).click()
  await hidden(list)
  assert.equal(await combo.textContent(), original)
  assert(await focused(combo))
  await combo.click()
  await page.keyboard.press('Tab')
  const nextField = child.getByPlaceholder('考试科目或专业代码')
  await hidden(list)
  assert(await focused(nextField))
  await combo.click()
  await nextField.click()
  await hidden(list)
  assert(await focused(nextField))
  await combo.click()
  await page.keyboard.press('Shift+Tab')
  await hidden(list)
  assert(await focused(child.getByLabel('自定义题型名称')))
  await page.mouse.click(3, 3)
  assert.equal(await child.count(), 1)
  await page.keyboard.press('Shift+Tab')
  assert(await child.evaluate(el => el.contains(document.activeElement)))
  await escape()
  await checkOrigin(add, true)
  assert.equal(await frame.textContent(), '添加科目')
  await checkOutline(300, child)
  await page.waitForTimeout(225)
  assert(await locked())
  assert(await child.count())
  // Transparent colors can retain the mask's RGB channels.
  assert.match(await page.locator('.kd-overlay').evaluate(el => getComputedStyle(el).backgroundColor), /, 0\)$/)
  await absent(child)
  await checkOrigin(add, false)
  assert.deepEqual(await page.evaluate(() => window.maskAtFocus), ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)'])
  assert(await focused(add))
  assert(await locked())
  await page.keyboard.down('Escape')
  await page.waitForTimeout(70)
  await page.locator('.kd-nav .kd-btn').last().evaluate(el => { el.style.transition = 'none'; el.style.transform = 'translateY(-60px)' })
  await page.waitForTimeout(100)
  const destination = await dialog.evaluate(el => {
    const path = el.getAnimations().find(a => a.effect.getKeyframes()[0].transform)
    const end = path.effect.getKeyframes().at(-1).transform
    return { y: new DOMMatrix(end).f, duration: path.effect.getTiming().duration }
  })
  assert(destination.duration < 300)
  assert(Math.abs(destination.y - (rect.y - 60)) < 1)
  await page.keyboard.up('Escape')
  await absent(dialog)
  await source.evaluate(el => { el.style.transform = ''; el.style.transition = '' })
  assert(await focused(source))
  assert(!await locked())

  await source.click()
  await settled(dialog)
  await escape()
  await checkOutline(300)
  await absent(dialog)
  assert.equal(await frame.count(), 0)
  await source.click()
  await escape()
  await absent(dialog)
  assert.equal(await frame.count(), 0)
  assert(await focused(source))
  // Lose the entire region before or during return, then reacquire it.
  const background = page.locator('.kd-practice-screen')
  for (const during of [false, true]) {
    await source.click()
    await settled(dialog)
    const hide = () => background.evaluate(el => { el.style.visibility = 'hidden' })
    if (!during) await hide()
    await escape()
    if (during) {
      await page.waitForTimeout(45)
      await hide()
    }
    await page.waitForTimeout(55)
    assert(await dialog.evaluate(el => {
      const path = el.getAnimations().find(a => a.effect.getKeyframes()[0].transform)
      const end = new DOMMatrix(path.effect.getKeyframes().at(-1).transform)
      return end.a === 0 && end.d === 0 && Number(getComputedStyle(el).opacity) < 1
    }))
    assert(await locked())
    await background.evaluate(el => { el.style.visibility = '' })
    await frame.waitFor({ state: 'attached' })
    await absent(dialog)
    assert(await focused(source))
    assert(!await locked())
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await source.click()
  assert.equal(await dialog.evaluate(el => el.getAnimations().length), 0)
  assert.equal(await frame.count(), 0)
  await add.click()
  await checkOrigin(add, true)
  await combo.click()
  assert.equal(await list.evaluate(el => el.getAnimations().length), 0)
  await checkChevron(combo)
  await escape()
  assert(!await list.isVisible())
  assert(await focused(combo))
  await page.keyboard.down('Escape')
  await page.keyboard.down('Escape')
  await page.keyboard.up('Escape')
  assert.equal(await child.count(), 0)
  await checkOrigin(add, false)
  assert(await focused(add))
  await escape()
  assert(!await locked())
  assert(await focused(source))

  await page.setViewportSize({ width: 390, height: 780 })
  const bar = page.locator('.kd-mobilebar')
  const memorySwitch = dialog.getByRole('switch', { name: '启用记忆与建议' })
  const reinforce = dialog.getByRole('switch', { name: '每日题目优先巩固薄弱点' })
  await bar.locator('.kd-preview-badge').focus()
  await page.locator('.kd-preview-tooltip:popover-open').waitFor()
  await escape()
  assert.equal(await page.locator(':popover-open').count(), 0)
  for (const name of ['设置', '统计', '记忆与建议']) {
    const button = bar.getByRole('button', { name, exact: true })
    await button.click()
    assert(await locked())
    if (name === '记忆与建议') {
      await checkSwitch(false, memorySwitch)
      await absent(reinforce)
      await memorySwitch.press('Space')
      await checkSwitch(true, memorySwitch)
      await checkSwitch(false, reinforce)
      assert(await focused(memorySwitch))
      // Reverse while the first save is pending, then leave immediately.
      await reinforce.evaluate(input => { input.click(); input.click(); input.click() })
      await checkSwitch(true, reinforce)
    }
    if (name === '设置') {
      await dialog.getByRole('button', { name: '考研日期' }).click()
      const toggle = dialog.getByRole('switch', { name: '显示实时倒计时' })
      assert.equal((await toggle.boundingBox()).width, 36)
      await toggle.click()
      await checkSwitch(false)
      assert.equal(await thumb.evaluate(el => el.parentElement.getAnimations({ subtree: true }).length), 0)
      await absent(clock)
      await absent(controls.locator('.kd-clock-controls'))
      assert.equal(await page.locator('.kd-cd-lines').count(), 1)
      await toggle.click()
      await clock.waitFor()
      assert.equal(await clock.locator('.kd-clock-old').count(), 0)
      assert.equal(await controls.getByRole('combobox').count(), 0)
      assert.equal(await clock.evaluate(el => getComputedStyle(el, '::after').height), '1px')
      const year = dialog.getByRole('combobox', { name: '考研年份' })
      await year.click()
      const box = await dialog.getByRole('listbox').boundingBox()
      assert(box.x >= 0 && box.x + box.width <= 390 && box.y >= 0 && box.y + box.height <= 780)
      await dialog.getByRole('option', { name: '2029 考研' }).click()
      await page.waitForFunction(() => document.querySelector('.kd-exam-year .kd-select')?.textContent.includes('2029'))
      assert(await focused(year))
      assert.equal(await dialog.getByRole('listbox').count(), 0)
    }
    await escape()
    assert(await focused(button), name)
    assert(!await locked())
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 780 })
    const region = width === 390 ? bar : page.locator('.kd-nav-actions')
    for (const name of ['统计', '设置', '记忆与建议']) {
      const expected = name === '记忆与建议' ? name + '测试' : name
      await region.getByRole('button', { name, exact: true }).click()
      assert.equal(await frame.textContent(), expected, width + 'px 展开' + name)
      await settled(dialog)
      if (name === '记忆与建议') {
        await checkSwitch(true, memorySwitch)
        await checkSwitch(true, reinforce)
        const toggle = width === 390 ? reinforce : memorySwitch
        await page.evaluate(() => {
          window.saveFailure = new Promise(resolve => { window.failSave = resolve })
        })
        await toggle.press('Space')
        assert.equal(await toggle.isChecked(), false)
        assert.equal(await toggle.evaluate(el => el.nextElementSibling.getAnimations()
          .find(a => a.transitionProperty === 'left').effect.getTiming().duration), 200)
        await page.evaluate(() => window.failSave())
        await dialog.getByRole('alert').waitFor()
        await toggle.evaluate(el => Promise.all(el.parentElement.getAnimations({ subtree: true }).map(a => a.finished)))
        await checkSwitch(true, toggle)
        assert(await focused(toggle))
      }
      await escape()
      assert.equal(await frame.textContent(), expected, width + 'px 收回' + name)
      await absent(dialog)
    }
  }
  // A bottom notice must slide by its full height without flattening the text or button.
  const slot = page.locator('.kd-notification-slot')
  async function checkSlide(opening) {
    const samples = await slot.evaluate(node => {
      const banner = node.querySelector('.kd-notification')
      const motion = node.getAnimations()[0]
      motion.pause()
      const frames = [0, .15, .3, .5, 1].map(fraction => {
        motion.currentTime = motion.effect.getTiming().duration * fraction
        return {
          top: banner.getBoundingClientRect().top,
          heights: [banner, ...banner.children].map(el => el.getBoundingClientRect().height),
          bottom: node.parentElement.getBoundingClientRect().bottom,
          clipBottom: Math.min(...[banner.parentElement, node, node.parentElement]
            .filter(el => getComputedStyle(el).overflowY !== 'visible')
            .map(el => el.getBoundingClientRect().bottom)),
        }
      })
      motion.finish()
      return frames
    })
    if (!opening) samples.reverse()
    const start = samples[0]
    assert.equal(start.top, start.bottom)
    assert.equal(samples.at(-1).top, start.bottom - start.heights[0])
    for (const [i, sample] of samples.entries()) {
      assert.deepEqual(sample.heights, start.heights)
      assert.equal(sample.clipBottom, sample.bottom, 'No gap below the sliding banner')
      if (i) assert(sample.top <= samples[i - 1].top)
    }
  }
  await source.click()
  await settled(dialog)
  await dialog.getByRole('button', { name: '考研日期' }).click()
  await dialog.getByRole('combobox', { name: '考研年份' }).click()
  await dialog.getByRole('option', { name: '2027 考研' }).click()
  await slot.waitFor({ state: 'attached' })
  await checkSlide(true)
  await dialog.locator('.kd-dropdown-layer:popover-open').waitFor({ state: 'detached' })
  await escape()
  await absent(dialog)
  await slot.getByRole('button', { name: '关闭通知' }).click()
  await checkSlide(false)
  await absent(slot)
  const failure = await browser.newPage()
  failure.setDefaultTimeout(3500)
  failure.on('pageerror', error => errors.push(error))
  await failure.setContent('<style>html,body,#root{height:100%;margin:0}</style><div id="root"></div>')
  await failure.evaluate(() => { window.failedDaily = true })
  await failure.addScriptTag({ content: outputFiles[0].text })
  const settings = failure.locator('.kd-settings-screen')
  const outline = failure.locator('.kd-origin-frame')
  for (const [name, section] of [['切换出题来源', '科目管理'], ['题库管理', '题库管理']]) {
    const entry = failure.locator('.kd-empty .kd-btn').filter({ hasText: name })
    await entry.click()
    await checkOrigin(entry, true)
    assert.equal(await outline.textContent(), name)
    assert.equal(await settings.locator('.kd-settings-option[aria-current]').textContent(), section)
    await checkOutline(400, settings)
    await settled(settings)
    await checkOrigin(entry, true)
    assert.equal(await failure.locator('[data-kd-origin]').count(), 1)
    await settings.getByRole('button', { name: '返回练习' }).click()
    await checkOrigin(entry, true)
    assert.equal(await outline.textContent(), name)
    await checkOutline(300, settings)
    await absent(settings)
    await checkOrigin(entry, false)
    assert(await focused(entry))
  }
  await failure.locator('.kd-empty .kd-btn').filter({ hasText: '切换出题来源' }).click()
  await settled(settings)
  const deleteMath = failure.locator('[data-motion-id="delete-subject-math1"]')
  const deleteOther = failure.locator('[data-motion-id="delete-subject-politics"]')
  const confirmation = failure.locator('.kd-modal')
  const sectionButtons = settings.locator('.kd-settings-option')
  const pending = settings.locator('.kd-manage-subject-label input').last()
  const cancelNested = async entry => {
    await settled(confirmation)
    await checkOrigin(entry, true)
    await confirmation.getByRole('button', { name: /^(取消|返回)$/ }).click()
    await checkOrigin(entry, true)
    await absent(confirmation)
    await checkOrigin(entry, false)
    assert(await focused(entry))
  }
  const saved = await pending.isChecked()
  await pending.click()
  for (const entry of [sectionButtons.nth(1), settings.locator('.kd-stats-heading button')]) {
    await entry.click()
    await cancelNested(entry)
  }
  await sectionButtons.nth(1).click()
  await confirmation.getByRole('button', { name: '放弃更改' }).click()
  // Reversing an in-flight return must not bring back a discarded draft.
  await failure.waitForFunction(() => document.querySelector('.kd-panel-layer[data-phase=closing]'))
  assert.equal(await confirmation.count(), 0)
  const switchTo = async i => {
    await sectionButtons.nth(i).click()
    const incoming = settings.locator('.kd-panel-layer[data-phase=opening]')
    await failure.waitForFunction(() => document.querySelector('.kd-panel-layer[data-phase=opening]'))
    await absent(incoming)
  }
  await switchTo(0)
  assert.equal(await pending.isChecked(), saved, '重新展开时不应恢复已放弃的修改')
  await switchTo(1)
  const deleteBank = settings.locator('[data-motion-id="delete-bank-sample"]')
  await deleteBank.click()
  await cancelNested(deleteBank)
  await deleteBank.click()
  await settled(confirmation)
  await confirmation.getByRole('button', { name: '删除题库' }).click()
  await checkOrigin(deleteBank, true)
  await absent(confirmation)
  await absent(deleteBank)
  for (const [i, name] of [[1, '本地解析 Markdown'], [2, '导入大纲'], [3, '导入真题']]) {
    if (i > 1) {
      await switchTo(i)
      await settings.getByRole('combobox', { name: '科目', exact: true }).click()
      await settings.getByRole('option', { name: '数学一' }).click()
      if (i === 3) await settings.getByRole('spinbutton').fill('2025')
    }
    const entry = settings.locator('button').filter({ hasText: name }).first()
    const chooser = failure.waitForEvent('filechooser')
    await entry.click()
    await (await chooser).setFiles({ name: 'demo.md', mimeType: 'text/markdown', buffer: Buffer.from('离线样例') })
    await cancelNested(entry)
  }
  await switchTo(0)
  for (const button of [deleteMath, deleteOther]) {
    const rect = await button.boundingBox()
    await button.click()
    await checkOrigin(button, true)
    await checkOrigin(button === deleteMath ? deleteOther : deleteMath, false)
    assert.equal(await outline.textContent(), '删除')
    assert.equal(await outline.evaluate(el => getComputedStyle(el).borderColor),
      await button.evaluate(el => getComputedStyle(el).color))
    await checkOutline(400, confirmation)
    await settled(confirmation)
    await confirmation.getByRole('button', { name: '继续删除' }).click()
    assert.equal(await confirmation.getAttribute('aria-label'), '再次确认删除科目')
    assert.equal(await outline.count(), 0)
    await checkOrigin(button, true)
    if (button === deleteMath) await failure.keyboard.press('Escape')
    else await confirmation.getByRole('button', { name: '确认永久删除' }).click()
    await checkOrigin(button, true)
    await checkOutline(300, confirmation)
    const destination = await outline.evaluate(el => {
      const animation = el.getAnimations().find(a => a.effect.getKeyframes()[0].left)
      animation.pause()
      animation.currentTime = animation.effect.getTiming().duration
      const { x, y, width, height } = el.getBoundingClientRect()
      animation.play()
      return { x, y, width, height }
    })
    for (const key of Object.keys(rect)) assert(Math.abs(destination[key] - rect[key]) < 1, key)
    await absent(confirmation)
    if (button === deleteMath) {
      await checkOrigin(button, false)
      assert(await focused(button))
    }
  }
  await absent(deleteOther)
  assert.match(await settings.innerText(), /1 个科目待删除/)
  assert(await focused(settings.locator('.kd-manage-subject-label input')))
  await failure.emulateMedia({ reducedMotion: 'reduce' })
  await deleteMath.click()
  await confirmation.getByRole('button', { name: '取消' }).click()
  await absent(confirmation)
  await checkOrigin(deleteMath, false)
  assert(await focused(deleteMath))
  await failure.close()

  const practice = await browser.newPage({ viewport: { width: 1000, height: 790 } })
  practice.setDefaultTimeout(3500)
  practice.on('pageerror', error => errors.push(error))
  await practice.route('http://practice.test/**', route => {
    const asset = route.request().url().split('/vendor/mathjax-4.1.3/')[1]
    if (asset) return route.fulfill({ path: 'vendor/mathjax/' + asset })
    if (route.request().resourceType() !== 'document') return route.abort()
    return route.fulfill({ contentType: 'text/html', body: '<style>html,body,#root{height:100%;margin:0}</style><div id="root"></div>' })
  })
  await practice.goto('http://practice.test/')
  await practice.evaluate(() => {
    window.cards = Array.from({ length: 12 }, (_, i) => ({
      id: 'q' + i, stem: '第 ' + i + ' 道题', summary: '题目 ' + i, type: 'single', typeLabel: '单项选择题',
      subjectName: '数学一', assignedDate: '2026-12-12', answerState: 'locked', attemptCount: 0, difficulty: 3,
    }))
  })
  await practice.addScriptTag({ content: outputFiles[0].text })
  const all = practice.getByRole('tab', { name: /全部/ })
  await all.click()
  const action = name => practice.getByRole('button', { name, exact: true })
  await action('批量管理').click()
  await settled(practice.locator('.kd-bulkbar'))
  await practice.locator('.kd-list-row input').first().click()
  await action('删除题目').click()
  const firstDialog = practice.locator('.kd-modal')
  await settled(firstDialog)
  const shell = await firstDialog.elementHandle()
  await action('确认删除').click()
  await action('仍要永久删除').waitFor()
  assert(await shell.evaluate(el => el === document.querySelector('.kd-modal') && !el.getAnimations().length))
  await action('取消').click()
  await absent(firstDialog)
  assert(await focused(action('删除题目')))
  await action('完成管理').click()
  await absent(practice.locator('.kd-bulkbar'))
  const row = practice.locator('[data-question-id=q4]')
  const detail = practice.locator('.kd-question-card')
  const back = practice.getByRole('button', { name: '返回列表' })
  await row.waitFor()
  await settled(practice.locator('.kd-view'))
  await practice.locator('.kd-main-scroll').evaluate(el => { el.scrollTop = 300 })
  const cardBox = await row.boundingBox()
  await practice.mouse.click(cardBox.x + 30, cardBox.y + 30)
  const detailBox = await detail.boundingBox()
  await checkPath(practice, cardBox, detailBox, 400)
  await back.click()
  await checkPath(practice, detailBox, cardBox, 300)
  assert(await focused(row.locator('.kd-list-open')))
  // A formula can grow after the automatic focus handoff. Test without
  // relying on Chromium's built-in scroll anchoring to repair the position.
  const above = practice.locator('[data-question-id=q3]')
  const checkPosition = async () => {
    await practice.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const y = (await row.boundingBox()).y
    assert(Math.abs(y - cardBox.y) < 1.2, 'Card shifted by ' + (y - cardBox.y) + 'px')
  }
  await above.evaluate(el => { el.style.minHeight = (el.getBoundingClientRect().height + 96) + 'px' })
  await checkPosition()
  await above.evaluate(el => { el.style.minHeight = '' })
  await checkPosition()
  await row.locator('.kd-list-open').press('Enter')
  const midway = await practice.locator('.kd-panel-frame').evaluate(el => {
    const path = el.getAnimations().find(a => a.effect.getKeyframes()[0].width)
    path.pause()
    path.currentTime = 90
    const { x, y, width, height } = el.getBoundingClientRect()
    return { x, y, width, height }
  })
  await all.evaluate(el => el.click())
  await row.waitFor()
  await checkPath(practice, midway, cardBox, 300)
  await row.locator('.kd-list-open').press('Enter')
  await detail.waitFor()
  await absent(practice.locator('.kd-panel-frame'))
  for (const index of [11, 0]) {
    await practice.evaluate(index => {
      const cards = window.cards
      cards.splice(index, 0, ...cards.splice(cards.findIndex(c => c.id === 'q4'), 1))
    }, index)
    await back.click()
    await row.waitFor()
    await checkPosition()
    await absent(practice.locator('.kd-panel-frame'))
    await checkPosition()
    await row.locator('.kd-list-open').press('Enter')
    await detail.waitFor()
    await absent(practice.locator('.kd-panel-frame'))
  }
  await practice.evaluate(() => { window.cards.shift() })
  await back.click()
  await checkPath(practice, detailBox, { width: 0, height: 0 }, 300)
  assert.equal(await row.count(), 0)
  await practice.emulateMedia({ reducedMotion: 'reduce' })
  await practice.locator('.kd-list-open').first().click()
  await detail.waitFor()
  assert.equal(await practice.locator('.kd-panel-frame').count(), 0)
  await back.click()
  await practice.locator('.kd-list-row').first().waitFor()
  assert.equal(await practice.locator('.kd-panel-frame').count(), 0)
  await practice.setViewportSize({ width: 390, height: 780 })
  await practice.locator('.kd-mobilebar').getByRole('button', { name: '设置' }).click()
  const buttons = practice.locator('.kd-settings-option')
  await buttons.nth(1).click()
  assert.equal(await practice.locator('.kd-panel-frame').count(), 0)
  await practice.emulateMedia({ reducedMotion: 'no-preference' })
  const narrow = await navState(buttons)
  await buttons.nth(4).click()
  await buttons.nth(7).click()
  assert.deepEqual(await navState(buttons), narrow)
  await practice.waitForFunction(() => document.querySelector('.kd-panel-layer[data-phase=opening]'))
  await checkPath(practice, await buttons.nth(7).boundingBox(), await practice.locator('.kd-settings-content').boundingBox(), 400)
  assert.equal(await buttons.nth(7).getAttribute('aria-current'), 'page')
  await checkMotionSettings(practice)
  async function checkMotionSettings(view) {
    const speed = view.getByRole('slider', { name: '动效速度' })
    const fill = view.locator('.kd-speed-fill')
    const toggle = name => view.getByRole('switch', { name, exact: true })
    const reset = view.getByRole('button', { name: '恢复默认', exact: true })
    const settings = view.locator('[data-section="motion"]')
    const exam = view.locator('[data-section="exam-date"]')
    const layers = view.locator('.kd-panel-layer')
    const duration = node => node.evaluate(el => el.getAnimations()[0]?.effect.getTiming().duration || 0)
    const switches = () => view.locator('.kd-motion-options input[role=switch]').evaluateAll(nodes => nodes.map(n => n.checked))
    assert.deepEqual(await switches(), [false, true, true, true, true, true])
    assert.equal(await speed.inputValue(), '1')
    assert(await view.locator('.kd-motion-options').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    await speed.click({ position: { x: 4, y: 20 } })
    assert.equal(await speed.inputValue(), '0.5')
    assert.equal(await duration(fill), 300)
    await speed.press('End')
    assert.equal(await speed.getAttribute('aria-valuetext'), '2.00 倍')
    assert.equal(await duration(fill), 300)
    await fill.evaluate(el => { const a = el.getAnimations()[0]; a.pause(); a.currentTime = 60 })
    const sampled = await fill.evaluate(el => el.getBoundingClientRect().width)
    await speed.press('Home')
    const first = await fill.evaluate(el => el.getAnimations()[0].effect.getKeyframes()[0].width)
    assert(Math.abs(parseFloat(first) - sampled) < 1)
    await settled(fill)
    await view.locator('.kd-motion-value').evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(a => a.finished)))
    await speed.scrollIntoViewIfNeeded()
    const rect = await speed.boundingBox()
    const y = rect.y + rect.height / 2
    await view.mouse.move(rect.x + 10, y)
    await view.mouse.down()
    const feedback = () => fill.evaluate(el => getComputedStyle(el, '::after').transitionDuration)
    assert.equal(await feedback(), '0.1s')
    await view.mouse.move(rect.x + 10 + .7 * (rect.width - 20), y)
    assert.equal(await speed.inputValue(), '1.55')
    assert.equal(await duration(fill), 100)
    assert.equal(await view.locator('.kd-speed-ticks > span').count(), 31)
    const digits = view.locator('.kd-motion-value')
    const delays = await digits.evaluate(el => [...el.querySelectorAll('.kd-place > :last-child')].map(n => {
      const t = n.getAnimations()[0]?.effect.getTiming()
      return t ? [Math.round(t.duration * 1.55), Math.round(t.delay * 1.55 * 60 / 1000)] : null
    }))
    assert.deepEqual(delays, [[600, 0], null, [600, 7]])
    await view.mouse.move(rect.x + 10 + .3 * (rect.width - 20), y)
    await view.mouse.up()
    assert.equal(await feedback(), '0.22s')
    assert.equal(await speed.inputValue(), '0.95')
    await reset.click()
    assert.equal(await duration(fill), 300)
    await toggle('数字滚动').click()
    await speed.press('End')
    assert.equal(await digits.evaluate(el => el.getAnimations({ subtree: true }).length), 0)
    await toggle('减少动效').click()
    assert.equal(await speed.count(), 0)
    assert.deepEqual(await switches(), [true])
    await exam.click()
    assert.equal(await layers.count(), 0)
    await settings.click()
    await toggle('减少动效').click()
    assert.equal(await speed.inputValue(), '2')
    assert.equal(await toggle('数字滚动').isChecked(), false)
    await toggle('数字滚动').click()
    await toggle('卡片展开').click()
    await toggle('下拉菜单收回').click()
    await view.setViewportSize({ width: 1280, height: 800 })
    await exam.click()
    assert.equal(await duration(view.locator('.kd-panel-frame')), 50)
    await absent(layers)
    const controls = view.locator('.kd-clock-settings')
    await controls.getByRole('switch', { name: '显示实时倒计时' }).check()
    await controls.getByRole('button', { name: '普通数显', exact: true }).click()
    assert.equal(await controls.getByRole('combobox').count(), 0)
    const combo = view.getByRole('combobox', { name: '考研年份' })
    const menu = view.locator('.kd-exam-year .kd-dropdown-list')
    await combo.click()
    assert.equal(await duration(menu), 200)
    await settled(menu)
    await combo.press('Escape')
    assert.equal(await duration(menu), 0)
    assert(await focused(combo))
    await settings.click()
    await absent(layers)
    for (const name of ['卡片展开', '卡片收回', '下拉菜单收回', '下拉菜单展开']) await toggle(name).click()
    await exam.click()
    assert.equal(await duration(view.locator('.kd-panel-frame')), 200)
    await absent(layers)
    await combo.click()
    assert.equal(await duration(menu), 0)
    await combo.press('Escape')
    assert.equal(await duration(menu), 150)
    await settled(menu)
    await settings.click()
    await absent(layers)
    await view.reload()
    await view.addScriptTag({ content: outputFiles[0].text })
    await view.locator('.kd-nav').getByRole('button', { name: '设置' }).click()
    await settled(view.locator('.kd-fullscreen'))
    await settings.click()
    await absent(layers)
    assert.deepEqual(await switches(), [false, true, false, false, true, true])
    assert.equal(await speed.inputValue(), '2')
    await view.emulateMedia({ reducedMotion: 'reduce' })
    await view.locator('.kd-motion-options input[role=switch]:disabled').waitFor()
    assert(await toggle('减少动效').isDisabled())
    assert.equal(await speed.count(), 0)
    assert.deepEqual(await switches(), [true])
    await view.emulateMedia({ reducedMotion: 'no-preference' })
    await view.locator('.kd-motion-options input[role=switch]:disabled').waitFor({ state: 'detached' })
    await reset.click()
    assert.deepEqual(await switches(), [false, true, true, true, true, true])
    assert.equal(await speed.inputValue(), '1')
  }
  await practice.emulateMedia({ reducedMotion: 'no-preference' })
  // Resize the mounted settings panel. Each row must fill the body's content
  // width, including the two cards above the full-width countdown.
  for (const [section, selector] of [
    ['about', '.kd-update'], ['motion', '.kd-motion-group'], ['exam-date', '.kd-exam-card'],
  ]) {
    await practice.locator('[data-section="' + section + '"]').click()
    await absent(practice.locator('.kd-panel-layer'))
    const body = practice.locator('.kd-settings-section > .kd-modal-body')
    await body.locator(selector).first().waitFor()
    for (const width of [390, 1190, 1600, 600]) {
      await practice.setViewportSize({ width, height: 850 })
      const layout = await body.evaluate((el, selector) => {
        const style = getComputedStyle(el)
        const left = el.getBoundingClientRect().left + el.clientLeft
        const start = left + parseFloat(style.paddingLeft)
        const end = left + el.clientWidth - parseFloat(style.paddingRight)
        const rows = new Map()
        for (const card of el.querySelectorAll(selector)) {
          const box = card.getBoundingClientRect()
          if (!rows.has(box.top)) rows.set(box.top, [])
          rows.get(box.top).push(box)
        }
        return {
          overflow: el.scrollWidth - el.clientWidth,
          columns: [...rows.values()].map(row => row.length),
          aligned: [...rows.values()].every(row => Math.abs(row[0].left - start) < 1 &&
            Math.abs(row.at(-1).right - end) < 1 && Math.abs(row[0].width - row.at(-1).width) < 1),
        }
      }, selector)
      const context = section + ' at ' + width + 'px: ' + JSON.stringify(layout)
      assert(layout.aligned && layout.overflow <= 1, context)
      if (section !== 'about') {
        assert.deepEqual(layout.columns, section === 'motion' ? (width <= 600 ? [1, 1, 1, 1, 1] : [1, 2, 1, 1]) :
          (width <= 600 ? [1, 1, 1, 1] : [2, 1, 1]), context)
      }
    }
  }
  // Exercise the same global setting on the seven-segment clock and its text equivalent.
  await practice.reload()
  await practice.setViewportSize({ width: 1320, height: 800 })
  await practice.clock.setFixedTime(new Date(tenMinutesLeft))
  await practice.evaluate(() => {
    window.cards = [{ id: 'answered', type: 'single', stem: '题目', answerState: 'revealed', answer: 'A', explanation: '解析' }]
  })
  await practice.addScriptTag({ content: outputFiles[0].text })
  const digitFace = practice.locator('.kd-clock-face')
  await digitFace.waitFor()
  const settingsButton = practice.locator('.kd-nav').getByRole('button', { name: '设置' })
  const rollingSwitch = practice.getByRole('switch', { name: '数字滚动' })
  const rate = practice.getByRole('slider', { name: '动效速度' })
  await settingsButton.click()
  await settled(practice.locator('.kd-fullscreen'))
  await practice.locator('[data-section=exam-date]').click()
  await absent(practice.locator('.kd-panel-layer'))
  await practice.getByRole('button', { name: '七段数显' }).click()
  assert.equal(await digitFace.locator('svg').count(), 4)
  await practice.locator('[data-section=motion]').click()
  await absent(practice.locator('.kd-panel-layer'))
  await rate.press('End')
  const advance = async seconds => {
    await practice.clock.setFixedTime(new Date(tenMinutesLeft + seconds * 1000))
    await practice.evaluate(() => window.dispatchEvent(new Event('focus')))
    await practice.waitForFunction(seconds => document.querySelector('.kd-clock-face').ariaLabel.endsWith((60 - seconds) + '秒'), seconds)
    return digitFace.evaluate(el => el.getAnimations({ subtree: true }).map(a => a.effect.getTiming().duration))
  }
  assert.deepEqual(await advance(1), Array(8).fill(300))
  assert.equal(await digitFace.locator('.kd-clock-old svg').count(), 4)
  await rollingSwitch.click()
  assert.deepEqual(await advance(2), [])
  await rollingSwitch.click()
  await rate.press('Home')
  assert.deepEqual(await advance(3), [1200, 1200])
  await practice.locator('[data-section=exam-date]').click()
  await absent(practice.locator('.kd-panel-layer'))
  await practice.getByRole('button', { name: '普通数显' }).click()
  assert.deepEqual(await advance(4), [1200, 1200])
  await practice.locator('[data-section=motion]').click()
  await absent(practice.locator('.kd-panel-layer'))
  await rollingSwitch.click()
  assert.deepEqual(await advance(5), [])
  await practice.getByRole('button', { name: '恢复默认' }).click()
  await practice.keyboard.press('Escape')
  await absent(practice.locator('.kd-fullscreen'))
  const follow = practice.getByRole('button', { name: '本题追问', exact: true })
  const thread = practice.locator('.kd-thread')
  const paneFrames = node => node.evaluate(el => {
    const animation = el.getAnimations()[0]
    if (!animation) throw Error('missing thread slide')
    animation.pause()
    const duration = animation.effect.getTiming().duration
    const frames = [0, .35, 1].map(fraction => {
      animation.currentTime = duration * fraction
      const { x, y, width, height } = el.getBoundingClientRect()
      if (document.documentElement.scrollWidth > innerWidth) throw new Error('Thread overflows the viewport')
      return { x, y, width, height, transform: getComputedStyle(el).transform }
    })
    animation.finish()
    return frames
  })
  for (const width of [1320, 390]) {
    await practice.setViewportSize({ width, height: 800 })
    await follow.click()
    const frames = await paneFrames(thread)
    assert(frames.every(f => f.transform === 'none' && f.y === frames[0].y && f.height === frames[0].height && f.width === frames[0].width))
    assert(Math.abs(frames[0].x - width) < 1 && frames[1].x < frames[0].x && Math.abs(frames[2].x + frames[2].width - width) < 1)
    assert.equal(await practice.locator('.kd-origin-frame').count(), 0)
    const closeThread = thread.locator('.kd-thread-head .kd-iconbtn')
    await closeThread.press('Escape')
    const closing = await paneFrames(thread)
    assert(Math.abs(closing[2].x - width) < 1 && closing[1].x > closing[0].x)
    await absent(thread)
    assert(await focused(follow))
  }
  await practice.emulateMedia({reducedMotion:'reduce'})
  await follow.click()
  assert.equal(await thread.evaluate(el => el.getAnimations().length), 0)
  await thread.locator('.kd-thread-head .kd-iconbtn').click()
  await absent(thread)
  await practice.close()
  assert.deepEqual(errors, [])
  console.log('Anchorback Motion browser checks passed')
} finally {
  await browser.close()
}
