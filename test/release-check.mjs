import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { parseISODate, todayISO } from '../lib/exam-dates.js'
import { checks } from './suite.mjs'

const pkg=JSON.parse(await fs.readFile('package.json','utf8'))
const archive=path.resolve(process.argv[2]||`dist/daily-question-${pkg.version}.tgz`)
assert(archive.endsWith('.tgz'), '请提供 npm .tgz 安装包')
const client = spawnSync(process.execPath, ['scripts/build-client.mjs', '--check'], { encoding: 'utf8' })
if (client.error) throw client.error
assert.equal(client.status, 0, client.stderr || client.stdout)
const lock = JSON.parse(await fs.readFile('package-lock.json', 'utf8'))
assert.equal(lock.version, pkg.version, '锁文件版本与 package.json 不一致')
assert.equal(lock.packages['']?.version, pkg.version, '锁文件根包版本与 package.json 不一致')
const changelog = await fs.readFile('CHANGELOG.md', 'utf8')
const heading = changelog.match(/^## .+$/m)?.[0] || ''
const [version, date] = /^## (\S+)（(\d{4}-\d{2}-\d{2})）$/.exec(heading)?.slice(1) || []
assert.equal(version, pkg.version, 'CHANGELOG.md 首条版本与 package.json 不一致')
assert(parseISODate(date) && date <= todayISO(), 'CHANGELOG.md 首条日期无效或晚于当天')
const readme = await fs.readFile('README.md', 'utf8')
assert.equal(/当前版本为 \*\*([^*]+)\*\*/.exec(readme)?.[1], pkg.version, 'README.md 版本与 package.json 不一致')
const patch = await fs.readFile('cordis.patch.yml', 'utf8')
assert.equal(/^\s*- id: (\S+)\s*$/m.exec(patch)?.[1], pkg.name, '宿主插件 ID 与包名不一致')

const npm = (args, options = {}) => spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', args,
  { encoding: 'utf8', shell: process.platform === 'win32', timeout: 120_000, ...options })
const inventory = npm(['pack', '--dry-run', '--json', '--ignore-scripts'])
if (inventory.error) throw inventory.error
assert.equal(inventory.status, 0, inventory.stderr)
const [planned] = JSON.parse(inventory.stdout)
assert.equal(planned.version, pkg.version)
const expected = planned.files.map(({ path }) => `package/${path}`).sort()
const listing=spawnSync('tar',['-tf',archive],{encoding:'utf8'})
assert.equal(listing.status,0)
const files=listing.stdout.trim().split(/\r?\n/)
assert(files.every(file=>file.startsWith('package/')&&!file.includes('..')&&!/\/(?:test|dist|ui|scripts|docs|data\.json|\.env|\.npmrc)(?:\/|$)/.test(file)))
assert.deepEqual([...files].sort(), expected, '安装包文件与 npm 打包清单不一致')
for (const target of [...Object.values(pkg.exports), pkg.dsh.bundle.patch, pkg.icon]) {
  assert(target?.startsWith('./'), `包入口路径无效：${target}`)
  const [prefix, suffix] = target.slice(2).split('*')
  assert(suffix === undefined ? files.includes(`package/${prefix}`)
    : files.some((name) => name.startsWith(`package/${prefix}`) && name.endsWith(suffix)), `安装包缺少入口：${target}`)
}
for (const file of [
  'index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'locale/en.json', 'locale/zh.json',
  'lib/pdf-worker.js', 'lib/generation-history.js', 'lib/references.js', 'lib/reference-cache.js', 'lib/updates.js',
  'README.md', 'CHANGELOG.md', 'LICENSE', 'vendor/refractor/LICENSE', 'vendor/mathjax/LICENSE',
  'vendor/mathjax/tex-svg.js', 'vendor/mathjax/a11y/assistive-mml.js',
  'vendor/mathjax/input/tex/extensions/ams.js', 'vendor/mathjax/newcm/svg/dynamic/latin.js',
  'vendor/lxgw-wenkai/LXGWWenKai-Regular.woff2', 'vendor/lxgw-wenkai/OFL.txt',
]) assert(files.includes(`package/${file}`), `安装包缺少文件：${file}`)
for(const file of ['vendor/lxgw-wenkai/LXGWWenKai-Regular.ttf','lib/research.js','lib/reference-reader.js','lib/reference-sources.js']) assert(!files.includes('package/'+file))
const root=await fs.mkdtemp(path.join(os.tmpdir(),'dq-release-check-'))
try {
  assert.equal(spawnSync('tar',['-xf',archive,'-C',root]).status,0)
  const packageRoot=path.join(root,'package')
  // Compare the extracted files directly, including fonts larger than the subprocess buffer.
  for (const file of files) {
    const source = file.slice('package/'.length)
    assert.deepEqual(await fs.readFile(path.join(root, file)), await fs.readFile(source), file+'与当前源码不一致')
  }
  await fs.cp('test',path.join(packageRoot,'test'),{recursive:true})
  await fs.cp('ui',path.join(packageRoot,'ui'),{recursive:true})
  const packed=JSON.parse(await fs.readFile(path.join(packageRoot,'package.json'),'utf8'))
  assert.equal(packed.version,pkg.version)
  await fs.copyFile('package-lock.json',path.join(packageRoot,'package-lock.json'))
  const install=npm(['ci','--omit=dev','--ignore-scripts','--no-audit','--no-fund'],{cwd:packageRoot})
  if(install.error)throw install.error
  assert.equal(install.status,0,install.stderr)
  const result=spawnSync(process.execPath,['--test','--test-reporter=tap','test/run.mjs'],{cwd:packageRoot,encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024})
  if(result.error)throw result.error
  if(result.status!==0)throw new Error(result.stdout.slice(-4000)+'\n'+result.stderr.slice(-2000))
  const passed=Number(/^# pass (\d+)$/m.exec(result.stdout)?.[1])
  assert.equal(passed, checks.length, '安装包回归测试通过数与清单不一致')
  const bytes=await fs.readFile(archive)
  const report={version:pkg.version,files:files.length,bytes:bytes.length,archiveTestsPassed:passed,
    sha256:createHash('sha256').update(bytes).digest('hex'),integrity:'sha512-'+createHash('sha512').update(bytes).digest('base64'),
    checkedAt:new Date().toISOString()}
  await fs.writeFile(archive.replace(/\.tgz$/,'.release.json'),JSON.stringify(report,null,2)+'\n')
  console.log(JSON.stringify(report))
} finally {
  const resolved=path.resolve(root)
  assert(resolved.startsWith(path.resolve(os.tmpdir())+path.sep)&&path.basename(resolved).startsWith('dq-release-check-'))
  await fs.rm(resolved,{recursive:true,force:true})
}
