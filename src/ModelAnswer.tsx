import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Check, Cloud, FileText, LockKeyhole } from 'lucide-react'
import type { Evidence } from './agent/document'
import type { Turn } from './Prompt'
import { excerptLimit, type Selection } from './agent/model-contract'
import { failure, generate, preview, type Synthesis } from './agent/providers'
import { ModelIcon } from './ModelPicker'

type Props = {
  turn: Turn
  cite: (e: Evidence) => void
  model?: Selection
  change: () => void
}

function PassageLink({ item, cite }: { item: Evidence; cite: Props['cite'] }) {
  return (
    <button onClick={() => cite(item)}>
      <FileText size={13} />
      Page {item.page}
      <ArrowUpRight size={13} />
    </button>
  )
}

function Review({
  turn,
  model,
  cite,
  change,
  finish,
}: Props & { model: Selection; finish: (a: Synthesis) => void }) {
  const passages = turn.answer.evidence
  const [checked, setChecked] = useState(() => passages.map(() => true))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  const selected = passages.filter((_, i) => checked[i])
  const data = preview(turn.request, selected)
  const cloud = model.provider === 'codex'
  useEffect(() => () => pending.current?.abort(), [])
  async function submit() {
    if (!selected.length || pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    try {
      const answer = await generate(model, data, selected, controller.signal)
      if (!controller.signal.aborted) finish(answer)
    } catch (e) {
      if (!controller.signal.aborted) setError(failure(model.provider, e))
    } finally {
      if (pending.current === controller) {
        pending.current = null
        setBusy(false)
      }
    }
  }
  return (
    <section className="review" aria-label="Review excerpts">
      <h3>
        {cloud ? <Cloud size={17} /> : <LockKeyhole size={16} />}
        {cloud ? 'Review before sending' : 'Generate on this device'}
      </h3>
      <p>
        {cloud
          ? 'Send the question above and checked excerpts with page numbers to OpenAI via Codex. Your ChatGPT plan limits apply.'
          : 'The question and checked excerpts with page numbers go to Ollama on this device. Nothing is sent to Codex.'}
      </p>
      {passages.map((e, i) => (
        <div className="evidence pick" key={i}>
          <input
            type="checkbox"
            aria-label={'Include excerpt ' + (i + 1) + ' from page ' + e.page}
            checked={checked[i]}
            disabled={busy}
            onChange={() => setChecked((c) => c.map((v, j) => (j === i ? !v : v)))}
          />
          <div>
            <p dir="auto">{e.quote.slice(0, excerptLimit)}</p>
            <PassageLink item={e} cite={cite} />
          </div>
        </div>
      ))}
      <div className="approval">
        <span className="model-name">
          <ModelIcon provider={model.provider} />
          {model.name}
        </span>
        {error && (
          <p role="alert">
            {error} <button onClick={change}>Choose model</button>
          </p>
        )}
        {busy ? (
          <div className="waiting">
            <span role="status">Waiting for {cloud ? 'Codex' : 'Ollama'}…</span>
            <button
              onClick={() => {
                pending.current?.abort()
                pending.current = null
                setBusy(false)
                setError('Request cancelled.')
              }}
            >
              Cancel
            </button>
          </div>
        ) : (
          <button className="action" disabled={!selected.length} onClick={submit}>
            {cloud ? 'Send to Codex once' : 'Generate locally'}
          </button>
        )}
      </div>
    </section>
  )
}

export function ModelAnswer({ turn, model, change, cite }: Props) {
  const [answer, setAnswer] = useState<Synthesis>()
  const anchor = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (answer) anchor.current?.closest('article')?.scrollIntoView({ block: 'start' })
  }, [answer])
  if (
    model &&
    (!answer || answer.model.id !== model.id || answer.model.provider !== model.provider)
  ) {
    return (
      <Review
        key={model.provider + ':' + model.id}
        turn={turn}
        model={model}
        cite={cite}
        change={change}
        finish={setAnswer}
      />
    )
  }
  return (
    <>
      {answer && (
        <div className="model-result" ref={anchor}>
          <span className="model-name">
            <ModelIcon provider={answer.model.provider} />
            {answer.model.name}
            {answer.sources.length > 0 && <Check size={14} />}
          </span>
          <p>{answer.text}</p>
          <div className="source-chips" aria-label="Model sources">
            {answer.sources.map((e, i) => (
              <PassageLink key={i} item={e} cite={cite} />
            ))}
          </div>
          <small>
            {answer.sources.length
              ? 'Model answer · Check the original passages'
              : 'No verified citation · Local matches follow'}
          </small>
        </div>
      )}
      <h3>{turn.answer.title}</h3>
      {turn.answer.evidence.map((e, i) => (
        <div className="evidence" key={i}>
          <p>{e.quote}</p>
          <PassageLink item={e} cite={cite} />
        </div>
      ))}
    </>
  )
}
