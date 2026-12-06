import { QUESTION_TYPE_LABEL } from './subjects.js'
import { memoryTopicKey, memoryTopics } from './study-memory.js'
import { createHash } from 'node:crypto'

const WINDOW=30
const canonical=(value)=>String(value||'').normalize('NFKC').replace(/\\(?:left|right|displaystyle|textstyle)\b/g,'')
  .replace(/\\(?:quad\b|qquad\b|[,;!])/g,'').replace(/[\s$`]/g,'')
const body=(q)=>canonical(q.stem)+'\n'+JSON.stringify((q.options||[]).map(o=>canonical(o.text)).sort())
const fingerprint=(text)=>createHash('sha256').update(text).digest('hex')
const grams=(text)=>{
  const result=new Set()
  // shortcut: 近似检查只取前2万字符；需识别长试卷尾部的语义重复时再增加分段检查。
  for(let i=0;i<Math.min(text.length,20000)-2;i++)result.add(text.slice(i,i+3))
  return result
}
const recentFirst=(history)=>[...history].sort((a,b)=>String(b.lastAssignedDate||b.assignedDate||b.createdAt||'').localeCompare(String(a.lastAssignedDate||a.assignedDate||a.createdAt||''))
  ||String(b.createdAt||'').localeCompare(String(a.createdAt||''))||String(b.id||'').localeCompare(String(a.id||'')))

export function indexQuestionHistory(history) {
  const sorted=recentFirst(history)
  return {exact:new Set(sorted.map(q=>fingerprint(body(q)))),stems:new Set(sorted.flatMap(q=>{const stem=canonical(q.stem);return stem.length>=40?[fingerprint(stem)]:[]})),
    recent:sorted.slice(0,WINDOW).map(q=>{const text=body(q);return {id:q.id,length:text.length,grams:grams(text)}})}
}

export function findQuestionRepeat(question,index) {
  const text=body(question)
  if(index.exact.has(fingerprint(text)))return '与历史题目相同（忽略空白、公式排版及选项顺序）'
  if(index.stems.has(fingerprint(canonical(question.stem))))return '题干与历史题目一致，不能仅更换题型或选项'
  if(text.length<40)return ''
  const candidate=grams(text)
  for(const old of index.recent) {
    if(old.length<40||Math.min(text.length,old.length)/Math.max(text.length,old.length)<0.85)continue
    let shared=0
    for(const gram of candidate)if(old.grams.has(gram))shared++
    if(2*shared/(candidate.size+old.grams.size)>=0.9)return '与近期题目高度相似：'+(old.id||'已出题目')
  }
  return ''
}

const headingPrefix = /^(?:#{1,6}\s+|\*{1,3}\s*|第[^\s]{1,12}[章节篇]\s*|[(（](?:\d+(?:\.\d+)*|[IVXLCDM]+|[一二三四五六七八九十百]+)[)）]\s*|(?:\d+(?:\.\d+)*|[IVXLCDM]+|[一二三四五六七八九十百]+)[、.:)]\s*)/i
const administrative = /^(?:(?:考试|考查|考核)(?:性质|内容|要求|目标|形式|时间|范围|方式|说明)(?:[及与和、].*)?|考试与答题方式|答题方式|试卷(?:结构|形式|题型|满分|内容结构|题型结构).*|评分说明|分值分布|参考书(?:目)?|目录|统计|附录|前言|后记|出版说明|编写说明|版权页|使用说明)$/
const scopeContainer = /^(?:考试|考查|考核)(?:内容|范围)(?:[及与和、]要求)?$/

function headingTitle(value) {
  let title = value.normalize('NFKC').trim()
  const isHeading = headingPrefix.test(title)
  while (headingPrefix.test(title)) title = title.replace(headingPrefix, '')
  return { isHeading, title: title.replace(/\s+#+\s*$/, '').replace(/\*+$/, '').split(/[:：]/, 1)[0].trim() }
}

function outlineTopics(subject,references) {
  const outlines=references.sources.filter(source=>source.kind==='outline').map(source=>source.text)
  const text=canonical(outlines.join('\n'))
  const labels = outlines.flatMap((outline) => {
    let ignoredLevel = 0
    return outline.split(/\r?\n/).flatMap((line) => {
      const level = /^\s*(#{1,6})\s+/.exec(line.normalize('NFKC'))?.[1].length || 0
      if (level && level <= ignoredLevel) ignoredLevel = 0
      if (ignoredLevel) return []
      const { title, isHeading } = headingTitle(line)
      if (!isHeading) return []
      if (administrative.test(title)) {
        if (level && !scopeContainer.test(title)) ignoredLevel = level
        return []
      }
      return [title]
    })
  })
  const hints=(subject.outline||[]).map(line=>headingTitle(line).title.split(/[(（]/,1)[0].trim())
    .filter(label=>label.length>=2&&text.includes(canonical(label)))
  const typeLabels=new Set(subject.types.flatMap(type=>[type,(QUESTION_TYPE_LABEL[type]||type).split(/[（(]/)[0]]))
  return [...new Set([...hints,...labels])]
    .filter(label=>label.length>=2&&label.length<=80&&!administrative.test(label)&&!/考试大纲|^20\d{2}|[。；;]/.test(label)&&!typeLabels.has(label))
}

export function rankQuestionTypes(subject, history, preferredType) {
  const counts = new Map(subject.types.map((type) => [type,0]))
  for (const question of recentFirst(history).slice(0,WINDOW)) {
    if (counts.has(question.type)) counts.set(question.type,counts.get(question.type)+1)
  }
  return [...subject.types].sort((a,b) => Number(b===preferredType)-Number(a===preferredType) || counts.get(a)-counts.get(b))
}

export function generationPlan({subject,references,history=[],preferredType,key=memoryTopicKey(subject)}) {
  const recent=recentFirst(history).slice(0,WINDOW),typeCounts=Object.fromEntries(subject.types.map(type=>[type,0])),knowledgeCounts=Object.create(null)
  for(const q of recent) {
    if(Object.hasOwn(typeCounts,q.type))typeCounts[q.type]++
    for (const tag of memoryTopics({ knowledge: q.knowledge }, key)) knowledgeCounts[tag] = (knowledgeCounts[tag] || 0) + 1
  }
  const type=subject.types.includes(preferredType)?preferredType:subject.types.reduce((best,next)=>typeCounts[next]<typeCounts[best]?next:best)
  const recentCoverage = recent.map((q) => ({
    topic: q.coverageTopic, type: q.type, stem: canonical(q.stem),
    tags: (Array.isArray(q.coverageKnowledge) ? q.coverageKnowledge : q.knowledge || []).map(canonical).filter((tag) => tag.length >= 2),
  }))
  const covers = (q, topic, label) => q.topic === topic || q.stem.includes(label) || q.tags.some((tag) => tag.includes(label))
  const topics = outlineTopics(subject, references).map((topic) => {
    const label = canonical(topic)
    const count = recentCoverage.filter((q) => covers(q, topic, label)).length
    const pairCount = recentCoverage.filter((q) => q.type === type && q.topic === topic).length
    return { topic, count, pairCount }
  })
  const topic = [...topics].sort((a, b) => a.count - b.count || a.pairCount - b.pairCount)[0]?.topic || ''
  const label = canonical(topic)
  const ranked = recent.map((q, i) => ({
    q, score: (topic && covers(recentCoverage[i], topic, label) ? 2 : 0) + Number(q.type === type),
  })).sort((a, b) => b.score - a.score)
  const examples = []
  for (const { q } of ranked) {
    const example = { type: q.type, stem: String(q.stem || '').replace(/\s+/g, ' ').trim().slice(0, 190),
      knowledge: (q.knowledge || []).slice(0, 3).map((tag) => String(tag).slice(0, 24)) }
    if (!example.stem || JSON.stringify([...examples, example]).length > 1600) continue
    examples.push(example)
    if (examples.length === 5) break
  }
  return {type,topic,typeCounts,knowledgeCounts,topicCounts:topics.map(({ topic, count }) => ({ topic, count })),historyCount:history.length,
    recent:examples,
    index:indexQuestionHistory(history)}
}
