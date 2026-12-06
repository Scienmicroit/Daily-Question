import assert from 'node:assert/strict'
import { mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generationPlan,indexQuestionHistory,findQuestionRepeat } from '../lib/generation-history.js'
import { DailyQuestionService } from '../lib/service.js'
import { Store } from '../lib/store.js'
import { outlineQuote,referencePages,referenceSnapshot,fitResponse,generateWithLocalReferences } from './reference-fixture.mjs'
import { createVerifiedQuestion } from '../lib/generate.js'

const subject={id:'math1',name:'数学一',types:['single','fill','solution'],outline:['函数极限','矩阵秩'],guidance:''}
const old={id:'old',subjectId:'math1',type:'single',stem:'设一元函数满足指定条件，利用函数极限的定义计算其极限并说明参数的取值范围。',
  options:[{key:'A',text:'$1$'},{key:'B',text:'$2$'}],knowledge:['函数极限'],coverageTopic:'函数极限',answer:'HISTORY SECRET',explanation:'HISTORY SECRET'}
const fresh={type:'single',stem:'一个三阶矩阵经过初等行变换得到两个非零行，求该矩阵的秩并选择对应结论。',
  options:[{key:'A',text:'1'},{key:'B',text:'2'}],answer:'B',answerKey:'B',knowledge:['矩阵秩'],
  explanation:'初等行变换不改变矩阵的秩，行阶梯形矩阵中的非零行数就是矩阵的秩，因此本题的秩为二。'}
const references={sources:[{kind:'outline',text:'# 函数极限\n# 矩阵秩\n考试内容与要求。'}]}
const plan=generationPlan({subject,references,history:[old]})
assert.equal(plan.type,'fill');assert.equal(plan.topic,'矩阵秩');assert.equal(plan.knowledgeCounts['函数极限'],1)
const seriesPlan = generationPlan({ subject, references: { sources: [{ kind: 'outline', text: '# 傅里叶级数\n# 幂级数' }] },
  history: [{ ...old, stem: '求该周期函数的展开形式。', coverageTopic: '级数', knowledge: ['级数'], coverageKnowledge: ['傅里叶级数'] }] })
assert.deepEqual(seriesPlan.topicCounts, [{ topic: '傅里叶级数', count: 1 }, { topic: '幂级数', count: 0 }])
assert(!JSON.stringify(plan.recent).includes('HISTORY SECRET'))
assert.equal(generationPlan({subject,references,history:[old],preferredType:'solution'}).type,'solution')
assert(findQuestionRepeat({...old,stem:'  '+old.stem+'\n',options:[{key:'A',text:'2'},{key:'B',text:'1'}]},plan.index))
assert(!findQuestionRepeat(fresh,plan.index))
const longStem={...old,stem:old.stem+'并详细说明每一步推导的理由。'}
assert(findQuestionRepeat({...longStem,type:'fill',options:[]},indexQuestionHistory([longStem])),'长题干不能通过换题型绕过去重')
const english=generationPlan({subject:{id:'english',types:['translation'],outline:['翻译']},references:{sources:[{kind:'outline',text:'翻译考试内容'}]},history:[]})
assert.equal(english.topic,'','题型名称不会被当作知识模块强行覆盖')
const administrative=generationPlan({subject:{...subject,outline:[]},references:{sources:[{kind:'outline',text:'# 考试性质\n# 试卷结构\n# 2027年数学考试大纲\n# 函数极限\n# 矩阵秩'}]},history:[old]})
assert.equal(administrative.topic,'矩阵秩','大纲的目录和行政性章节不作为命题知识目标')
const numberedSubject = { ...subject, outline: [] }
const numberedOutline = [
  '## 目录', '### 目录中的占位项', '## 统计', '## I. 考试性质', '## Ⅱ．考查目标',
  '## III. 考试形式和试卷结构', '1. 试卷满分及考试时间：满分 150 分', '### 分值',
  '## IV. 考查内容', '### 一、数据结构', '**Ⅰ. 线性表**', '２．１．图的遍历：广度优先搜索',
].join('\n')
const numberedPlan = generationPlan({ subject: numberedSubject, references: { sources: [{ kind: 'outline', text: numberedOutline }] } })
assert.deepEqual(numberedPlan.topicCounts.map(({ topic }) => topic), ['数据结构', '线性表', '图的遍历'],
  '编号、前置说明及其子标题被排除，保留范围章节下的考点')
