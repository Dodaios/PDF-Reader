import { useState, useEffect, useRef, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
  Check,
  ChevronDown,
  Download,
  Ellipsis,
  FileText,
  FolderOpen,
  Keyboard,
  X,
  Bookmark,
  RotateCw,
  ShieldCheck,
} from 'lucide-react'
import { indexBook, download, openBook, type Book } from './pdf'
import { find, type Evidence } from './agent/document'
import { run, empty, type Focus } from './agent/run'
import { Button, MatchBar, Toolbar, type Zoom } from './Controls'
import { Pages, Viewport } from './Viewport'
import { Prompt, Spark, type Turn } from './Prompt'
import './styles.css'

function useBreakpoint(query: string) {
  const [yes, set] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const mq = matchMedia(query)
    const update = () => set(mq.matches)
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [query])
  return yes
}

function Shortcuts({ close }: { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current!.showModal(), [])
  return (
    <dialog aria-label="Keyboard shortcuts" ref={ref} onClose={close}>
      <div>
        <h2>Keyboard shortcuts</h2>
        <Button label="Close shortcuts" onClick={close}>
          <X />
        </Button>
      </div>
      {Object.entries({
        'Open PDF': 'Ctrl / ⌘ O',
        'Find in PDF': 'Ctrl / ⌘ F',
        'Focus prompt': 'Ctrl / ⌘ K',
        'Previous or next page': '←  /  →',
        'First or last page': 'Home / End',
        'Zoom out or in': '−  /  +',
        'Automatic zoom': '0',
        'Rotate clockwise': 'R',
        'Toggle bookmark': 'B',
        'Next match': 'Enter in search',
        'Previous match': 'Shift + Enter',
        'Close or clear': 'Esc',
      }).map(([label, key]) => (
        <div key={label}>
          {label}
          <kbd>{key}</kbd>
        </div>
      ))}
    </dialog>
  )
}

