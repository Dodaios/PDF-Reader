import type { Evidence, Index } from '../agent/document'

function boundary(node: Node, offset: number) {
  const element = node instanceof Element ? node : node.parentElement
  const span = element?.closest<HTMLElement>('[data-text-start]')
  const sheet = span?.closest<HTMLElement>('[data-pdf-page]')
  if (!span || !sheet) return
  const range = new Range()
  range.setStart(span, 0)
  range.setEnd(node, offset)
  return {
    page: Number(sheet.dataset.pdfPage),
    index: Number(span.dataset.textStart) + range.toString().length,
  }
}

// Browser selection may start or end inside a search mark. Resolve both ends
// to the same document offsets that search and citation jumps use.
export function readSelection(index: Index): Evidence | string | undefined {
  const selection = window.getSelection()
  if (!selection?.rangeCount || selection.isCollapsed) return
  const range = selection.getRangeAt(0)
  const a = boundary(range.startContainer, range.startOffset)
  const b = boundary(range.endContainer, range.endOffset)
  if (!a && !b) return
  if (!a || !b || a.page !== b.page) return 'Select a passage on one page.'
  const text = index.get(a.page)?.text
  if (!text) return
  const raw = text.slice(a.index, b.index)
  const quote = raw.trim()
  if (!quote) return
  const start = a.index + raw.indexOf(quote)
  return { page: a.page, start, end: start + quote.length, quote }
}
