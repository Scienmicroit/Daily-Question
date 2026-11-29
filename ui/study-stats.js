import { formatDate } from './common.js'
import { fullscreen } from './fullscreen.js'

const PERIODS = { week: '近七天', month: '近一个月', halfYear: '近半年', year: '近一年' }

function accuracy({ correct, wrong }) {
  const graded = correct + wrong
  return graded ? `${Math.round(correct / graded * 100)}%` : '—'
}

export function createStudyStatsPage(React, { window, rpc, Btn, Icon }) {
  const { createElement: h, useState, useEffect } = React

  function PracticeChart({ data }) {
    const [period, setPeriod] = useState('week')
    const days = period === 'week' ? data.days : data.ranges[period]
    const max = Math.max(0, ...days.map((day) => day.attempts))
    const monthly = period === 'halfYear' || period === 'year'
    const title = PERIODS[period] + '作答'
    return h('section', { className: 'kd-stats-card', 'aria-label': title },
      h('div', { className: 'kd-stats-section-head' },
        h('h2', null, title),
        h('div', { className: 'kd-stats-periods', role: 'group', 'aria-label': '作答统计时间范围' },
          Object.entries(PERIODS).map(([id, label]) => h('button', {
            key: id, type: 'button', className: 'kd-tab' + (id === period ? ' is-active' : ''),
            'aria-pressed': id === period, onClick: () => setPeriod(id),
          }, label)))),
      h('div', { className: 'kd-stats-chart-body' },
        h('div', { className: 'kd-stats-legend' },
          h('span', { className: 'is-correct' }, '正确'),
          h('span', { className: 'is-wrong' }, '错误'),
          h('span', { className: 'is-pending' }, '待判定')),
        max === 0 ? h('p', { className: 'kd-meta kd-stats-chart-empty' }, '所选范围内暂无作答。') : null,
        h('ol', { className: 'kd-stats-chart', tabIndex: 0,
          style: { '--kd-stats-columns': days.length, '--kd-stats-column-min': monthly ? '49px' : '32px' } },
        days.map((day) => {
          const periodLabel = monthly && day.endDate !== day.date ? `${formatDate(day.date)}至${formatDate(day.endDate)}` : formatDate(day.date)
          const label = `${periodLabel}，作答 ${day.attempts} 次，正确 ${day.correct} 次，错误 ${day.wrong} 次，待判定 ${day.pending} 次`
          return h('li', { key: day.date, 'aria-label': label, title: label },
            h('div', { className: 'kd-stats-bar-area', 'aria-hidden': true },
              h('span', { className: 'kd-stats-bar-value' }, day.attempts),
              h('div', { className: 'kd-stats-bar', style: { '--kd-bar-share': day.attempts / (max || 1) } },
                ...['correct', 'wrong', 'pending'].filter((status) => day[status]).map((status) =>
                  h('span', { key: status, className: `is-${status}`, style: { flex: day[status] } })))),
            h('span', { className: 'kd-stats-day', 'aria-hidden': true },
              (monthly ? day.date.slice(0, 7) : day.date.slice(5)).replace('-', '/')))
        }))))
  }

  function SubjectTable({ subjects }) {
    const columns = ['科目', '已练习', '作答次数', '正确率', '收藏', '错题', '待复习']
    return h('section', { className: 'kd-stats-card', 'aria-label': '分科统计' },
      h('h2', null, '分科统计'),
      subjects.length ? h('div', { className: 'kd-stats-table-wrap', tabIndex: 0, 'aria-label': '分科统计表格' },
        h('table', { className: 'kd-stats-table' },
          h('thead', null, h('tr', null, columns.map((label) => h('th', { key: label, scope: 'col' }, label)))),
          h('tbody', null, subjects.map((subject) =>
            h('tr', { key: subject.id },
              h('th', { scope: 'row' }, subject.name, subject.enabled ? null : h('small', null, '已停用')),
              h('td', null, subject.attempted, ' / ', subject.all),
              h('td', null, subject.attempts),
              h('td', null, accuracy(subject)),
              h('td', null, subject.favorite),
              h('td', null, subject.wrongBook),
              h('td', null, subject.review))))))
        : h('p', { className: 'kd-meta' }, '启用科目后，这里会显示各科的学习记录。'))
  }

  return function StudyStatsPage({ today, onClose }) {
    const [data, setData] = useState(null)
    const [error, setError] = useState('')
    const [retry, setRetry] = useState(0)
    useEffect(() => {
      let active = true
      setError('')
      rpc('studyStats').then((result) => { if (active) setData(result) })
        .catch((issue) => { if (active) setError(issue.message) })
      return () => { active = false }
    }, [today, retry])
    useEffect(() => {
      const keydown = (event) => { if (event.key === 'Escape') onClose() }
      window.addEventListener('keydown', keydown)
      return () => window.removeEventListener('keydown', keydown)
    }, [onClose])

    const totals = data?.totals
    const metrics = totals ? [
      ['累计作答次数', totals.attempts, `共练习 ${totals.attempted} 道不同题目`],
      ['答题总正确率', accuracy(totals), `正确 ${totals.correct} 次 · 已判定 ${totals.correct + totals.wrong} 次`],
      ['当前连续练习天数', data.streak, '每天至少作答一次'],
      ['历史最高连续练习天数', data.longestStreak, '按全部历史作答计算'],
      ['待复习题数', totals.review, `错题本 ${totals.wrongBook} 道 · 收藏 ${totals.favorite} 道`],
    ] : []
    return fullscreen(h, Icon, { title: '学习统计', onClose,
      detail: (data?.today || today) ? h('span', { className: 'kd-meta' }, formatDate(data?.today || today)) : null },
      h('div', { className: 'kd-stats-scroll' },
        h('div', { className: 'kd-stats-content' },
          error ? h('div', { className: 'kd-stats-card', role: 'alert' },
            h('p', null, `无法读取学习统计：${error}`), h(Btn, { onClick: () => setRetry((value) => value + 1) }, '重试'))
            : !data ? h('div', { className: 'kd-loading', role: 'status' },
              h('span', { className: 'kd-spinner' }), '正在读取学习统计…')
              : [
                h('section', { key: 'overview', className: 'kd-stats-metrics', 'aria-label': '学习概览' },
                  metrics.map(([label, value, hint]) => h('div', { key: label, className: 'kd-stats-card kd-stats-metric' },
                    h('h2', null, label), h('strong', null, value), h('p', { className: 'kd-meta' }, hint)))),
                h(PracticeChart, { key: 'chart', data }),
                h(SubjectTable, { key: 'subjects', subjects: data.subjects }),
              ])))
  }
}
