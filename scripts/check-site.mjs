// Start the static server as described in docs/guide.md or pass a deployed URL.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const browser = await chromium.launch()
const base = process.argv[2] || 'http://127.0.0.1:8080/'
try {
  for (const width of [1360, 390]) {
    const page = await browser.newPage({viewport:{width, height:850}, permissions:['clipboard-write','clipboard-read']})
    const failures = []
    page.on('pageerror', e => failures.push(e.message))
    page.on('response', r => { if (r.status() >= 400) failures.push(r.url()) })
    page.setDefaultTimeout(8000)
    await page.emulateMedia({reducedMotion:'no-preference'})
    await page.goto(base)
    await page.evaluate(() => document.fonts.ready)
    const fonts = await page.evaluate(() => ({
      loaded: [...document.fonts].filter(face => face.status === 'loaded').map(face => face.family),
      question: getComputedStyle(document.querySelector('#question')).fontFamily,
      exceptions: [...document.querySelectorAll('body :not(.quiz, .quiz *, #verdict, #why, code, svg, svg *)')]
        .filter(el => !getComputedStyle(el).fontFamily.startsWith('WenKai')).map(el => el.id || el.tagName)
    }))
    assert(fonts.loaded.includes('WenKai') && fonts.loaded.includes('StudySerif'))
    assert.match(fonts.question, /^StudySerif/)
    assert.deepEqual(fonts.exceptions, [])
    const fontOf = selector => page.locator(selector).evaluate(el => getComputedStyle(el).fontFamily)
    assert.match(await fontOf('code'), /monospace/)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const dialog = page.locator('dialog')
    const settled = () => page.waitForSelector('.shell.moving', {state:'detached'})
    const closed = async id => {
      await dialog.waitFor({state:'hidden'})
      assert.equal(await page.evaluate(() => document.activeElement.id), id)
      assert.equal(await page.locator('.origin-away').count(), 0)
    }
    // Inspect the handoff before the first frame, including the early end of dimming.
    const handoff = await page.evaluate(() => {
      const entry = document.querySelector('#watch')
      const box = el => {
        const r = el.getBoundingClientRect()
        return [r.x,r.y,r.width,r.height].map(Math.round)
      }
      const before = box(entry)
      entry.click()
      const shell = document.querySelector('.shell')
      const first = box(shell)
      const duration = shell.getAnimations()[0].effect.getTiming().duration
      const shade = document.querySelector('.shade').getAnimations()[0].effect.getTiming().duration
      return { before, first, duration, shade }
    })
    assert.deepEqual(handoff.first, handoff.before)
    assert.equal(handoff.duration, 400)
    assert.equal(handoff.shade, 200)
    await settled()
    await page.waitForFunction(() => document.querySelector('video').currentTime > 0)
    await page.mouse.click(3,3)
    assert(await dialog.isVisible())
    await page.keyboard.press('Escape')
    await closed('watch')
    const front = page.locator('.sheet:not([inert])')
    const settledPages = () => page.waitForFunction(() => !document.querySelector('.flipping'))
    const expected = ['question-2','question-3','question']
    for (const [index, answer] of [2,1,3].entries()) {
      assert.equal(await front.locator('.art svg:visible').count(), 1)
      await front.locator('.choices button').nth(answer).click()
      await page.click('#submit')
      assert.match(await page.textContent('#verdict'), /答对了/)
      assert.equal(await fontOf('#verdict'), fonts.question)
      assert.match(await fontOf('#why'), /^-apple-system,.*sans-serif$/)
      await page.click('#ask')
      assert(await page.isVisible('#reply'))
      await page.click('#submit')
      assert(await page.isDisabled('#submit'))
      const turns = await page.evaluate(() => {
        document.querySelector('#next').click()
        return [...document.querySelectorAll('.sheet')].flatMap((sheet,i) =>
          sheet.getAnimations().map(animation => {
            const {direction,delay} = animation.effect.getTiming()
            return [i,direction,delay]
          }))
      })
      assert.deepEqual(turns, index < 2 ? [[index,'normal',0]] : [[0,'reverse',385],[1,'reverse',0]])
      await settledPages()
      assert.equal(await front.locator('.quiz h2').getAttribute('id'), expected[index])
      assert.equal(await page.evaluate(() => document.activeElement.id), expected[index])
      assert.equal(await page.locator('.turned').count(), (index+1)%3)
    }
    await page.waitForFunction(() => document.querySelector('#number .digit').textContent === '1')
    await front.locator('.choices button').first().click()
    await page.click('#submit')
    assert.match(await page.textContent('#verdict'), /答案是 C/)
    // The page lifts from the top binding, with the rings fixed to the notebook.
    assert(await page.evaluate(() => {
      const sheet = document.querySelector('.sheet')
      const rings = document.querySelector('.rings')
      const top = rings.getBoundingClientRect().top
      const flat = sheet.getBoundingClientRect()
      document.querySelector('#next').click()
      const [turn] = sheet.getAnimations()
      turn.pause()
      turn.currentTime = 240
      const lifted = sheet.getBoundingClientRect()
      return Math.abs(top-rings.getBoundingClientRect().top)<1 &&
        Math.abs(flat.top-lifted.top)<16 && lifted.height<flat.height*.65
    }))
    await page.emulateMedia({reducedMotion:'reduce'})
    await settledPages()
    await page.click('#next')
    await page.click('#next')
    assert.equal(await front.locator('.quiz h2').getAttribute('id'), 'question')
    assert.equal(await page.locator('.pages').evaluate(el=>el.getAnimations({subtree:true}).length), 0)
    assert(await page.isDisabled('#submit'))
    await page.emulateMedia({reducedMotion:'no-preference'})
    await page.evaluate(() => {
      for (let i = 0; i < 3; i++) document.querySelector('#next').click()
    })
    await settledPages()
    assert.equal(await page.evaluate(() => document.activeElement.id), 'question')
    assert(await page.evaluate(() => {
      const ids = [...document.querySelectorAll('[id]')].map(el => el.id)
      return ids.length === new Set(ids).size && document.querySelectorAll('.page-top').length === 3
    }))
    for (const tab of await page.locator('.tour button').all()) {
      await tab.click()
      await page.locator('#screen').evaluate(img => img.decode())
      assert((await page.getAttribute('#screen','src')).endsWith((await tab.getAttribute('data-img'))+'.png'))
    }
    await page.click('#enlarge')
    await settled()
    assert(await page.isVisible('dialog img'))
    const duration = await page.evaluate(() => {
      document.querySelector('dialog button').click()
      return document.querySelector('.shell').getAnimations()[0].effect.getTiming().duration
    })
    assert.equal(duration, 300)
    await closed('enlarge')
    await page.emulateMedia({reducedMotion:'reduce'})
    assert(await page.evaluate(() => {
      document.querySelector('#enlarge').click()
      const open = document.querySelector('dialog').open && !document.querySelector('.moving')
      document.querySelector('dialog button').click()
      return open && !document.querySelector('dialog').open
    }))
    await closed('enlarge')
    await page.locator('.hosts button').last().click()
    await page.click('#copy')
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()),'dsh plugin --profile web add daily-question')
    await page.locator('.hosts button').first().click()
    assert.equal(await page.textContent('code'),'daily-question')
    for (const summary of await page.locator('summary').all()) {
      await summary.click()
      assert(await summary.evaluate(el=>el.parentElement.open))
      await summary.click()
      assert(!await summary.evaluate(el=>el.parentElement.open))
    }
    assert.deepEqual(failures,[])
    await page.close()
    console.log(width, 'OK')
  }
} finally {
  await browser.close()
}
