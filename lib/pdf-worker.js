import { once } from 'node:events'
import { parentPort, workerData } from 'node:worker_threads'
import { extractPdfText } from './pdf.js'

async function processScans(pages, render) {
  parentPort.postMessage({ result: pages })
  for (const { page, text } of pages) {
    if (text) continue
    const [request] = await once(parentPort, 'message')
    if (request !== page) throw new Error('PDF 页序异常')
    try { parentPort.postMessage({ result: await render(page) }) }
    catch (error) { parentPort.postMessage({ error: { message: error.message, code: error.code } }) }
  }
}

try {
  const { bytes, limits, job, page, reuse } = workerData
  const result = job
    ? await (await import('./pdf-import-pages.js')).processPdfPages(bytes, job, page, reuse ? processScans : undefined)
    : extractPdfText(bytes, limits)
  if (result !== undefined) parentPort.postMessage({ result })
}
catch(error){parentPort.postMessage({error:{message:error.message,code:error.code}})}
