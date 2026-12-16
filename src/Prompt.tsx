import { useEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  FileText,
  Highlighter,
  ListFilter,
  LockKeyhole,
  PanelRightClose,
  Plus,
  ScanText,
  X,
  Columns2,
  Check,
  ChevronRight,
  Monitor,
} from 'lucide-react'
import type { Answer } from './agent/run'
import type { Evidence } from './agent/document'
import { Button } from './Controls'
import { ModelAnswer } from './ModelAnswer'

export type Turn = { id: number; request: string; answer: Answer }

export function Spark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
      <path d="M14.7 2c1.7 9.5 3.9 11.6 13 13.4.8.2.8 1.2 0 1.4-9.1 1.8-11.3 4-13 13.2-.2.9-1.3.9-1.5 0C11.5 20.8 9.4 18.6 1 16.8c-.9-.2-.9-1.2 0-1.4C9.4 13.6 11.5 11.5 13.2 2c.2-.8 1.3-.8 1.5 0Z" />
      <path d="M26 0c.8 4 1.8 5 5.7 5.9-3.9.9-4.9 2-5.7 6-.9-4-1.9-5.1-5.8-6C24.1 5 25.1 4 26 0Z" />
    </svg>
  )
}

function Suggestions({
  sample,
  ready,
  ask,
  total,
}: {
  sample: boolean
  ready: boolean
  ask: (request: string) => void
  total: number
}) {
  const options = [
    { label: 'Summarize this document', icon: FileText },
    sample
      ? {
          label: 'Find and highlight “ibex”',
          icon: Highlighter,
          request: 'Find “ibex” and open the second match',
        }
      : { label: 'Summarize this page', icon: ScanText },
    { label: 'Extract key figures', icon: ListFilter },
    ...(total > 1
      ? [{ label: sample ? 'Compare pages 3 and 5' : 'Compare pages 1 and 2', icon: Columns2 }]
      : []),
  ]
  return (
    <div className="start">
      <div className="emblem">
        <Spark size={32} />
      </div>
      <h2>Ask your PDF</h2>
      <p>Find passages, pull out key details, or get a summary with page references.</p>
      <div className="suggestions">
        {options.map(({ icon: Icon, label, request }) => (
          <button
            key={label}
            disabled={!ready}
            title={request ?? label}
            onClick={() => ask(request ?? label)}
          >
            <Icon size={17} />
            <span>{label}</span>
            <ArrowUpRight size={15} />
          </button>
        ))}
      </div>
    </div>
  )
}

function Response({ turn, cite }: { turn: Turn; cite: (e: Evidence) => void }) {
  const { request, answer } = turn
  return (
    <article>
      <div className="request">{request}</div>
      <div className="steps">
        <Check size={15} />
        {answer.steps.map((s, i) => (
          <span key={i}>
            {i > 0 && <ChevronRight size={12} />}
            {s}
          </span>
        ))}
      </div>
      <h3>{answer.title}</h3>
      {answer.evidence.map((e, i) => (
        <div className="evidence" key={i}>
          <p>{e.quote}</p>
          <button onClick={() => cite(e)}>
            <FileText size={13} />
            Page {e.page}
            <ArrowUpRight size={13} />
          </button>
        </div>
      ))}
      {answer.note && <p className="note">{answer.note}</p>}
      {answer.evidence.length > 0 && <ModelAnswer turn={turn} cite={cite} />}
    </article>
  )
}

type Props = {
  turns: Turn[]
  ask: (s: string) => void
  reset: () => void
  cite: (e: Evidence) => void
  close: () => void
  sample: boolean
  total: number
  progress: number
  compact: boolean
  open: boolean
  draft: string
  setDraft: (s: string) => void
  bridge: string
  incoming?: string
  dismiss: () => void
}

export function Prompt(p: Props) {
  const [info, setInfo] = useState(false)
  const bottom = useRef<HTMLDivElement>(null)
  const ready = p.total === p.progress
  useEffect(() => {
    if (p.open && p.turns.length) bottom.current?.scrollIntoView({ block: 'start' })
  }, [p.turns, p.open])
  useEffect(() => {
    if (!p.open) setInfo(false)
  }, [p.open])
  function send() {
    if (!ready || !p.draft.trim()) return
    p.ask(p.draft.trim())
    p.setDraft('')
    setInfo(false)
  }
  return (
    <aside aria-label="Dodaios Prompt" className="prompt" hidden={!p.open}>
      <div className="sidehead">
        <Spark size={21} />
        <h2>Dodaios Prompt</h2>
        <Button
          label="New chat"
          onClick={() => {
            p.reset()
            setInfo(false)
          }}
        >
          <Plus />
        </Button>
        <Button label="Close prompt" onClick={p.close}>
          {p.compact ? <X /> : <PanelRightClose />}
        </Button>
      </div>
      <div className="thread">
        {!p.turns.length ? (
          <Suggestions sample={p.sample} ready={ready} ask={p.ask} total={p.total} />
        ) : (
          <div aria-live="polite">
            {p.turns.map((t, i) => (
              <div ref={i === p.turns.length - 1 ? bottom : undefined} key={t.id}>
                <Response turn={t} cite={p.cite} />
              </div>
            ))}
          </div>
        )}
      </div>
      {p.incoming && (
        <div className="incoming" role="status">
          <strong>Request from Dodaios</strong>
          <p>{p.incoming}</p>
          <button onClick={p.dismiss}>Dismiss</button>
          <button
            disabled={!ready}
            onClick={() => {
              p.ask(p.incoming!)
              p.dismiss()
            }}
          >
            Run in reader
          </button>
        </div>
      )}
      <div className="compose">
        {info && (
          <div className="info">
            <Button label="Close details" onClick={() => setInfo(false)}>
              <X />
            </Button>
            <strong>On-device agent</strong>
            <p>
              English commands run locally. Keyword ranking selects original text. No language
              model, cloud uploads or OCR.
            </p>
            <p>Try “Find ‘water’, open the second match and summarize that page”.</p>
            <p>
              {p.bridge ||
                'To receive tasks from Dodaios, connect the optional MCP server described in the README.'}
            </p>
          </div>
        )}
        <div className="box">
          <textarea
            id="question"
            aria-label="Ask Dodaios Prompt"
            maxLength={1000}
            placeholder="Ask about this PDF…"
            rows={2}
            value={p.draft}
            onChange={(e) => p.setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                send()
              }
            }}
          />
          <div className="send">
            <button className="local" aria-expanded={info} onClick={() => setInfo(!info)}>
              <Monitor size={15} />
              Local agent
              <ChevronDown size={13} />
            </button>
            <Button label="Send prompt" disabled={!ready || !p.draft.trim()} onClick={send}>
              <ArrowUp />
            </Button>
          </div>
        </div>
        <div className="privacy">
          <LockKeyhole size={12} />
          {ready
            ? p.bridge || 'Your PDF stays on this device'
            : 'Indexing ' + p.progress + ' of ' + p.total + ' pages'}
        </div>
      </div>
    </aside>
  )
}
