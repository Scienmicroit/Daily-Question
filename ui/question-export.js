import { numeric } from './numeric.js'
import { createDropdown } from './dropdown.js'
import { exportConfig, EXPORT_LIMITS } from '../lib/question-export-config.js'
import { formatDate } from './common.js'

const STORAGE = 'daily-question.export.v1'
const DIRECTORY_STORAGE = 'daily-question.export-directory.v1'
const GROUPING = [['merged', '合并导出'], ['subject', '按科目分别导出']]
const SCOPE = [['all', '全部'], ['favorite', '仅收藏'], ['wrong', '仅错题本'], ['custom', '自定义勾选']]
const SORT = [['wrong-count', '出错次数降序'], ['wrong-rate', '出错率降序'], ['date-asc', '首次出题日期升序'],
  ['date-desc', '首次出题日期降序'], ['random', '随机']]
const CONTENT = [['questions', '只导出题目'], ['answers', '只导出答案（不包含解析）'], ['analysis', '只导出答案和解析'],
  ['full', '导出题目、答案和解析']]
const FORMATS = [['pdf', 'PDF'], ['md', 'Markdown']]
const META = [['date', '首次出题日期'], ['wrongCount', '出错次数'], ['wrongRate', '出错率']]
const LAYOUT = [
  ['continuous', '连续模式', '每道题后紧跟该题的答案。启用解析时，解析紧接答案。'],
  ['separate', '分离模式', '每份文件先列出所有题目，再按相同题序集中列出答案。启用解析时，解析与对应答案放在一起。'],
]
const MARGINS = ['上', '右', '下', '左']
const TABS = [['questions', '选择题目'], ['content', '内容与排序'], ['files', '文件与排版']]
const REMOVE_FROM_PLAN = ['subjects', 'types', 'scope', 'selected', 'sort']

const labelOf = (pairs, value) => pairs.find(([id]) => id === value)?.[1]
const toggle = (array, value) => array.includes(value) ? array.filter((entry) => entry !== value) : [...array, value]

