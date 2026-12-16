import { useEffect, useRef, useState } from 'react'
import { Check, Cloud, HardDrive, Monitor, RefreshCw, X } from 'lucide-react'
import { Button } from './Controls'
import type { ModelInfo, Selection } from './agent/model-contract'
import { catalog, failure, loopback, type Provider } from './agent/providers'

export function ModelIcon({ provider }: { provider?: Provider }) {
  if (provider === 'codex') return <Cloud size={16} />
  if (provider === 'ollama') return <HardDrive size={16} />
  return <Monitor size={16} />
}

type Props = {
  current?: Selection
  choose: (model?: Selection) => void
  close: () => void
}

export function ModelPicker({ current, choose, close }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [provider, setProvider] = useState<Provider | undefined>(current?.provider)
  const [refresh, setRefresh] = useState(0)
  const [models, setModels] = useState<ModelInfo[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(!!provider)
  useEffect(() => {
    ref.current!.showModal()
  }, [])
  useEffect(() => {
    if (!provider) return
    const controller = new AbortController()
    setBusy(true)
    setModels([])
    setError('')
    catalog(provider, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setModels(result)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(failure(provider, e))
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false)
      })
    return () => controller.abort()
  }, [provider, refresh])
  const local = provider === 'ollama'
  const name = local ? 'Ollama' : 'Codex'
  return (
    <dialog className="picker" ref={ref} aria-label="Choose a model" onClose={close}>
      <div className="picker-head">
        <h2>Choose a model</h2>
        <Button label="Close model picker" onClick={close}>
          <X />
        </Button>
      </div>
      <div className="provider-list" role="group" aria-label="Answer provider">
        {([undefined, 'ollama', 'codex'] as const).map((item) => (
          <button
            key={item ?? 'reader'}
            aria-pressed={provider === item}
            onClick={() => {
              if (item !== provider) {
                setModels([])
                setError('')
                setBusy(!!item)
                setProvider(item)
              }
            }}
          >
            <ModelIcon provider={item} />
            {item === 'codex' ? 'Codex' : item === 'ollama' ? 'Ollama' : 'Reader'}
          </button>
        ))}
      </div>
      {!provider ? (
        <section>
          <h3>Local agent</h3>
          <p>
            Search, navigate and extract cited passages in this tab. Works offline without a model
            or sign-in.
          </p>
          <p>
            Choose Ollama to write answers on this computer, or Codex to use your ChatGPT
            subscription. Selecting a provider checks its connection without sharing any PDF text.
          </p>
          <button className="action" onClick={() => choose()}>
            Use local agent
          </button>
        </section>
      ) : (
        <section>
          <h3>{local ? 'Ollama on this device' : 'Codex with ChatGPT'}</h3>
          <p>
            {local
              ? 'Only installed local models. Your question and selected excerpts go to Ollama on this computer.'
              : 'Review each question and its excerpts before sending them to OpenAI. Uses your ChatGPT plan allowance. API keys are disabled.'}
          </p>
          <div className="connection">
            <span role="status" data-state={busy ? 'checking' : error ? 'error' : 'ready'}>
              {busy
                ? 'Checking ' + name + '…'
                : error
                  ? 'Unavailable'
                  : local
                    ? 'Ollama connected'
                    : 'ChatGPT connected'}
            </span>
            <Button label="Refresh models" disabled={busy} onClick={() => setRefresh((r) => r + 1)}>
              <RefreshCw />
            </Button>
          </div>
          {error && <p role="alert">{error}</p>}
          <div className="model-list">
            {models.map((m) => (
              <button
                key={m.id}
                onClick={() => choose({ ...m, provider })}
                aria-pressed={current?.provider === provider && current.id === m.id}
              >
                <ModelIcon provider={provider} />
                <span data-model={m.id} title={m.id}>
                  {m.name}
                </span>
                {current?.provider === provider && current.id === m.id && <Check size={16} />}
              </button>
            ))}
          </div>
          <details open={!!error}>
            <summary>Set up {name}</summary>
            {!loopback && <p>Open the loopback reader on the same computer.</p>}
            {local ? (
              <p>
                Install Ollama, start its local server and download a chat model that fits your
                memory. Check <code>ollama list</code> and refresh here. Use local-only mode and a
                trusted server on port 11434.
              </p>
            ) : (
              <p>
                Install the official Codex CLI. Run <code>codex login</code> and choose ChatGPT, or
                use <code>codex login --device-auth</code> if enabled. Check{' '}
                <code>codex login status</code>, start the reader with <code>npm start</code> and
                refresh here. Keep credentials in Codex.
              </p>
            )}
          </details>
        </section>
      )}
    </dialog>
  )
}