function Reader({ book, choose, reset }: { book: Book; choose: () => void; reset: () => void }) {
  const total = book.pdf.numPages
  const [progress, setProgress] = useState(0)
  const [page, setPage] = useState(1)
  const [seek, setSeek] = useState({ page: 1 })
  const [focus, setFocus] = useState<Focus>(empty)
  const [turns, setTurns] = useState<Turn[]>([])
  const sequence = useRef(0)
  const [draft, setDraft] = useState('')
  const [scale, setScale] = useState(1)
  const [zoom, setZoom] = useState<Zoom>('auto')
  const [rotation, setRotation] = useState(0)
  const [bookmarks, setBookmarks] = useState(new Set<number>())
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')
  const [menu, setMenu] = useState(false)
  const [help, setHelp] = useState(false)
  const compact = useBreakpoint('(max-width: 899px)')
  const narrow = useBreakpoint('(max-width: 1100px)')
  const [prompt, setPrompt] = useState(!compact)
  const [pages, setPages] = useState(!narrow)
  const [requests, setRequests] = useState<string[]>([])
  const [bridge, setBridge] = useState('')
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    void indexBook(book, controller.signal, setProgress)
    return () => {
      controller.abort()
      book.destroy()
    }
  }, [book])
  useEffect(() => setPages(!narrow), [narrow])
  useEffect(() => setPrompt(!compact), [compact])
  useEffect(() => {
    if (location.hostname !== '127.0.0.1' || location.hash !== '#dodaios') return
    const stream = new EventSource('/dodaios/requests')
    stream.onopen = () => setBridge('Dodaios connected · PDF stays here')
    stream.onerror = () => setBridge('Dodaios disconnected · Local only')
    stream.onmessage = (event) => {
      const task: unknown = JSON.parse(event.data)
      if (typeof task === 'string' && task.length <= 1000) {
        setRequests((queue) => (queue.length < 10 ? [...queue, task] : queue))
        setPrompt(true)
      }
    }
    return () => stream.close()
  }, [])
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])
  const rotate = () => setRotation((r) => (r + 90) % 360)
  function jump(n: number) {
    if (n < 1 || n > total) return
    setPage(n)
    setSeek({ page: n })
    if (narrow) setPages(false)
  }
  function bookmark() {
    const next = new Set(bookmarks)
    if (next.has(page)) next.delete(page)
    else next.add(page)
    setBookmarks(next)
  }
  function clear() {
    setSearching(false)
    setFocus(empty)
    setQuery('')
  }
  function startSearch() {
    if (!searching) {
      clear()
      setSearching(true)
    }
    if (compact) setPrompt(false)
    if (narrow) setPages(false)
    requestAnimationFrame(() =>
      document.querySelector<HTMLInputElement>('.matchbar input')?.select(),
    )
  }
  function openPrompt() {
    if (narrow) setPages(false)
    setPrompt(true)
    requestAnimationFrame(() => document.getElementById('question')?.focus())
  }
  function ask(request: string) {
    const result = run(request, book.index, page, focus)
    const turn = { id: ++sequence.current, request, answer: result.answer }
    setTurns((prev) => [...prev.slice(-29), turn])
    setSearching(false)
    setQuery('')
    setFocus(result.focus)
    if (
      result.focus !== focus ||
      result.page !== page ||
      result.answer.steps.some((s) => s.startsWith('Opened'))
    )
      jump(result.page)
  }
  function cite(e: Evidence) {
    const index = focus.hits.findIndex(
      (h) => h.page === e.page && h.start === e.start && h.end === e.end,
    )
    clear()
    setFocus(index < 0 ? { hits: [e], selected: 0 } : { ...focus, selected: index })
    jump(e.page)
    if (compact) setPrompt(false)
  }
  function search(q: string) {
    setQuery(q)
    const hits = find(book.index, q)
    setFocus({ hits, selected: 0 })
    if (hits.length) jump(hits[0].page)
  }
  useEffect(() => {
    if (searching && query && progress === total) search(query)
    // Only re-run a pending search when indexing finishes.
  }, [progress, total])
  function move(delta: number) {
    const n = focus.hits.length
    if (!n) return
    const selected = (focus.selected + delta + n) % n
    setFocus({ ...focus, selected })
    jump(focus.hits[selected].page)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        help ||
        e.altKey ||
        e.isComposing ||
        (e.target instanceof HTMLElement && e.target.closest('dialog'))
      )
        return
      const k = e.key.toLowerCase()
      if (e.metaKey || e.ctrlKey) {
        if (!['o', 'f', 'k'].includes(k)) return
        e.preventDefault()
        if (k === 'o') choose()
        if (k === 'f') startSearch()
        if (k === 'k') openPrompt()
        return
      }
      if (k === 'escape') {
        if (menu) setMenu(false)
        else if (compact && prompt) setPrompt(false)
        else if (narrow && pages) setPages(false)
        else if (searching || focus.hits.length) clear()
        else if (e.target instanceof HTMLElement) e.target.blur()
        return
      }
      if (e.target instanceof HTMLElement && e.target.matches('input, textarea, select')) return
      const actions: Record<string, () => void> = {
        arrowleft: () => jump(page - 1),
        arrowright: () => jump(page + 1),
        pageup: () => jump(page - 1),
        pagedown: () => jump(page + 1),
        home: () => jump(1),
        end: () => jump(total),
        r: rotate,
        b: bookmark,
        '?': () => setHelp(true),
        '+': () => setZoom(Math.min(3, scale + 0.25)),
        '-': () => setZoom(Math.max(0.25, scale - 0.25)),
        '0': () => setZoom('auto'),
      }
      if (Object.hasOwn(actions, k)) {
        e.preventDefault()
        actions[k]()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const menuItem = (icon: ReactNode, label: string, action: () => void) => (
    <button
      onClick={() => {
        setMenu(false)
        action()
      }}
    >
      {icon}
      {label}
    </button>
  )
  return (
    <>
      <header>
        <div className="brand">
          <img src="/reader.svg" alt="" width="31" height="31" />
          <h1>PDF Reader</h1>
        </div>
        <span className="divider" />
        <div className="filename">
          <FileText size={17} />
          <span title={book.file.name}>{book.file.name}</span>
          {book.sample && <small>Sample</small>}
        </div>
        <div className="actions">
          <button className="open" onClick={choose} aria-label="Open PDF">
            <FolderOpen size={17} />
            <span>Open PDF</span>
          </button>
          <Button
            label="Download original PDF"
            className="icon download"
            onClick={() => download(book.file)}
          >
            <Download />
          </Button>
          <div className="options" ref={menuRef}>
            <Button label="More options" aria-expanded={menu} onClick={() => setMenu(!menu)}>
              <Ellipsis />
            </Button>
            {menu && (
              <div className="menu">
                {menuItem(<Download />, 'Download original PDF', () => download(book.file))}
                {menuItem(<RotateCw />, 'Rotate clockwise', rotate)}
                {menuItem(
                  <Bookmark />,
                  bookmarks.has(page) ? 'Remove bookmark' : 'Bookmark page',
                  bookmark,
                )}
                {menuItem(<Keyboard />, 'Keyboard shortcuts', () => setHelp(true))}
                {menuItem(<BookOpen />, 'Open sample PDF', reset)}
                <p>
                  <ShieldCheck />
                  Files stay local. You choose excerpts.
                </p>
              </div>
            )}
          </div>
          {!prompt && !compact && (
            <button className="reopen" onClick={openPrompt}>
              <Spark />
              Dodaios Prompt
            </button>
          )}
        </div>
      </header>
      <div className="workspace">
        {narrow && pages && (
          <button className="veil" aria-label="Dismiss pages" onClick={() => setPages(false)} />
        )}
        {pages && (
          <Pages
            book={book}
            page={page}
            bookmarks={bookmarks}
            jump={jump}
            close={() => setPages(false)}
          />
        )}
        <main inert={(compact && prompt) || (narrow && pages)}>
          <Toolbar
            page={page}
            total={total}
            jump={jump}
            scale={scale}
            setZoom={setZoom}
            rotate={rotate}
            showPages={pages}
            togglePages={() => setPages(!pages)}
            searching={searching}
            openSearch={() => (searching ? clear() : startSearch())}
            bookmark={bookmark}
            saved={bookmarks.has(page)}
          />
          <MatchBar
            focus={focus}
            searching={searching}
            query={query}
            change={search}
            move={move}
            close={clear}
            ready={progress === total}
          />
          <Viewport
            book={book}
            page={page}
            progress={progress}
            onPage={setPage}
            seek={seek}
            focus={focus}
            zoom={zoom}
            rotation={rotation}
            onScale={setScale}
          />
          {compact && (
            <button className="mobile-prompt" onClick={openPrompt}>
              <Spark size={18} />
              Dodaios Prompt
              <ChevronDown size={16} />
            </button>
          )}
        </main>
        <Prompt
          open={prompt}
          compact={compact}
          turns={turns}
          ask={ask}
          draft={draft}
          setDraft={setDraft}
          reset={() => {
            clear()
            setTurns([])
            setDraft('')
          }}
          cite={cite}
          close={() => setPrompt(false)}
          sample={book.sample}
          total={total}
          progress={progress}
          bridge={bridge}
          incoming={requests[0]}
          dismiss={() => setRequests((q) => q.slice(1))}
        />
      </div>
      {progress < total && <progress aria-label="Indexing PDF" max={total} value={progress} />}
      {help && <Shortcuts close={() => setHelp(false)} />}
    </>
  )
}

