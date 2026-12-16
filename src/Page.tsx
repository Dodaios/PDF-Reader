import { useEffect, useRef, useState } from 'react'
import { TextLayer, type RenderTask } from 'pdfjs-dist'
import type { Book } from './pdf'
import { joinItems, type Hit } from './agent/document'

type Props = {
  book: Book
  page: number
  width: number
  rotation: number
  thumb?: boolean
  hits?: Hit[]
  selected?: Hit
  locate?: (target: HTMLElement) => void
}

// Each item has one selectable span. Mark only matched subranges within
// that span so copying still returns the exact PDF text, even after rotation.
function paint(layer: TextLayer, hits: Hit[], active?: Hit) {
  const offsets: number[] = []
  joinItems(layer.textContentItemsStr, offsets)
  const sorted = [...hits].sort((a, b) => a.start - b.start)
  let hit = 0
  let target: HTMLElement | undefined
  layer.textDivs.forEach((span, i) => {
    const start = offsets[i]
    span.dataset.textStart = String(start)
    const value = layer.textContentItemsStr[i]
    const end = start + value.length
    if (!value) return
    while (hit < sorted.length && sorted[hit].end <= start) hit++
    if (!span.childElementCount && (!sorted[hit] || sorted[hit].start >= end)) return
    span.replaceChildren()
    let pos = start
    for (let k = hit; k < sorted.length && sorted[k].start < end; k++) {
      const range = sorted[k]
      const a = Math.max(pos, range.start)
      if (range.end <= a) continue
      span.append(value.slice(pos - start, a - start))
      const mark = document.createElement('mark')
      mark.textContent = value.slice(a - start, range.end - start)
      if (range === active) {
        mark.className = 'current'
        target ??= mark
      }
      span.append(mark)
      pos = Math.min(range.end, end)
    }
    span.append(value.slice(pos - start))
  })
  return target
}

export function Page({ book, page, width, rotation, thumb, hits, selected, locate }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const [layer, setLayer] = useState<TextLayer>()
  const [error, setError] = useState(false)
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      root: root.current!.closest('[data-scroll]'),
      rootMargin: thumb ? '220px' : '600px 0px',
    })
    observer.observe(root.current!)
    return () => observer.disconnect()
  }, [thumb])

  useEffect(() => {
    if (!visible || !width) return
    let cancelled = false
    let render: RenderTask | undefined
    let text: TextLayer | undefined
    const host = root.current!
    const canvas = document.createElement('canvas')
    async function draw() {
      const pdfPage = await book.pdf.getPage(page)
      if (cancelled) return
      const angle = (pdfPage.rotate + rotation) % 360
      const base = pdfPage.getViewport({ scale: 1, rotation: angle })
      const viewport = pdfPage.getViewport({ scale: width / base.width, rotation: angle })
      const ratio = Math.min(
        thumb ? 1.6 : Math.max(window.devicePixelRatio, 1.55),
        Math.sqrt(9e6 / (width * viewport.height)),
        8192 / Math.max(width, viewport.height),
      )
      canvas.width = Math.ceil(width * ratio)
      canvas.height = Math.ceil(viewport.height * ratio)
      render = pdfPage.render({ canvas, viewport, transform: [ratio, 0, 0, ratio, 0, 0] })
      await render.promise
      if (cancelled) return
      host.replaceChildren(canvas)
      if (thumb) return
      const content = await pdfPage.getTextContent()
      if (cancelled) return
      const container = document.createElement('div')
      container.className = 'textLayer'
      container.style.setProperty(
        '--total-scale-factor',
        String(viewport.scale * viewport.userUnit),
      )
      container.style.setProperty('--scale-round-x', '1px')
      container.style.setProperty('--scale-round-y', '1px')
      host.append(container)
      text = new TextLayer({ textContentSource: content, container, viewport })
      await text.render()
      if (!cancelled) setLayer(text)
    }
    setError(false)
    draw().catch(() => {
      if (!cancelled && !host.contains(canvas)) setError(true)
    })
    return () => {
      cancelled = true
      render?.cancel()
      text?.cancel()
      setLayer(undefined)
      host.replaceChildren()
      canvas.width = canvas.height = 0
    }
  }, [book, page, width, rotation, thumb, visible])

  useEffect(() => {
    if (!layer) return
    const target = paint(layer, hits ?? [], selected)
    if (target) locate?.(target)
  }, [layer, hits, selected, locate])
  return (
    <div className="image" data-pdf-page={thumb ? undefined : page}>
      <div ref={root} className="render" />
      {error && (
        <span className="render-error">{thumb ? '!' : 'Could not render page ' + page + '.'}</span>
      )}
    </div>
  )
}