const chapterLabels = Array.from({ length: 45 }, (_, i) => '知识点' + (100 + i) + '章')
const largeOutline = { sources: [{ kind: 'outline', text: chapterLabels.map((label) => '## ' + label).join('\n') }] }
const covered = Array.from({ length: 5 }, (_, i) => ({
  ...old, id: 'covered-' + i, knowledge: chapterLabels.slice(i * 8, i * 8 + 8),
}))
const longPlan = generationPlan({ subject: numberedSubject, references: largeOutline, history: covered })
assert.equal(longPlan.topicCounts.length, 45, '整份大纲的有效标题都参与覆盖率统计')
assert.equal(longPlan.topic, chapterLabels[40], '能够选择大纲后半部分尚未考查的知识点')
const proseOutline = { ...referencePages[0], text: `## I. 考试性质\n本考试按照下列范围命题。\n## II. 考查内容\n${outlineQuote}` }
const proseReferences = referenceSnapshot(numberedSubject, proseOutline, [])
assert.equal(generationPlan({ subject: numberedSubject, references: proseReferences }).topic, '',
  '大纲只有说明性标题和正文时，不强制覆盖任意标题')
assert(!findQuestionRepeat({stem:'选择正确描述。',options:[{text:'香蕉'},{text:'桃子'}]},indexQuestionHistory([{stem:'选择正确描述。',options:[{text:'苹果'},{text:'梨子'}]}])))
const long={stem:'设某复杂函数满足下列连续性与可导性条件，需要从给定的关系式中求出指定参数n=10的值，并且说明相关推导中使用的定理以及适用条件。'}
assert(findQuestionRepeat({...long,stem:long.stem.replace('10','11')},indexQuestionHistory([long])),'仅换参数的高度相似题被拦截')
const large={stem:long.stem+Array.from({length:30000},(_,i)=>String.fromCharCode(0x4e00+i%20000)+String.fromCharCode(0x3400+Math.floor(i/20000))).join('')}
const largeIndex=indexQuestionHistory([large])
assert(largeIndex.recent[0].grams.size<=20000,'长题近似特征数量有界')
assert(findQuestionRepeat(large,largeIndex),'超长题仍有完整精确去重')
assert(!findQuestionRepeat({stem:'判断正确描述。',options:[{text:'a'},{text:'b|c'}]},indexQuestionHistory([{stem:'判断正确描述。',options:[{text:'a|b'},{text:'c'}]}])),'包含竖线的选项不会因拼接分隔符碰撞而误判')
const historical=[{...old,id:'oldest',assignedDate:'2000-01-01'},...Array.from({length:35},(_,i)=>({id:'n'+i,assignedDate:'2026-01-'+String(i+1).padStart(2,'0'),stem:'不同的题目'+i,type:'fill',knowledge:['矩阵秩']}))]
const oldPlan=generationPlan({subject,references,history:historical})
assert.equal(oldPlan.typeCounts.fill,30);assert(findQuestionRepeat(old,oldPlan.index),'超过近期窗口的原题仍可精确去重')
assert.equal(oldPlan.recent.length,5)
const largeHistory = Array.from({ length: 25 }, (_, i) => ({
  ...old, id: String(i).padStart(2, '0'), stem: (i === 0 ? '补充矩阵秩的综合练习' : '函数极限') + '长题干'.repeat(200),
  coverageTopic: i === 0 ? '矩阵秩' : '函数极限', knowledge: [],
  options: [{ key: 'A', text: '长选项'.repeat(200) }],
}))
const compactPlan = generationPlan({ subject, references, history: largeHistory })
assert.equal(compactPlan.topic, '矩阵秩')
assert.match(compactPlan.recent[0].stem, /^补充矩阵秩/)
assert(JSON.stringify(compactPlan.recent).length <= 1600)
assert(!JSON.stringify(compactPlan.recent).includes('长选项'))

