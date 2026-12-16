import { useEffect, useRef, useState } from 'react'
import { ArrowRight, FilePenLine, LockKeyhole, Cloud, X } from 'lucide-react'
import type { Book } from '../pdf'
import { Button } from '../Controls'
import type { Evidence } from '../agent/document'
import type { Selection } from '../agent/model-contract'
import { failure, proposeEdit } from '../agent/providers'
import { normalize, type EditIntent } from '../agent/edit'
import { prepare, type Candidate } from './candidate'
import './editor.css'

export type Editor = { book: Book; commit: (candidate: Candidate) => Promise<void> }

function Preview({
  candidate,
  commit,
  close,
}: {
  candidate: Candidate
  commit: Editor['commit']
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => dialog.current!.showModal(), [])
  return (
    <dialog
      ref={dialog}
      className="edit-preview"
      aria-label="Preview PDF edit"
      onCancel={(e) => {
        if (saving) e.preventDefault()
      }}
      onClose={close}
    >
      <div>
        <h2>Preview PDF edit</h2>
        <Button label="Close preview" disabled={saving} onClick={close}>
          <X />
        </Button>
      </div>
      <p>Page {candidate.page} · One replacement in a working copy</p>
      <section>
        <h3>Original</h3>
        <p>{candidate.original}</p>
        <img src={candidate.before} alt="Original PDF detail" />
      </section>
      <section className="replacement">
        <h3>Proposed</h3>
        <p>{candidate.replacement}</p>
        <img src={candidate.after} alt="Edited PDF detail" />
      </section>
      <p>
        {candidate.substitute ? 'A substitute font is used for the replacement. ' : ''}Check the
        spacing. Your original stays unchanged.
      </p>
      {error && <p role="alert">{error}</p>}
      <footer>
        <button disabled={saving} onClick={close}>
          Discard
        </button>
        <button
          className="action"
          disabled={saving}
          onClick={async () => {
            setSaving(true)
            try {
              await commit(candidate)
            } catch {
              setSaving(false)
              setError('Could not open the edited copy. The document is unchanged.')
            }
          }}
        >
          {saving ? 'Applying…' : 'Apply edit'}
        </button>
      </footer>
    </dialog>
  )
}

type Props = Editor & {
  intent: EditIntent
  request: string
  model?: Selection
  change: () => void
  cite: (item: Evidence) => void
}
export function EditRequest({ intent, request, model, change, book, commit, cite }: Props) {
  const [choice, choose] = useState<number | undefined>(intent.choose ? undefined : 0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [candidate, setCandidate] = useState<Candidate>()
  const [revision, setRevision] = useState<string>()
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  if (intent.message) return <p className="edit-help">{intent.message}</p>
  if (choice === undefined)
    return (
      <section className="targets">
        <h3>Which passage should change?</h3>
        <p>Choose one match. Nothing has been sent.</p>
        {intent.targets.map((target, i) => {
          const text = book.index.get(target.page)!.text
          return (
            <button
              key={i}
              onClick={() => {
                choose(i)
                cite(target)
              }}
            >
              <strong>
                Page {target.page} · Match {i + 1}
                <ArrowRight size={14} />
              </strong>
              <span>
                {text.slice(Math.max(0, target.start - 48), target.start)}
                <mark>{target.quote}</mark>
                {text.slice(target.end, target.end + 48)}
              </span>
            </button>
          )
        })}
      </section>
    )
  const target = intent.targets[choice]
  const cloud = model?.provider === 'codex'
  async function propose(revised?: string) {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setError('')
    let value = revised ?? intent.literal
    try {
      if (model && revised === undefined) {
        setBusy('Waiting for ' + (cloud ? 'Codex' : 'Ollama') + '…')
        try {
          value = await proposeEdit(model, request, target, controller.signal)
        } catch (e) {
          if (!controller.signal.aborted) setError(failure(model.provider, e))
          return
        }
      }
      if (!value || controller.signal.aborted) return
      if (
        revised === undefined &&
        intent.literal &&
        normalize(value) !== normalize(intent.literal)
      ) {
        setError(
          'The model changed your requested wording. No edit was applied. Try a more explicit replacement.',
        )
        return
      }
      setBusy('Checking the edited PDF…')
      const next = await prepare(book, target, value, controller.signal)
      if (!controller.signal.aborted) setCandidate(next)
    } catch (e) {
      if (!controller.signal.aborted) {
        const reason = e instanceof Error ? e.message : ''
        if (value && /too wide|large gap|too short|unchanged|cannot encode/i.test(reason))
          setRevision(value)
        setError(
          /^(Select |The |This |That |Use |Only |Signed |Encrypted |Tagged |No visible |Editing )/.test(
            reason,
          )
            ? reason
            : 'Unable to verify this PDF layout. Try a single horizontal text line.',
        )
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null
        setBusy('')
      }
    }
  }
  return (
    <section className="review edit-request" aria-label="Edit request">
      <h3>
        <FilePenLine size={17} />
        Review the passage
      </h3>
      <div className="evidence">
        <p>{target.quote}</p>
        <button onClick={() => cite(target)}>Page {target.page}</button>
        {intent.choose && (
          <button
            disabled={!!busy}
            onClick={() => {
              choose(undefined)
              setError('')
              setRevision(undefined)
            }}
          >
            Choose another
          </button>
        )}
      </div>
      {model ? (
        <p>
          {cloud ? <Cloud size={15} /> : <LockKeyhole size={15} />}{' '}
          {cloud
            ? 'Only the instruction above, this passage and its page number go to OpenAI via Codex. Your ChatGPT plan limits apply.'
            : 'Only the instruction above, this passage and its page number go to Ollama on this device.'}{' '}
          You approve the result separately.
        </p>
      ) : (
        <p>
          {intent.literal
            ? 'The local agent can replace this exact text without a model.'
            : 'Choose an Ollama or Codex model to propose the rewrite.'}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {revision !== undefined && !busy && (
        <div className="adjustment">
          <label>
            Adjust the replacement locally
            <textarea
              maxLength={600}
              rows={3}
              value={revision}
              onChange={(e) => setRevision(e.target.value)}
            />
          </label>
          <button disabled={!revision.trim()} onClick={() => propose(revision)}>
            Preview revised text
          </button>
        </div>
      )}
      {busy ? (
        <div className="waiting">
          <span role="status">{busy}</span>
          <button
            onClick={() => {
              pending.current?.abort()
              pending.current = null
              setBusy('')
            }}
          >
            Cancel
          </button>
        </div>
      ) : model || intent.literal ? (
        <button
          className="action"
          onClick={() => {
            setRevision(undefined)
            void propose()
          }}
        >
          {cloud ? 'Send to Codex once' : model ? 'Propose with Ollama' : 'Preview replacement'}
        </button>
      ) : (
        <button className="action" onClick={change}>
          Choose an editing model
        </button>
      )}
      {candidate && (
        <Preview candidate={candidate} commit={commit} close={() => setCandidate(undefined)} />
      )}
    </section>
  )
}
