import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { checks, manual } from './suite.mjs'

const directory = new URL('./', import.meta.url)
const helpers = ['bank-parser-fixture.mjs', 'live-host.mjs', 'pdf-fixture.mjs',
  'pdf-import-fixtures.mjs', 'reference-fixture.mjs', 'run.mjs', 'suite.mjs']
const files = readdirSync(directory).filter((name) => /\.[cm]?[jt]s$/.test(name))
assert.deepEqual(files.sort(), [...checks, ...manual, ...helpers].sort(), '测试目录和测试清单不一致')
console.log(`手动检查（本次跳过）：${manual.join('、')}`)
const cwd = fileURLToPath(new URL('../', directory))
for (const name of checks) {
  test(name, () => {
    // 独立启动脚本，避免 PDF 工作线程继承 Node 测试运行器的内部参数。
    const file = fileURLToPath(new URL(name, directory))
    const result = spawnSync(process.execPath, [file], { cwd, encoding: 'utf8', timeout: 120_000 })
    if (result.error) throw result.error
    if (result.status !== 0) throw new Error([result.stdout, result.stderr].filter(Boolean).join('\n'))
  })
}
