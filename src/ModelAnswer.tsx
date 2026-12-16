import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Cpu, X } from 'lucide-react'
import { listModels, synthesize, type Synthesis } from './agent/ollama'
import type { Evidence } from './agent/document'
import type { Turn } from './Prompt'
import { Button } from './Controls'

export function ModelAnswer({ turn, cite }: { turn: Turn; cite: (item: Evidence) => void }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [models, setModels] = useState<string[]>([])
  const [choice, setChoice] = useState('')
  const [error, setError] = useState('')
  const [answer, setAnswer] = useState<Synthesis>()
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  if (location.hostname !== '127.0.0.1') return null

  async function submit() {
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    try {
      if (!choice) {
        const options = await listModels(controller.signal)
        if (!options.length) setError('No local GGUF models found.')
        setModels(options)
        setChoice(options[0] ?? '')
      } else {
        const value = await synthesize(
          choice,
          turn.request,
          turn.answer.evidence,
          controller.signal,
        )
        if (!controller.signal.aborted) setAnswer(value)
      }
    } catch {
      if (!controller.signal.aborted)
        setError(
          choice
            ? 'No verified model response. Check your model and use the original passages above.'
            : 'Cannot reach Ollama on port 11434.',
        )
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  if (answer)
    return (
      <div className="model">
        <strong>Model answer · Check against the PDF</strong>
        <p>{answer.text}</p>
        {answer.sources.map((e, i) => (
          <button key={i} onClick={() => cite(e)}>
            Page {e.page}
            <ArrowUpRight size={13} />
          </button>
        ))}
      </div>
    )
  if (!open)
    return (
      <button className="local" onClick={() => setOpen(true)}>
        <Cpu size={15} />
        Answer with Ollama
      </button>
    )
  return (
    <div className="model">
      <Button
        label="Cancel model answer"
        onClick={() => {
          pending.current?.abort()
          setBusy(false)
          setOpen(false)
        }}
      >
        <X />
      </Button>
      <strong>Optional local answer</strong>
      <p>
        Use a trusted Ollama server at 127.0.0.1. Generating sends this question and its cited
        passages to the selected model once.
      </p>
      {!!models.length && (
        <select
          aria-label="Local model"
          disabled={busy}
          value={choice}
          onChange={(e) => setChoice(e.target.value)}
        >
          {models.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      )}
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} onClick={submit}>
        {busy ? 'Waiting for Ollama…' : choice ? 'Generate answer' : 'List local models'}
      </button>
    </div>
  )
}
