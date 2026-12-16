import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentProxy,
  type PDFPageProxy,
} from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { joinItems, type Index } from './agent/document'

GlobalWorkerOptions.workerSrc = worker

export type Size = { width: number; height: number }
export type Book = {
  pdf: PDFDocumentProxy
  destroy: () => void
  file: File
  sample: boolean
  sizes: Size[]
  index: Index
}

function dimensions(page: PDFPageProxy) {
  const { width, height } = page.getViewport({ scale: 1 })
  if (
    ![width, height].every((x) => Number.isFinite(x) && x > 0 && x <= 20000) ||
    Math.max(width / height, height / width) > 20
  )
    throw Error('Unsupported page dimensions.')
  return { width, height }
}

const resource = (dir: string) => new URL('/' + dir + '/', location.href).href

export async function openBook(input: File | undefined, signal: AbortSignal): Promise<Book> {
  const file =
    input ??
    new File(
      [await (await fetch('/the-living-alps.pdf', { signal })).blob()],
      'The Living Alps.pdf',
      { type: 'application/pdf' },
    )
  if (file.size > 128 * 1024 * 1024) throw Error('Choose a PDF smaller than 128 MB.')
  if (!(await file.slice(0, 1024).text()).includes('%PDF-')) throw Error('Choose a valid PDF file.')
  signal.throwIfAborted()
  const task = getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: resource('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: resource('standard_fonts'),
    wasmUrl: resource('wasm'),
    iccUrl: resource('iccs'),
    enableXfa: false,
    maxImageSize: 32_000_000,
    canvasMaxAreaInBytes: 64_000_000,
  })
  const cancel = () => {
    void task.destroy().catch(() => {})
  }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    signal.throwIfAborted()
    const pdf = await task.promise
    if (!pdf.numPages || pdf.numPages > 3000) throw Error('Choose a PDF with 1 to 3,000 pages.')
    const first = dimensions(await pdf.getPage(1))
    return {
      pdf,
      file,
      destroy: cancel,
      sample: !input,
      sizes: Array.from({ length: pdf.numPages }, () => first),
      index: new Map(),
    }
  } catch (error) {
    cancel()
    if (error instanceof Error && error.name === 'PasswordException')
      throw Error('This PDF needs a password. Open an unlocked copy.')
    if (error instanceof Error && /^(Choose|Unsupported)/.test(error.message)) throw error
    throw Error('This PDF could not be opened. It may be damaged or incomplete.')
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

export async function indexBook(
  book: Book,
  signal: AbortSignal,
  progress: (pages: number) => void,
) {
  let total = 0
  let lastUpdate = performance.now()
  for (let n = 1; n <= book.pdf.numPages && !signal.aborted; n++) {
    try {
      const page = await book.pdf.getPage(n)
      book.sizes[n - 1] = dimensions(page)
      if (total >= 12_000_000) throw Error('Text limit')
      const content = await page.getTextContent()
      const text = joinItems(content.items.flatMap((item) => ('str' in item ? [item.str] : [])))
      total += text.length
      if (text.length > 500_000) throw Error('Page text limit')
      book.index.set(n, { text })
    } catch {
      if (signal.aborted) return
      book.index.set(n, { text: '', failed: true })
    }
    if (n === book.pdf.numPages || performance.now() - lastUpdate > 125) {
      progress(n)
      lastUpdate = performance.now()
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
  }
}

export function download(file: File) {
  const address = URL.createObjectURL(new Blob([file], { type: 'application/pdf' }))
  const link = document.createElement('a')
  link.href = address
  link.download = file.name.toLowerCase().endsWith('.pdf') ? file.name : file.name + '.pdf'
  link.click()
  setTimeout(() => URL.revokeObjectURL(address), 30000)
}
