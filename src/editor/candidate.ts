import { OPS, type PDFPageProxy } from 'pdfjs-dist'
import { joinItems, type Evidence } from '../agent/document'
import { normalize } from '../agent/edit'
import { openBook, type Book } from '../pdf'
import type { Display } from './content'

export type Candidate = {
  file: File
  before: string
  after: string
  substitute: boolean
  page: number
  original: string
  replacement: string
}

async function render(page: PDFPageProxy) {
  const base = page.getViewport({ scale: 1 })
  const scale = Math.min(2, 2400 / Math.max(base.width, base.height))
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  await page.render({ canvas, viewport }).promise
  return canvas
}

// Show the actual rendered PDF before and after the content-stream change.
function previewImages(a: HTMLCanvasElement, b: HTMLCanvasElement) {
  const { width: w, height: h } = a
  if (w !== b.width || h !== b.height) throw Error('The page dimensions changed. Edit stopped.')
  const [lhs, rhs] = [a, b].map((c) => c.getContext('2d')!.getImageData(0, 0, w, h).data)
  let x0 = w,
    x1 = 0,
    y0 = h,
    y1 = 0
  for (let i = 0; i < lhs.length; i += 4) {
    if (
      Math.abs(lhs[i] - rhs[i]) +
        Math.abs(lhs[i + 1] - rhs[i + 1]) +
        Math.abs(lhs[i + 2] - rhs[i + 2]) <
      36
    )
      continue
    const x = (i / 4) % w,
      y = Math.floor(i / (4 * w))
    x0 = Math.min(x, x0)
    x1 = Math.max(x, x1)
    y0 = Math.min(y, y0)
    y1 = Math.max(y, y1)
  }
  if (x1 <= x0 || y1 <= y0)
    throw Error('No visible text change could be verified. Select a different passage.')
  const top = Math.max(0, y0 - 13)
  const crop = document.createElement('canvas')
  crop.width = w
  crop.height = Math.min(h, y1 + 14) - top
  return [a, b].map((image) => {
    crop.getContext('2d')!.drawImage(image, 0, -top)
    return crop.toDataURL()
  })
}

export async function prepare(
  book: Book,
  target: Evidence,
  proposal: string,
  signal: AbortSignal,
): Promise<Candidate> {
  const original = target.quote
  const replacement = normalize(proposal)
  if (!replacement || replacement === normalize(original))
    throw Error('The proposed text is unchanged. Request a different replacement.')
  if (book.file.size > 32 * 1024 * 1024)
    throw Error('Editing supports PDFs up to 32 MiB. Reading is still available.')
  const text = book.index.get(target.page)!.text
  const page = await book.pdf.getPage(target.page)
  const ops = await page.getOperatorList()
  const displays: Display[] = []
  for (const [i, fn] of ops.fnArray.entries()) {
    if (fn === OPS.showText) displays.push(ops.argsArray[i][0])
  }
  signal.throwIfAborted()
  const { replaceText } = await import('./native')
  const result = await replaceText(
    new Uint8Array(await book.file.arrayBuffer()),
    text,
    target,
    replacement,
    displays,
  )
  const file = new File([new Uint8Array(result.bytes)], book.file.name, { type: 'application/pdf' })
  signal.throwIfAborted()
  const candidate = await openBook(file, signal)
  try {
    const changed = await candidate.pdf.getPage(target.page)
    const extracted = await changed.getTextContent()
    const updated = joinItems(extracted.items.flatMap((item) => ('str' in item ? [item.str] : [])))
    const expected = text.slice(0, target.start) + replacement + text.slice(target.end)
    if (normalize(updated) !== normalize(expected) || candidate.pdf.numPages !== book.pdf.numPages)
      throw Error(
        'The exported text did not match the proposed edit. Try a shorter, single-line passage.',
      )
    signal.throwIfAborted()
    const [before, after] = previewImages(await render(page), await render(changed))
    return {
      file,
      before,
      after,
      original,
      replacement,
      page: target.page,
      substitute: result.substitute,
    }
  } finally {
    candidate.destroy()
  }
}