export function createQuestionExportPanel(React, { window, rpc, Btn, Modal, QuestionPreview }) {
  const Dropdown = createDropdown(React, window)
  const { createElement: h, useEffect, useId, useRef, useState } = React
  const useLayoutEffect = React.useLayoutEffect ?? useEffect

  return function QuestionExportPanel({ embedded, onClose, onBusyChange }) {
    const id = useId()
    const [catalog, setCatalog] = useState(null)
    const [config, setConfig] = useState(null)
    const [customDirectory, setCustomDirectory] = useState(() => {
      try { return window.localStorage?.getItem(DIRECTORY_STORAGE) || null }
      catch { return null }
    })
    const [directoryError, setDirectoryError] = useState('')
    const directoryPicker = window.__DSH_DIRECTORY_PICKER__
    const [filter, setFilter] = useState({ subject: '', type: '', query: '', page: 1 })
    const [loadAttempt, setLoadAttempt] = useState(0)
    const [preview, setPreview] = useState(null)
    const [previewAttempt, setPreviewAttempt] = useState(0)
    const [removed, setRemoved] = useState(0)
    const [loadError, setLoadError] = useState('')
    const [previewError, setPreviewError] = useState('')
    const [error, setError] = useState('')
    const [confirm, setConfirm] = useState(false)
    const [busy, setBusy] = useState(false)
    const [jobId, setJobId] = useState(null)
    const [job, setJob] = useState(null)
    const [planId, setPlanId] = useState(null)
    const [tab, setTab] = useState('questions')
    const [focusedTab, setFocusedTab] = useState(null)
    const [typesOpen, setTypesOpen] = useState(false)
    const [showResults, setShowResults] = useState(false)
    const panelRef = useRef(null)
    const progressRef = useRef(null)

    useLayoutEffect(() => {
      const scroll = panelRef.current?.closest('.kd-modal-body')
      if (scroll) scroll.scrollTop = 0
    }, [tab])

    useLayoutEffect(() => {
      if (busy) progressRef.current?.focus({ preventScroll: true })
    }, [busy])

    useEffect(() => {
      let cancelled = false
      setLoadError('')
      rpc('questionExportOptions').then((value) => {
        if (cancelled) return
        let saved
        try { saved = JSON.parse(window.localStorage?.getItem(STORAGE) || 'null') }
        catch { /* Ignore preferences unavailable in private or restricted contexts. */ }
        const initial = exportConfig(saved, value.subjects.filter(({ enabled }) => enabled).map(({ id }) => id))
        const valid = new Set(value.subjects.map(({ id }) => id))
        initial.subjects = initial.subjects.filter((subject) => valid.has(subject))
        setConfig(initial)
        setCatalog(value)
      }).catch((issue) => { if (!cancelled) setLoadError(issue.message) })
      return () => { cancelled = true }
    }, [loadAttempt])

    const selection = config && { subjects: config.subjects, types: config.types, scope: config.scope, selected: config.selected }
    const listKey = selection ? JSON.stringify([selection.subjects, selection.types, selection.scope, filter]) : ''
    const requestKey = selection ? JSON.stringify([listKey, selection.selected, previewAttempt]) : ''
    const shown = preview?.key === requestKey ? preview.data : null
    // Checkbox changes refresh the export summary, without unmounting the displayed page.
    const listed = preview?.listKey === listKey ? preview.data : null
    useEffect(() => {
      if (!selection) return
      let cancelled = false
      setPreviewError('')
      const timer = window.setTimeout(() => {
        rpc('previewQuestionExport', { config: selection, filter }).then((data) => {
          if (cancelled) return
          if (data.validSelected && data.validSelected.length < selection.selected.length) {
            setRemoved(selection.selected.length - data.validSelected.length)
            setConfig((current) => ({ ...current, selected: data.validSelected }))
            setPlanId(null)
            return
          }
          setPreview({ key: requestKey, listKey, data })
        }).catch((issue) => { if (!cancelled) setPreviewError(issue.message) })
      }, 120)
      return () => { cancelled = true; window.clearTimeout(timer) }
    }, [requestKey])

    useEffect(() => {
      onBusyChange?.(busy || confirm || showResults)
      return () => onBusyChange?.(false)
    }, [busy, confirm, showResults, onBusyChange])

    useEffect(() => {
      if (!jobId || !busy) return
      let cancelled = false
      let timer
      let failures = 0
      const poll = async () => {
        try {
          const status = await rpc('questionExportStatus', { jobId })
          if (cancelled) return
          failures = 0
          setError('')
          setJob(status)
          if (!status.running) {
            setBusy(false)
            if (!status.errors.length) {
              try { window.localStorage?.setItem(STORAGE, JSON.stringify(config)) }
              catch { /* Export is complete even when preference storage is unavailable. */ }
            }
            return
          }
        } catch (issue) {
          if (cancelled) return
          if (++failures >= 3) {
            setError(`无法读取导出进度。请重新检查。 ${issue.message}`)
            setBusy(false)
            return
          }
          setError(`暂时无法读取进度，正在重试。 ${issue.message}`)
        }
        timer = window.setTimeout(poll, 700)
      }
      poll()
      return () => { cancelled = true; window.clearTimeout(timer) }
    }, [jobId, busy])

    const update = (patch) => {
      setConfig((previous) => ({ ...previous, ...patch }))
      if (REMOVE_FROM_PLAN.some((key) => Object.hasOwn(patch, key))) setPlanId(null)
      if (['subjects', 'types'].some((key) => Object.hasOwn(patch, key))) setRemoved(0)
      if (['subjects', 'types', 'scope'].some((key) => Object.hasOwn(patch, key))) {
        setFilter((previous) => ({ ...previous, page: 1 }))
      }
    }
    const selectSubjects = (subjects) => {
      update({ subjects })
      if (filter.subject && !subjects.includes(filter.subject)) setFilter({ ...filter, subject: '', type: '', page: 1 })
    }
    const selectTypes = (types) => {
      update({ types })
      if (filter.type) setFilter({ ...filter, type: '', page: 1 })
    }
    const setSearch = (patch) => setFilter((previous) => ({ ...previous, page: 1, ...patch }))
    const selectDirectory = (directory) => {
      setCustomDirectory(directory)
      setDirectoryError('')
      try {
        if (directory) window.localStorage?.setItem(DIRECTORY_STORAGE, directory)
        else window.localStorage?.removeItem(DIRECTORY_STORAGE)
      } catch { /* The selected directory still applies to this session. */ }
    }
    const pickDirectory = async () => {
      setDirectoryError('')
      try {
        const directory = await directoryPicker.pick()
        if (typeof directory === 'string' && directory) selectDirectory(directory)
      } catch {
        setDirectoryError('无法打开目录选择窗口，请重试。')
      }
    }
    const start = async (retry = false) => {
      setConfirm(false)
      setShowResults(false)
      setBusy(true)
      setError('')
      setJobId(null)
      try {
        const request = retry ? { retryJobId: jobId }
          : { config, planId, customDirectory, expectedCount: shown.count, expectedSubjects: shown.subjectCount,
            expectedSelection: shown.selectionId }
        const result = await rpc('startQuestionExport', request)
        setJob({ completed: 0, total: 0, message: '准备导出', running: true, outputs: [], errors: [] })
        setJobId(result.jobId)
        setPlanId(result.planId)
      } catch (issue) {
        setError(issue.message)
        setBusy(false)
        setJobId(jobId)
        if (!retry) setPreviewAttempt((previous) => previous + 1)
      }
    }

    const section = (title, ...children) => h('fieldset', { className: 'kd-export-section' }, h('legend', null, title), ...children)
    const check = (label, checked, onChange, key, disabled) => h('label', { className: 'kd-checkline', key },
      h('input', { type: 'checkbox', checked, onChange, disabled }), h('span', null, label))
    const radios = (title, key, entries, { cards = false, disabled = false } = {}) => h('fieldset', { className: 'kd-export-options', disabled },
      h('legend', null, title),
      h('div', { className: cards ? 'kd-export-grid' : 'kd-row' }, entries.map(([value, label, description]) => {
        const descriptionId = description ? `${id}-${key}-${value}-description` : undefined
        return h('label', {
          key: value, className: 'kd-checkline' + (cards ? ' kd-export-choice' : '') +
            (cards && config[key] === value ? ' is-selected' : '') + (description ? ' has-description' : ''),
        }, h('input', { type: 'radio', name: `${id}-${key}`, value, checked: config[key] === value,
          'aria-label': description ? label : undefined, 'aria-describedby': descriptionId,
          onChange: () => update({ [key]: value }) }),
        description ? h('span', null, label, h('span', { id: descriptionId, className: 'kd-meta kd-export-mode-info' }, description)) : label)
      })))
    const select = (title, value, options, onChange) => h('label', { className: 'kd-field' },
      h('span', { className: 'kd-field-label' }, title),
      h(Dropdown, { className: 'kd-select', 'aria-label': title, value, onChange: (event) => onChange(event.target.value) },
        options.map(([key, label]) => h('option', { key, value: key }, label))))
    const number = (title, value, min, max, onChange) => h('label', { className: 'kd-field', key: title },
      h('span', { className: 'kd-field-label' }, title),
      h(Dropdown, { className: 'kd-select', 'aria-label': title, value, onChange: (event) => onChange(Number(event.target.value)) },
        Array.from({ length: max - min + 1 }, (_, index) => h('option', { key: index + min }, index + min))))

    if (!catalog || !config) return h(Modal, { embedded, title: '题目导出', onClose },
      loadError ? h('div', { role: 'alert' }, loadError, h(Btn, { onClick: () => setLoadAttempt((value) => value + 1) }, '重试'))
        : h('p', { role: 'status' }, '正在读取科目和题型…'))

    const subjects = catalog.subjects.filter((subject) => config.subjects.includes(subject.id))
    const allowedTypes = (subject) => {
      const chosen = Object.hasOwn(config.types, subject.id) ? config.types[subject.id] : []
      return chosen.length ? subject.types.filter(({ id }) => chosen.includes(id)) : subject.types
    }
    const filterSubjects = filter.subject ? subjects.filter(({ id }) => id === filter.subject) : subjects
    const filterTypes = new Map(filterSubjects.flatMap((subject) => allowedTypes(subject).map(({ id, label }) => [id, label])))
    const blankTypes = new Map(subjects.flatMap((subject) => allowedTypes(subject).map(({ id, label }) => [id, label])))
    const allTypes = Object.fromEntries(subjects.map(({ id, types }) => [id, types.map((type) => type.id)]))
    const empty = !subjects.length ? '请至少选择一门科目。'
      : config.scope === 'custom' && config.selected.length === 0 ? '请至少勾选一道题。'
        : previewError ? '无法确认导出范围，请重试。'
          : !shown ? '正在核对导出范围…'
            : !shown.count ? '当前科目、题型和题目范围的交集为空。'
              : shown.count > EXPORT_LIMITS.questions ? `已选 ${shown.count} 道，单次最多 ${EXPORT_LIMITS.questions} 道。` : ''
    const contentLabel = config.content === 'full' && !config.includeExplanation ? '题目＋答案' : labelOf(CONTENT, config.content)
    const formatLabel = labelOf(FORMATS, config.format)
    // Preserve the previous digit slots during a request, without exposing
    // stale counts to readers or using them for export validation.
    const counts = preview?.data
    const files = counts?.count ? config.grouping === 'subject' ? counts.subjectCount : 1 : 0
    const fileCount = shown ? files : 0
    const summary = counts ? `${counts.subjectCount} 门科目 · ${counts.count} 道题 · ${files} 份 ${formatLabel}` : ''
    const selected = new Set(config.selected)
    const matches = listed?.matchingIds || []
    const selectMatches = (invert) => {
      const next = new Set(selected)
      for (const qid of matches) {
        if (invert && selected.has(qid)) next.delete(qid)
        else next.add(qid)
      }
      update({ selected: [...next] })
    }

    const removedMessage = removed ? `已移除 ${removed} 道超出范围的题目` : ''
    const typeSummary = subjects.filter((subject) => allowedTypes(subject).length < subject.types.length).length
    const hasQuestions = config.content === 'questions' || config.content === 'full'
    const isSeparated = config.content === 'full' && config.layout === 'separate'
    const typeOptions = h('div', { className: 'kd-export-type-panel' },
      h('button', { className: 'kd-btn kd-btn-default kd-export-disclosure', type: 'button', disabled: !subjects.length,
        'aria-expanded': typesOpen && Boolean(subjects.length), 'aria-controls': `${id}-types`,
        onClick: () => setTypesOpen((open) => !open) },
      '题型筛选', h('span', { className: 'kd-meta' }, typeSummary ? numeric(h, `已筛选 ${typeSummary} 门科目`) : '不限题型')),
      !subjects.length ? h('p', { className: 'kd-meta' }, '请先选择科目') : null,
      h('div', { id: `${id}-types`, hidden: !typesOpen || !subjects.length },
        h('div', { className: 'kd-row kd-export-toolbar' },
          h(Btn, { small: true, onClick: () => selectTypes(allTypes) }, '全选题型'),
          h(Btn, { small: true, onClick: () => selectTypes({}) }, '清空题型'),
          h('span', { className: 'kd-meta' }, '清空后按该科全部题型导出')),
        subjects.map((subject) => {
          const chosen = Object.hasOwn(config.types, subject.id) ? config.types[subject.id] : []
          return h('fieldset', { className: 'kd-export-options', key: subject.id },
            h('legend', null, subject.name),
            h('div', { className: 'kd-row' }, subject.types.map((type) => check(type.label, chosen.includes(type.id),
              () => selectTypes({ ...config.types, [subject.id]: toggle(chosen, type.id) }), type.id))))
        })))

    const picker = config.scope === 'custom' ? section('自定义题目列表',
      h('div', { className: 'kd-export-filters' },
        select('筛选科目', filter.subject, [['', '全部科目'], ...subjects.map(({ id, name }) => [id, name])],
          (subject) => setSearch({ subject, type: '' })),
        select('筛选题型', filter.type, [['', '全部题型'], ...filterTypes], (type) => setSearch({ type })),
        h('label', { className: 'kd-field' }, h('span', { className: 'kd-field-label' }, '搜索题干或知识点'),
          h('input', { className: 'kd-input', type: 'search', maxLength: 120, value: filter.query,
            onChange: (event) => setSearch({ query: event.target.value }) }))),
      h('div', { className: 'kd-row kd-export-toolbar' },
        h(Btn, { small: true, disabled: !matches.length, onClick: () => selectMatches(false) }, '全选匹配题目'),
        h(Btn, { small: true, disabled: !matches.length, onClick: () => selectMatches(true) }, '反选匹配题目'),
        h(Btn, { small: true, disabled: !selected.size, onClick: () => update({ selected: [] }) }, '清空已选'),
        h('span', { className: 'kd-meta', role: 'status' }, numeric(h, `已选 ${selected.size} 道`, String(Math.max(matches.length, selected.size)).length)),
        removedMessage ? h('span', { className: 'kd-meta', role: 'status' }, numeric(h, removedMessage)) : null),
      listed?.items?.length ? h('ul', { className: 'kd-export-items' }, listed.items.map((item) =>
        h('li', { key: item.id },
          check(h('span', { className: 'kd-export-item-copy' },
            h(QuestionPreview, { text: item.stem || item.summary, summary: item.summary, inline: true }),
            h('span', { className: 'kd-meta' }, `${item.subject} · ${item.type} · 首次出题日期 `,
              item.firstAssignedDate ? h('time', { dateTime: item.firstAssignedDate }, formatDate(item.firstAssignedDate)) : '未记录')),
          selected.has(item.id), () => update({ selected: toggle(config.selected, item.id) })))))
        : h('p', { className: 'kd-meta' }, listed ? '没有符合条件的题目。' : '正在读取题目…'),
      listed?.totalPages > 1 ? h('div', { className: 'kd-row kd-export-toolbar' },
        h(Btn, { small: true, disabled: listed.page === 1, onClick: () => setSearch({ page: listed.page - 1 }) }, '上一页'),
        h('span', { className: 'kd-meta' }, numeric(h, `${listed.page} / ${listed.totalPages}`, String(listed.totalPages).length)),
        h(Btn, { small: true, disabled: listed.page === listed.totalPages, onClick: () => setSearch({ page: listed.page + 1 }) }, '下一页')) : null
    ) : null

    const questionsPanel = () => [
      h('section', { className: 'kd-export-section', 'aria-labelledby': `${id}-subjects` },
        h('div', { className: 'kd-row-between kd-export-section-head' },
          h('h3', { id: `${id}-subjects` }, '科目'),
          h('div', { className: 'kd-row' },
            h(Btn, { small: true, ariaLabel: '全选科目', onClick: () => selectSubjects(catalog.subjects.map(({ id }) => id)) }, '全选'),
            h(Btn, { small: true, ariaLabel: '清空科目', onClick: () => selectSubjects([]) }, '清空'))),
        h('div', { className: 'kd-export-grid' }, catalog.subjects.map(({ id, name, enabled }) =>
          h('label', { className: 'kd-checkline kd-export-choice' + (config.subjects.includes(id) ? ' is-selected' : ''), key: id },
            h('input', { type: 'checkbox', checked: config.subjects.includes(id),
              onChange: () => selectSubjects(toggle(config.subjects, id)) }),
            h('span', { className: 'kd-export-subject-name' }, name),
            h('span', { className: 'kd-export-subject-status' + (enabled ? ' is-enabled' : '') }, enabled ? '已启用' : '未启用'))))),
      section('范围与题型', radios('题目范围', 'scope', SCOPE), typeOptions),
      picker,
    ]

    const contentPanel = () => [
      section('导出内容', radios('内容组合', 'content', CONTENT, { cards: true }),
        config.content === 'full' ? h('div', { className: 'kd-export-dependency' },
          radios('题答组织', 'layout', LAYOUT, { cards: true }),
          check('包含解析', config.includeExplanation, () => update({ includeExplanation: !config.includeExplanation }))) : null),
      section('每题显示',
        check('显示题号', config.numbering, () => update({ numbering: !config.numbering })),
        hasQuestions || config.format === 'md' ? [
          check('显示元信息', config.metadata, () => update({ metadata: !config.metadata }), 'metadata'),
          h('div', { className: 'kd-export-dependency', key: 'metadata-fields' },
            h('div', { className: 'kd-row' }, META.map(([value, label]) =>
              check(label, config.fields.includes(value), () => update({ fields: toggle(config.fields, value) }), value, !config.metadata))),
            config.metadata && !config.fields.length ? h('p', { className: 'kd-meta' }, '本次不输出元信息') : null),
        ] : null),
      section('组内排序',
        h('div', { className: 'kd-row kd-export-sort' },
          select('排序', config.sort, SORT, (sort) => update({ sort })),
          config.sort === 'random' && planId ? h(Btn, { small: true, onClick: () => setPlanId(null) }, '重新随机') : null),
        config.sort === 'random' ? h('p', { className: 'kd-meta' }, '同一批次切换格式或重试时沿用本批顺序。') : null),
    ]

    const blankSize = config.format === 'pdf'
      ? [[30, '30 毫米'], [60, '60 毫米'], [90, '90 毫米']]
      : [[30, '3 条分隔线'], [60, '6 条分隔线'], [90, '9 条分隔线']]
    const destination = customDirectory || catalog.directory
    const filesPanel = () => [
      section('输出文件', radios('文件格式', 'format', FORMATS),
        radios('分组方式', 'grouping', GROUPING, { disabled: subjects.length < 2 }),
        h('div', { className: 'kd-export-destination' },
          h('p', null, '预计文件数 ', h('span', { hidden: !shown }, counts && numeric(h, files)), !shown ? '核对中' : null),
          h('p', { className: 'kd-export-path' }, '保存位置 ', h('strong', null, destination)),
          typeof directoryPicker?.pick === 'function' || customDirectory ? h('div', { className: 'kd-row kd-export-toolbar' },
            typeof directoryPicker?.pick === 'function' ? h(Btn, { small: true, onClick: pickDirectory }, '选择文件夹') : null,
            customDirectory ? h(Btn, { small: true, onClick: () => selectDirectory(null) }, '恢复默认位置') : null) : null,
          directoryError ? h('p', { className: 'kd-error-text', role: 'alert' }, directoryError) : null)),
      hasQuestions ? section('书写留白',
        check('主观题留白', config.blank, () => update({ blank: !config.blank })),
        config.blank ? h('div', { className: 'kd-export-dependency' },
          select('留白大小', config.blankSize, blankSize, (value) => update({ blankSize: Number(value) })),
          h('fieldset', { className: 'kd-export-options' }, h('legend', null, '适用题型'),
            h('div', { className: 'kd-row' }, [...blankTypes].map(([value, label]) =>
              check(label, config.blankTypes.includes(value), () => update({ blankTypes: toggle(config.blankTypes, value) }), value))))) : null) : null,
      config.format === 'pdf' ? section('PDF 排版',
        h('p', { className: 'kd-meta' }, 'A4 纵向'),
        h('div', { className: 'kd-export-grid' },
          number('正文字号（pt）', config.fontSize, 10, 16, (fontSize) => update({ fontSize })),
          ...MARGINS.map((name, index) => number(`${name}页边距（mm）`, config.margins[index], 12, 30,
            (value) => update({ margins: config.margins.map((margin, i) => i === index ? value : margin) })))),
        h('fieldset', { className: 'kd-export-options' }, h('legend', null, '分页'),
          h('div', { className: 'kd-row' },
            check('科目另起一页', config.subjectPage, () => update({ subjectPage: !config.subjectPage })),
            check('题型小节另起一页', config.typePage, () => update({ typePage: !config.typePage })),
            check('题目与答案分区另起一页', config.sectionPage, () => update({ sectionPage: !config.sectionPage }), undefined, !isSeparated),
            check('右下角显示页码', config.footerPage, () => update({ footerPage: !config.footerPage }))))) : section('Markdown 排版',
        h('p', { className: 'kd-meta' }, '图片保存在 Markdown 文件旁的同名资源目录，请一起移动。')),
    ]

    const tabList = h('div', { className: 'kd-export-tabs', role: 'tablist', 'aria-label': '导出设置',
      onBlur: (event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocusedTab(null) },
      onKeyDown: (event) => {
        const tabs = [...event.currentTarget.querySelectorAll('[role="tab"]')]
        const index = tabs.indexOf(event.target)
        if (index === -1) return
        const length = tabs.length
        const next = { ArrowLeft: (index + length - 1) % length, ArrowRight: (index + 1) % length, Home: 0, End: length - 1 }[event.key]
        if (next === undefined) return
        event.preventDefault()
        tabs[next].focus()
      },
    }, TABS.map(([value, label]) => h('button', {
      key: value, className: 'kd-tab kd-export-tab' + (tab === value ? ' is-active' : ''), type: 'button', role: 'tab',
      id: `${id}-tab-${value}`, 'aria-controls': `${id}-panel-${value}`, 'aria-selected': tab === value,
      tabIndex: (focusedTab || tab) === value ? 0 : -1,
      onFocus: () => setFocusedTab(value), onClick: () => setTab(value),
    }, label)))

    const completed = job && !job.running
    const closeConfirm = () => setConfirm(false)
    const closeResults = () => setShowResults(false)
    const dialog = confirm ? h(Modal, {
      title: '确认导出题目', explicitClose: true, onClose: closeConfirm,
      footer: [
        h(Btn, { key: 'cancel', onClick: closeConfirm }, '取消'),
        h(Btn, { key: 'export', variant: 'primary', onClick: () => start(), disabled: Boolean(empty) }, '确认导出'),
      ],
    },
    h('dl', { className: 'kd-export-confirm' },
      [['科目数', `${shown?.subjectCount ?? 0} 门`], ['题目数', `${shown?.count ?? 0} 道`], ['格式', formatLabel],
        ['分组', labelOf(GROUPING, config.grouping)], ['内容组合', contentLabel], ['文件数', `${fileCount} 份`],
        ['保存位置', destination]].map(([label, value]) => h('div', { key: label }, h('dt', null, label),
        h('dd', { className: label === '保存位置' ? 'kd-export-path' : undefined }, value)))),
    removedMessage ? h('p', { className: 'kd-meta' }, numeric(h, removedMessage)) : null,
    h('p', { className: 'kd-meta' }, '含公网 HTTPS 图片的题目会在导出时读取图片。'))
      : showResults && completed ? h(Modal, {
        title: '导出结果', explicitClose: true, onClose: closeResults,
        footer: [
          h(Btn, { key: 'close', onClick: closeResults }, '关闭'),
          job.errors.length ? h(Btn, { key: 'retry', variant: 'primary', onClick: () => start(true) }, '重试失败文件') : null,
        ],
      },
      job.outputs.length ? h('section', null, h('h3', null, '已保存文件'),
        h('ul', null, job.outputs.map((file) => h('li', { key: file, className: 'kd-export-path' }, file)))) : null,
      job.errors.length ? h('section', null, h('h3', null, '失败原因'),
        h('ul', { className: 'kd-error-text' }, job.errors.map(({ file, message }, index) =>
          h('li', { key: index }, file ? `${file} · ${message}` : message)))) : null) : null

    const footerStatus = busy ? h('div', { key: 'status', className: 'kd-export-footer-summary', role: 'status',
      tabIndex: -1, ref: progressRef },
    job?.message || '准备导出',
    job?.total ? h('span', { className: 'kd-meta' }, numeric(h, ` · 已生成 ${job.completed}/${job.total} 份`, String(job.total).length)) : null)
      : h('div', { key: 'status', className: 'kd-export-footer-summary' },
        h('div', { role: 'status' }, h('span', { hidden: Boolean(empty) }, numeric(h, summary)), empty),
        !empty ? h('div', { className: 'kd-meta' }, contentLabel) : null,
        completed ? h('div', { className: 'kd-row kd-export-footer-result' },
          h('span', { className: 'kd-meta', role: 'status' }, numeric(h, `已生成 ${job.completed} 份 · 失败 ${job.errors.length ? job.total - job.completed : 0} 份`)),
          h(Btn, { small: true, onClick: () => setShowResults(true) }, '查看结果')) : null)

    return h(Modal, {
      title: '题目导出', embedded, onClose, dialog, sectionClassName: 'kd-export-panel', headerActions: tabList,
      footer: [footerStatus,
        h(Btn, { key: 'export', variant: 'primary', disabled: busy || Boolean(empty), onClick: () => setConfirm(true) },
          busy ? '导出中…' : '导出')],
    },
    TABS.map(([value]) => h('div', { key: value, role: 'tabpanel', id: `${id}-panel-${value}`,
      'aria-labelledby': `${id}-tab-${value}`, hidden: tab !== value, ref: tab === value ? panelRef : undefined },
    tab === value ? h('fieldset', { className: 'kd-export-form', disabled: busy },
      ...(value === 'questions' ? questionsPanel() : value === 'content' ? contentPanel() : filesPanel())) : null)),
    previewError ? h('p', { className: 'kd-error-text', role: 'alert' }, previewError,
      h(Btn, { small: true, onClick: () => setPreviewAttempt((value) => value + 1) }, '重新核对范围')) : null,
    error ? h('p', { className: 'kd-error-text', role: 'alert' }, error) : null,
    !busy && error && jobId && job?.running ? h(Btn, { onClick: () => setBusy(true) }, '重新检查导出进度') : null)
  }
}