function context({coverage=false,matched=true,inScope=true,duplicateFirst=false,onFit,forceWrongType=false}={}) {
  let writers=0,solvers=0,fits=0
  const calls=[]
  const pages=referencePages.map((p,i)=>i===0&&coverage?{...p,text:p.text+'\n# 函数极限\n# 矩阵秩'}:p)
  const ctx={get(name){return name==='agentDefaultModel'?{currentSelection:()=>({provider:'test',model:'test'})}:name==='llm'?{
    async *stream(options){
      const system=options.system,prompt=options.messages[0].content[0].text
      calls.push({system,prompt})
      let result
      if(system.includes('范围与难度评审员') || system.includes('独立的考研范围评审员')) {
        fits++;await onFit?.();result={...fitResponse(JSON.parse(prompt).question.type),inScope,coverageMatched:matched}
        if(coverage)assert.equal(JSON.parse(prompt).coverageTarget,'矩阵秩')
      }
      else if(system.includes('独立解题专家')){solvers++;assert.deepEqual(Object.keys(JSON.parse(prompt)).sort(),['options','stem']);result={...fresh,solvable:true,issues:[]}}
      else if(system.includes('答案比对专家'))result={agree:true,writerValid:true,solverValid:true,issues:[]}
      else {writers++;assert(!prompt.includes('HISTORY SECRET'));result=duplicateFirst&&writers===1?{...old,answer:'B',answerKey:'B',explanation:fresh.explanation}
        :{...fresh,stem:matched?fresh.stem:fresh.stem+`第${writers}版`,type:forceWrongType?'single':/"targetType":"([^"]+)"/.exec(prompt)?.[1]||'single'}}
      yield {type:'text-delta',text:JSON.stringify(result)}
    },
  }:undefined}}
  return {ctx,calls,pages,counts:()=>({writers,solvers,fits})}
}
let run=context({duplicateFirst:true})
let result=await generateWithLocalReferences({ctx:run.ctx,subject:{...subject,outline:[]},preferredType:'single',history:[old]})
assert.equal(run.counts().writers,2);assert.equal(run.counts().solvers,1,'重复题在盲解前拒绝')
assert.equal(result.verification.attempts,2);assert.equal(result.verification.coverage.historyCount,1)
run=context({coverage:true})
result=await createVerifiedQuestion({ctx:run.ctx,subject,history:[old],localReferences:referenceSnapshot(subject,run.pages[0],run.pages.slice(1))})
assert.equal(result.question.type,'fill');assert.equal(result.question.coverageTopic,'矩阵秩')
run=context({coverage:true,matched:false})
await assert.rejects(createVerifiedQuestion({ctx:run.ctx,subject,history:[old],localReferences:referenceSnapshot(subject,run.pages[0],run.pages.slice(1))}),/覆盖本轮目标/)
assert.equal(run.counts().fits,2)
run=context({forceWrongType:true})
await assert.rejects(createVerifiedQuestion({ctx:run.ctx,subject,history:[old],localReferences:referenceSnapshot(subject,run.pages[0],run.pages.slice(1))}),/指定题型/)
assert.equal(run.counts().solvers,0)
run=context({ matched: false })
result=await createVerifiedQuestion({ ctx:run.ctx, subject:numberedSubject, localReferences:proseReferences })
assert.equal(result.question.coverageTopic,'')
assert(run.calls[0].prompt.includes('本轮不指定知识点') && run.calls[0].prompt.includes('"targetTopic":null'))
const scopeCall = run.calls.find(({ system }) => system.includes('独立的考研范围评审员'))
assert.equal(JSON.parse(scopeCall.prompt).coverageTarget,'')
assert(result.verification.trail.some((stage) => stage.stage === 'exam-fit' && stage.passed))
run=context({ matched: false, inScope: false })
await assert.rejects(createVerifiedQuestion({ ctx:run.ctx, subject:numberedSubject, localReferences:proseReferences }), /未确认题目及解法符合所用范围/)