function App() {
  const input = useRef<HTMLInputElement>(null)
  const pending = useRef<AbortController | null>(null)
  const [document, setDocument] = useState<{ book: Book; key: number }>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [over, setOver] = useState(false)
  const choose = () => input.current?.click()
  async function load(file?: File) {
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setLoading(true)
    setError('')
    try {
      const book = await openBook(file, controller.signal)
      if (controller.signal.aborted) {
        book.destroy()
        return
      }
      setDocument((prev) => ({ book, key: (prev?.key ?? 0) + 1 }))
    } catch (e) {
      if (!controller.signal.aborted)
        setError(e instanceof Error ? e.message : 'Unable to open this file.')
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }
  useEffect(() => {
    void load()
    return () => pending.current?.abort()
  }, [])
  return (
    <div
      className="app"
      onDragOver={(e) => {
        e.preventDefault()
        if (e.dataTransfer.types.includes('Files')) setOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        if (e.dataTransfer.files[0]) void load(e.dataTransfer.files[0])
      }}
    >
      <input
        ref={input}
        hidden
        type="file"
        aria-label="Choose a PDF"
        accept="application/pdf,.pdf"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void load(file)
        }}
      />
      {document ? (
        <Reader key={document.key} book={document.book} choose={choose} reset={() => void load()} />
      ) : (
        <div className="splash">
          <img src="/reader.svg" alt="" width="48" />
          <h1>PDF Reader</h1>
          <button className="open" onClick={choose}>
            <FolderOpen />
            Open PDF
          </button>
        </div>
      )}
      {loading && (
        <div className="toast" role="status">
          Opening PDF…
        </div>
      )}
      {error && (
        <div className="toast" role="alert">
          {error}
          <Button label="Dismiss error" onClick={() => setError('')}>
            <X />
          </Button>
        </div>
      )}
      {over && (
        <div className="drop">
          <Check />
          Drop a PDF to open it
        </div>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .register('/sw.js')
    .catch(() => console.warn('Offline mode is unavailable.'))
}
