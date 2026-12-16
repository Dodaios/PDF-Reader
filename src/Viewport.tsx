import { memo, useCallback, useMemo, useRef, useLayoutEffect, useState, useEffect } from 'react'
import type { Book } from './pdf'
import type { Focus } from './agent/run'
import type { Hit } from './agent/document'
import { Bookmark, LayoutGrid, X } from 'lucide-react'
import { Page } from './Page'
import { Button, type Zoom } from './Controls'

const Sheet = memo(Page)

export function Viewport({
  book,
  progress,
  page,
  onPage,
  seek,
  focus,
  zoom,
  rotation,
  onScale,
}: {
  book: Book
  progress: number
  page: number
  onPage: (page: number) => void
  seek: { page: number }
  focus: Focus
  zoom: Zoom
  rotation: number
  onScale: (n: number) => void
}) {
  const view = useRef<HTMLDivElement>(null)
  const [bounds, setBounds] = useState({ width: 0, height: 0 })
  const cursor = useRef(page)
  cursor.current = page
  const hits = useMemo(() => {
    const map = new Map<number, Hit[]>()
    for (const h of focus.hits) {
      if (!map.has(h.page)) map.set(h.page, [])
      map.get(h.page)!.push(h)
    }
    return map
  }, [focus.hits])
  const active = focus.hits[focus.selected]
  const lastLocated = useRef<typeof seek | undefined>(undefined)
  const locate = useCallback(
    (target: HTMLElement) => {
      if (lastLocated.current === seek) return
      lastLocated.current = seek
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    },
    [seek],
  )
  useLayoutEffect(() => {
    const el = view.current!
    const observer = new ResizeObserver(() =>
      setBounds({ width: el.clientWidth, height: el.clientHeight }),
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const pad = bounds.width < 540 ? 12 : 26
  const layout = useMemo(() => {
    let top = 0
    return book.sizes.map((size, i) => {
      const [w, h] = rotation % 180 ? [size.height, size.width] : [size.width, size.height]
      const fitWidth = Math.max(1, bounds.width - pad * 2) / w
      const fitHeight = Math.max(1, bounds.height - pad * 2) / h
      const scale =
        typeof zoom === 'number'
          ? zoom
          : zoom === 'width'
            ? fitWidth
            : zoom === 'page'
              ? Math.min(fitWidth, fitHeight)
              : Math.min(fitWidth, Math.max(1, Math.min(fitHeight, 1.25)))
      const width = Math.min(w * scale, 5000, (10000 * w) / h)
      const height = (h * width) / w
      const sheet = { page: i + 1, width, height, scale: width / w, top }
      top += height + pad
      return sheet
    })
  }, [book, bounds, pad, zoom, rotation, progress])
  const scale = layout[page - 1].scale
  useLayoutEffect(() => onScale(scale), [scale, onScale])

  const last = useRef({ layout, seek })
  useLayoutEffect(() => {
    const el = view.current!
    const prev = last.current
    last.current = { layout, seek }
    if (!bounds.width) return
    if (prev.seek !== seek) {
      el.scrollTop = layout[seek.page - 1].top
    } else {
      const was = prev.layout[cursor.current - 1]
      const now = layout[cursor.current - 1]
      const offset = (el.scrollTop - was.top) / was.height
      el.scrollTop = now.top + Math.max(0, offset) * now.height
    }
  }, [seek, layout, bounds])
  function scrolled() {
    const el = view.current!
    const current = layout[cursor.current - 1]
    // At small zoom levels several whole pages may fit at the bottom.
    // Keep an explicit destination while it is completely visible there.
    if (el.scrollHeight - el.scrollTop <= el.clientHeight + 1 && current.top >= el.scrollTop - 1)
      return
    const y = el.scrollTop + Math.min(el.clientHeight * 0.3, current.height * 0.4, 180)
    let low = 0,
      high = layout.length
    while (low + 1 < high) {
      const mid = Math.floor((low + high) / 2)
      if (layout[mid].top <= y) low = mid
      else high = mid
    }
    if (cursor.current !== low + 1) onPage(low + 1)
  }

  return (
    <div
      className="viewport"
      ref={view}
      data-scroll=""
      role="region"
      aria-label="PDF pages"
      tabIndex={0}
      onScroll={scrolled}
    >
      {!!bounds.width && (
        <div className="sheets" style={{ padding: pad, gap: pad }}>
          {layout.map((s) => (
            <section
              key={s.page}
              aria-label={'Page ' + s.page}
              className="sheet"
              style={{ width: s.width, height: s.height }}
            >
              <Sheet
                book={book}
                page={s.page}
                width={s.width}
                rotation={rotation}
                hits={hits.get(s.page)}
                selected={active?.page === s.page ? active : undefined}
                locate={seek.page === s.page ? locate : undefined}
              />
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

export function Pages({
  book,
  page,
  bookmarks,
  jump,
  close,
}: {
  book: Book
  page: number
  bookmarks: Set<number>
  jump: (n: number) => void
  close: () => void
}) {
  const [saved, setSaved] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    list.current?.querySelector('[aria-current=page]')?.scrollIntoView({ block: 'nearest' })
  }, [page, saved])
  return (
    <aside className="pages" aria-label="Page sidebar">
      <div className="sidehead">
        <Button label="All pages" aria-pressed={!saved} onClick={() => setSaved(false)}>
          <LayoutGrid />
        </Button>
        <Button label="Bookmarks" aria-pressed={saved} onClick={() => setSaved(true)}>
          <Bookmark />
        </Button>
        <Button label="Close pages" className="icon close-pages" onClick={close}>
          <X />
        </Button>
      </div>
      <div data-scroll="" className="thumbs" ref={list}>
        {saved && !bookmarks.size && (
          <p>Use the bookmark button to save a page for this session.</p>
        )}
        {book.sizes.map(({ width, height }, i) => {
          const n = i + 1
          if (saved && !bookmarks.has(n)) return null
          return (
            <button
              key={n}
              aria-label={'View page ' + n}
              aria-current={page === n ? 'page' : undefined}
              onClick={() => jump(n)}
            >
              <span className="thumb" style={{ aspectRatio: width + '/' + height }}>
                <Sheet thumb book={book} page={n} width={98} rotation={0} />
                {bookmarks.has(n) && <Bookmark className="flag" size={18} fill="currentColor" />}
              </span>
              <span>{n}</span>
            </button>
          )
        })}
      </div>
    </aside>
  )
}