const root=await mkdtemp(join(tmpdir(),'dq-generation-history-'))
let service
async function importReferences([outline, ...papers]) {
  await service.importSyllabus({subjectId:'math1',fileName:'数学一.md',kind:'md',text:outline.text})
  for (const paper of papers) {
    const year = Number(paper.title.slice(0, 4))
    await service.importPastPaper({subjectId:'math1',year,fileName:year+'.txt',kind:'md',text:paper.text})
  }
}
try {
  run=context({onFit:async()=>{await service.store.update(d=>{d.questions.race={...fresh,id:'race',subjectId:'math1'}})}})
  service=new DailyQuestionService(run.ctx);service.store=new Store(root)
  await service.store.update(d=>{d.settings.subjects=['math1'];d.settings.subjectSource.math1='online'})
  await importReferences(run.pages)
  await assert.rejects(service.createDaily({...subject,types:['single'],outline:[]},'2026-11-05','2026-11-05|math1'),/重复/)
  assert.deepEqual(Object.keys((await service.data()).questions),['race'])
  assert.equal(Object.keys((await service.data()).daily).length,0,'发布事务再次检查最新历史，拦截并发重复')
  service.dispose()
  run=context({coverage:true});service=new DailyQuestionService(run.ctx);service.store=new Store(join(root,'published'))
  await service.store.update(d=>{d.settings.subjects=['math1'];d.settings.subjectSource.math1='online';d.questions.old=old})
  await importReferences(run.pages)
  const published=await service.createDaily(subject,'2026-11-06','2026-11-06|math1')
  const question=(await service.data()).questions[published.questionId]
  assert.equal(question.type,'fill');assert.equal(question.coverageTopic,'矩阵秩')
  assert.equal(question.publishVerification.coverage.historyCount,1,'正式保存本轮覆盖目标和历史统计依据')
  service.dispose()
  run = context({ onFit: () => service.saveSettings({ subjects: [] }) })
  service = new DailyQuestionService(run.ctx); service.store = new Store(join(root, 'disabled'))
  await service.saveSettings({ subjects: ['math1'], subjectSource: { math1: 'online' } })
  await importReferences(run.pages)
  await assert.rejects(service.createDaily(subject, '2026-11-06', '2026-11-06|math1'), /已停用/)
  assert.deepEqual(Object.keys((await service.data()).questions), [], '停用后阻止进行中的出题发布')
  service.dispose()
  run=context({onFit:()=>service.saveSettings({deleteSubjectIds:['math1']})})
  service=new DailyQuestionService(run.ctx);service.store=new Store(join(root,'deleted'))
  await service.saveSettings({subjects:['math1'],subjectSource:{math1:'online'}})
  await importReferences(run.pages)
  await assert.rejects(service.createDaily(subject,'2026-11-06','2026-11-06|math1'),/已停用/)
  const afterDelete=await service.data()
  assert(afterDelete.settings.deletedSubjects.includes('math1'))
  assert.deepEqual(afterDelete.pastPapers,[],'删除科目清理其导入真题')
  assert.deepEqual(Object.keys(afterDelete.questions),[],'删除后进行中的出题不能恢复题目')
  assert.deepEqual(Object.keys(afterDelete.failures),[],'迟到的出题也不能恢复失败状态')
} finally {service?.dispose();await rm(root,{recursive:true,force:true})}
console.log('ok   历史去重与覆盖：全历史精确/近期相似去重、题型和主题频次、独立覆盖评审、盲解隔离及发布前复检')
