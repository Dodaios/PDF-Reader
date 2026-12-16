import { useEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  FileText,
  FilePenLine,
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
} from 'lucide-react'
import type { Answer } from './agent/run'
import type { Evidence } from './agent/document'
import { Button } from './Controls'
import { ModelAnswer } from './ModelAnswer'
import { ModelIcon, ModelPicker } from './ModelPicker'
import type { Selection } from './agent/model-contract'
import './models.css'
import type { EditIntent } from './agent/edit'
import { EditRequest, type Editor } from './editor/EditRequest'

export type Turn = { id: number; request: string; answer: Answer; edit?: EditIntent }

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
  edit,
}: {
  sample: boolean
  ready: boolean
  ask: (request: string) => void
  total: number
  edit: () => void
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
      <p>Ask a question, compare pages or select text in the PDF to rewrite it.</p>
      <div className="suggestions">
        <button disabled={!ready} onClick={edit}>
          <FilePenLine size={17} />
          <span>Edit a passage</span>
          <ArrowUpRight size={15} />
        </button>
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

function Response({
  turn,
  cite,
  model,
  change,
  editor,
}: {
  turn: Turn
  cite: (e: Evidence) => void
  model?: Selection
  change: () => void
  editor?: Editor
}) {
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
      {turn.edit ? (
        editor ? (
          <EditRequest
            key={model?.provider + ':' + model?.id}
            {...editor}
            request={request}
            intent={turn.edit}
            model={model}
            change={change}
            cite={cite}
          />
        ) : (
          <p className="note">Edit request closed.</p>
        )
      ) : answer.evidence.length > 0 ? (
        <ModelAnswer turn={turn} cite={cite} model={model} change={change} />
      ) : (
        <h3>{answer.title}</h3>
      )}
      {answer.note && <p className="note">{answer.note}</p>}
    </article>
  )
}

type Props = {
  editor: Editor
  selection?: Evidence | string
  clearSelection: () => void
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
  const [model, setModel] = useState<Selection>()
  const bottom = useRef<HTMLDivElement>(null)
  const ready = p.total === p.progress
  useEffect(() => {
    if (p.open && p.turns.length) bottom.current?.scrollIntoView({ block: 'start' })
  }, [p.turns, p.open, model])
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
          <Suggestions
            sample={p.sample}
            ready={ready}
            ask={p.ask}
            total={p.total}
            edit={() => {
              if (!p.draft)
                p.setDraft(
                  p.selection
                    ? 'Rewrite the selected text more clearly'
                    : p.sample
                      ? 'Replace “12 monitoring stations” with “15 monitoring stations” on page 2'
                      : 'Replace “old text” with “new text”',
                )
              document.getElementById('question')?.focus()
            }}
          />
        ) : (
          <div aria-live="polite">
            {p.turns.map((t, i) => (
              <div ref={i === p.turns.length - 1 ? bottom : undefined} key={t.id}>
                <Response
                  turn={t}
                  cite={p.cite}
                  model={i === p.turns.length - 1 ? model : undefined}
                  editor={i === p.turns.length - 1 ? p.editor : undefined}
                  change={() => setInfo(true)}
                />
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
          <ModelPicker
            current={model}
            choose={(next) => {
              setModel(next)
              setInfo(false)
            }}
            close={() => setInfo(false)}
          />
        )}
        <div className="box">
          {p.selection && (
            <div className="selection-note">
              <span>
                {typeof p.selection === 'string'
                  ? p.selection
                  : 'Page ' + p.selection.page + ' · ' + p.selection.quote}
              </span>
              <Button label="Clear selection" onClick={p.clearSelection}>
                <X />
              </Button>
            </div>
          )}
          <textarea
            id="question"
            aria-label="Ask Dodaios Prompt"
            maxLength={1000}
            placeholder={p.selection ? 'Ask about or edit this text…' : 'Ask or edit this PDF…'}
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
            <button
              className="local"
              aria-label="Choose model"
              title={model?.name ?? 'Choose model'}
              aria-haspopup="dialog"
              aria-expanded={info}
              onClick={() => setInfo(!info)}
            >
              <ModelIcon provider={model?.provider} />
              <span>{model?.name ?? 'Local agent'}</span>
              <ChevronDown size={13} />
            </button>
            <Button label="Send prompt" disabled={!ready || !p.draft.trim()} onClick={send}>
              <ArrowUp />
            </Button>
          </div>
        </div>
        <div className="privacy">
          {model?.provider === 'codex' ? <ModelIcon provider="codex" /> : <LockKeyhole size={12} />}
          {ready
            ? model?.provider === 'codex'
              ? 'Codex · Review before sending'
              : model?.provider === 'ollama'
                ? 'Ollama · On this device'
                : p.bridge || 'Your PDF stays on this device'
            : 'Indexing ' + p.progress + ' of ' + p.total + ' pages'}
        </div>
      </div>
    </aside>
  )
}
