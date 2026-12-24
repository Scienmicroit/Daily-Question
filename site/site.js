const $ = selector => document.querySelector(selector)
const all = selector => [...document.querySelectorAll(selector)]
const samples = [
  {
    subject: '数学一', choices: ['1/2', '1/3', '1/6', '1/4'], correct: 2,
    why: '两条曲线在 x = 0 和 x = 1 处相交。在这个区间，直线下方的三角形面积是 1/2，抛物线下方的面积是 1/3。两者相减，得到 1/6。',
    ask: '抛物线下方的面积为什么是 1/3？',
    reply: '把 x² 从 0 积分到 1。原函数是 x³/3，代入上、下限后相减，就得到 1/3。'
  },
  {
    subject: '计算机 408', choices: ['B', 'A', 'C', 'E'], correct: 1,
    why: '中序遍历先访问左子树，再访问根节点，最后访问右子树。左子树依次是 D、B、E，接下来就轮到根节点 A。',
    ask: '换成前序遍历呢？',
    reply: '前序遍历先访问根节点，顺序是 A、B、D、E、C、F，所以第 4 个访问的是 E。'
  },
  {
    subject: '数学一', choices: ['1/5', '1/2', '3/5', '2/5'], correct: 3,
    why: '从 5 个球里任选两个，共有 10 种等可能的组合。两个蓝球有 3 种取法，两个黄球有 1 种，所以同色概率为 4/10，即 2/5。',
    ask: '如果每次取完都放回呢？',
    reply: '两次抽取相互独立。两次都是蓝球或都是黄球的概率相加，得到 (3/5)² + (2/5)² = 13/25。'
  }
]
const letters = 'ABCD'
const deck = $('.deck')
const answer = $('#answer')
const submit = $('#submit')
const cards = all('.card')
let chosen = -1

reduce.addEventListener('change', () => {
  if (reduce.matches) for (const effect of deck.getAnimations({subtree:true})) effect.finish()
})

cards.forEach((card, index) => {
  const choices = card.querySelector('.choices')
  samples[index].choices.forEach((value, i) => {
    const option = document.createElement('button')
    const label = document.createElement('span')
    label.textContent = letters[i]
    option.append(label, ' ', value)
    option.setAttribute('aria-pressed', 'false')
    option.onclick = () => {
      chosen = i
      for (const button of choices.children) button.setAttribute('aria-pressed', button === option)
      submit.disabled = false
    }
    choices.append(option)
  })
})

function resetQuestion(card) {
  chosen = -1
  submit.disabled = true
  submit.textContent = '提交答案'
  if (card.contains(answer)) answer.hidden = true
  card.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false')
  card.querySelector('h2').focus({ preventScroll: true })
}

$('#next').onclick = () => {
  const outgoing = deck.firstElementChild
  outgoing.inert = true
  sendToBack(deck, outgoing)
  const card = deck.firstElementChild
  card.inert = false
  const index = cards.indexOf(card)
  $('#subject').textContent = samples[index].subject + ' · 单选题'
  pageNumber(index + 1)
  resetQuestion(card)
}
submit.onclick = () => {
  const card = deck.firstElementChild
  const quiz = card.querySelector('.quiz')
  if (card.contains(answer) && !answer.hidden) {
    resetQuestion(card)
    return revealInline(quiz)
  }
  const { correct, why, ask, reply, choices } = samples[cards.indexOf(card)]
  card.append(answer)
  answer.hidden = false
  $('#verdict').textContent = (chosen === correct ? '答对了！' : '你选了 ' + letters[chosen] + '，') + '答案是 ' + letters[correct] + '（' + choices[correct] + '）'
  $('#why').textContent = why
  $('#ask').textContent = '模拟追问 · ' + ask
  $('#ask').setAttribute('aria-expanded', 'false')
  $('#reply').effect?.cancel()
  $('#reply').effect = null
  $('#reply').hidden = true
  $('#reply').textContent = reply
  submit.textContent = '重新作答'
  revealInline(answer)
  $('#verdict').focus({ preventScroll: true })
}
$('#ask').onclick = () => {
  disclose($('#ask'), $('#reply'), $('#ask').getAttribute('aria-expanded') !== 'true')
}

for (const summary of all('summary')) {
  const details = summary.parentElement
  summary.onclick = event => {
    event.preventDefault()
    const open = summary.getAttribute('aria-expanded') !== 'true'
    disclose(summary, details.querySelector('p'), open, details)
  }
}

function revealInline(node) {
  if (!reduce.matches) node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease' })
}

const viewer = $('dialog')
const video = $('video')
const screenImage = $('#screen')
const show = viewerMotion(viewer, $('#enlarge'), $('#watch'))
function openViewer(movie) {
  viewer.classList.toggle('movie', movie)
  video.hidden = !movie
  $('dialog img').hidden = movie
  $('#viewer-title').textContent = movie ? '插件演示 · 示例数据'
    : innerWidth < 931 ? $('.tour [aria-pressed="true"] strong').textContent + ' · 滑动查看全图' : screenImage.alt
  if (!movie) {
    $('dialog img').src = screenImage.src
    $('dialog img').alt = screenImage.alt
  }
  show(movie)
  $('.zoom').scrollTo(0, 0)
  if (movie) video.play().catch(() => { /* 保留原生播放控件供手动播放。 */ })
}
$('#watch').onclick = () => openViewer(true)
$('#enlarge').onclick = () => openViewer(false)
viewer.onclose = () => {
  if (viewer.open) return
  if (!video.paused) video.pause()
  if (video.currentTime) video.currentTime = 0
}

function switcher(selector, select) {
  const buttons = all(selector + ' button')
  buttons.forEach((button, index) => {
    button.onclick = () => {
      buttons.forEach(item => item.setAttribute('aria-pressed', item === button))
      select(button, index)
    }
  })
}
switcher('.tour', button => {
  screenImage.onload = () => revealInline(screenImage)
  screenImage.src = 'assets/' + button.dataset.img + '.png'
  screenImage.alt = button.querySelector('strong').textContent + ' · ' + button.querySelector('span').textContent
})
const desktop = $('#how').textContent
let timeout
switcher('.hosts', (_, web) => {
  $('#how').textContent = web ? '确保已启用 pnpm，在运行 Web 宿主的环境执行以下命令。其他配置请替换 web 为对应的 profile。' : desktop
  $('.command code').textContent = web ? 'dsh plugin --profile web add daily-question' : 'daily-question'
  $('#copy span').textContent = '复制'
})
$('#copy').onclick = async () => {
  const code = $('.command code')
  try {
    await navigator.clipboard.writeText(code.textContent)
    $('#copy span').textContent = '已复制'
  } catch {
    const range = document.createRange()
    range.selectNodeContents(code)
    const selection = window.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    $('#copy span').textContent = '请手动复制'
  }
  clearTimeout(timeout)
  timeout = setTimeout(() => { $('#copy span').textContent = '复制' }, 2400)
}
