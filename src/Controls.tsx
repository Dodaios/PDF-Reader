import { useState, type ButtonHTMLAttributes } from 'react'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Maximize,
  RotateCw,
  Search,
  Bookmark,
  PanelLeft,
  X,
  ChevronUp,
} from 'lucide-react'
import type { Focus } from './agent/run'
import { hitLimit } from './agent/document'

export function Button({
  label,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" className="icon" aria-label={label} title={label} {...props}>
      {children}
    </button>
  )
}

export type Zoom = 'auto' | 'width' | 'page' | number

export function Toolbar(p: {
  page: number
  total: number
  jump: (page: number) => void
  scale: number
  setZoom: (zoom: Zoom) => void
  rotate: () => void
  showPages: boolean
  togglePages: () => void
  openSearch: () => void
  searching: boolean
  bookmark: () => void
  saved: boolean
}) {
  const [entry, setEntry] = useState<string>()
  function submit() {
    const n = Number(entry)
    if (Number.isInteger(n) && n >= 1 && n <= p.total) p.jump(n)
    setEntry(undefined)
  }
  return (
    <div className="toolbar" role="group" aria-label="Reader controls">
      <div>
        <Button label="Toggle pages" aria-pressed={p.showPages} onClick={p.togglePages}>
          <PanelLeft />
        </Button>
        <Button label="Find in PDF" aria-pressed={p.searching} onClick={p.openSearch}>
          <Search />
        </Button>
      </div>
      <div className="navigation">
        <Button label="Previous page" disabled={p.page === 1} onClick={() => p.jump(p.page - 1)}>
          <ChevronLeft />
        </Button>
        <input
          aria-label="Page number"
          inputMode="numeric"
          value={entry ?? p.page}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setEntry(e.target.value)}
          onBlur={submit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') setEntry(undefined)
          }}
        />
        <span className="outof">/</span>
        <span>{p.total}</span>
        <Button label="Next page" disabled={p.page === p.total} onClick={() => p.jump(p.page + 1)}>
          <ChevronRight />
        </Button>
        <span className="divider" />
        <Button
          label="Zoom out"
          disabled={p.scale <= 0.25}
          onClick={() => p.setZoom(Math.max(0.25, Math.ceil(p.scale * 4 - 1) / 4))}
        >
          <Minus />
        </Button>
        <label className="zoom">
          {Math.round(p.scale * 100)}%<ChevronDown size={13} />
          <select
            aria-label="Zoom"
            value=""
            onChange={(e) => p.setZoom(Number(e.target.value) || (e.target.value as Zoom))}
          >
            <option value="" disabled>
              Zoom
            </option>
            <option value="auto">Automatic</option>
            <option value="page">Fit page</option>
            <option value="width">Fit width</option>
            {[0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3].map((n) => (
              <option key={n} value={n}>
                {100 * n}%
              </option>
            ))}
          </select>
        </label>
        <Button
          label="Zoom in"
          disabled={p.scale >= 3}
          onClick={() => p.setZoom(Math.min(3, Math.floor(p.scale * 4 + 1) / 4))}
        >
          <Plus />
        </Button>
        <Button label="Fit page" className="icon fit" onClick={() => p.setZoom('page')}>
          <Maximize />
        </Button>
      </div>
      <div className="utilities">
        <Button label="Rotate clockwise" onClick={p.rotate}>
          <RotateCw />
        </Button>
        <Button
          label={p.saved ? 'Remove bookmark' : 'Bookmark page'}
          aria-pressed={p.saved}
          onClick={p.bookmark}
        >
          <Bookmark fill={p.saved ? 'currentColor' : 'none'} />
        </Button>
      </div>
    </div>
  )
}

export function MatchBar(p: {
  focus: Focus
  searching: boolean
  query: string
  change: (q: string) => void
  move: (delta: number) => void
  close: () => void
  ready: boolean
}) {
  const n = p.focus.hits.length
  if (!p.searching && !n) return null
  return (
    <div className="matchbar" role="search">
      {p.searching ? (
        <input
          autoFocus
          aria-label="Search text"
          maxLength={240}
          placeholder="Find in PDF"
          value={p.query}
          onChange={(e) => p.change(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') p.move(e.shiftKey ? -1 : 1)
          }}
        />
      ) : (
        <span>Highlights</span>
      )}
      <span role="status">
        {!p.ready
          ? 'Indexing…'
          : n
            ? p.focus.selected + 1 + ' of ' + n + (n === hitLimit ? '+' : '')
            : p.query
              ? 'No matches'
              : ''}
      </span>
      <Button label="Previous match" disabled={!n} onClick={() => p.move(-1)}>
        <ChevronUp />
      </Button>
      <Button label="Next match" disabled={!n} onClick={() => p.move(1)}>
        <ChevronDown />
      </Button>
      <Button label="Clear highlights" onClick={p.close}>
        <X />
      </Button>
    </div>
  )
}
