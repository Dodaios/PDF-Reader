import type { Evidence } from './document'
import {
  checkedAnswer,
  checkedEdit,
  grounded,
  excerptLimit,
  type ModelInfo,
  type Submission,
  type Selection,
} from './model-contract'
import { listModels, ollama, ollamaEdit } from './ollama'

export type Provider = Selection['provider']
export type Synthesis = { model: Selection; text: string; sources: Evidence[] }

export const loopback = ['localhost', '127.0.0.1'].includes(location.hostname)

async function subscription(endpoint: 'models' | 'answer', signal: AbortSignal, body: object) {
  const res = await fetch('/api/codex/' + endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-PDF-Reader': 'prompt' },
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([signal, AbortSignal.timeout(endpoint === 'models' ? 30000 : 130000)]),
    body: JSON.stringify(body),
  })
  if (!res.headers.get('content-type')?.includes('application/json')) throw Error('host')
  const value = await res.json()
  if (!res.ok) throw Error(value.error || 'cli')
  return value
}

export async function catalog(provider: Provider, signal: AbortSignal): Promise<ModelInfo[]> {
  if (!loopback) throw Error('host')
  if (provider === 'ollama') return listModels(signal)
  const { models } = await subscription('models', signal, {})
  if (!Array.isArray(models) || !models.length) throw Error('empty')
  return models
}

// Build the preview and the actual request from the very same strings.
// File metadata, prior turns and offsets stay here.
export function preview(question: string, selected: Evidence[]): Submission {
  return {
    question,
    excerpts: selected.map((e, id) => ({ id, page: e.page, text: e.quote.slice(0, excerptLimit) })),
  }
}

export async function generate(
  model: Selection,
  data: Submission,
  selected: Evidence[],
  signal: AbortSignal,
): Promise<Synthesis> {
  if (!loopback) throw Error('host')
  const result =
    model.provider === 'ollama'
      ? await ollama(model.id, data, signal)
      : checkedAnswer(
          await subscription('answer', signal, { confirm: true, model: model.id, ...data }),
          selected.length,
        )
  const verified = grounded(result, data.excerpts)
  return { model, text: verified.answer, sources: verified.sources.map((i) => selected[i]) }
}

export async function proposeEdit(
  model: Selection,
  request: string,
  target: Evidence,
  signal: AbortSignal,
) {
  if (!loopback) throw Error('host')
  if (target.quote.length > excerptLimit) throw Error('invalid_edit')
  const data = preview(request, [target])
  const result =
    model.provider === 'ollama'
      ? await ollamaEdit(model.id, data, signal)
      : checkedEdit(
          await subscription('answer', signal, {
            confirm: true,
            model: model.id,
            mode: 'edit',
            ...data,
          }),
        )
  return result.replacement
}

export function failure(provider: Provider, error: unknown) {
  const local = provider === 'ollama'
  const code = error instanceof Error ? error.message : ''
  const messages: Record<string, string> = {
    invalid_edit:
      'The model could not provide a plain-text replacement. Try a shorter or more specific instruction.',
    missing: 'Codex CLI was not found. Install the official CLI and restart the reader server.',
    signed_out: 'Sign in with ChatGPT using codex login, then reconnect.',
    wrong_auth: 'ChatGPT sign-in required. API keys and other providers are disabled.',
    limit: 'Codex usage limit reached. Wait for your subscription allowance to reset.',
    quota_unknown: 'Could not verify available Codex subscription usage. No answer requested.',
    busy: 'Another Codex request is running. Try again when it finishes.',
    cli: 'Codex could not complete this request. Check codex login status, your connection and CLI version.',
    empty: local
      ? 'Ollama is running. No installed local GGUF models found.'
      : 'No visible Codex models for this account.',
    memory: 'Ollama needs more memory. Choose a smaller local model.',
    inference:
      'Ollama could not run this model. Check its memory requirements and structured output support.',
    stale: 'The selected model is no longer available for this route. Refresh and choose a model.',
    invalid:
      'The model did not return a valid answer with matching sources. Check the original excerpts above.',
    unexpected_action: 'Codex attempted an unexpected action. The answer was stopped.',
    cancelled: 'The request timed out. Your local results are still available.',
    host: 'Use npm start and open the local reader at 127.0.0.1:4173.',
  }
  if (error instanceof Error && error.name === 'TimeoutError') return messages.cancelled
  return Object.hasOwn(messages, code)
    ? messages[code]
    : local
      ? 'Cannot reach Ollama on port 11434. Start Ollama and reconnect.'
      : 'Cannot reach the Codex bridge. Run npm start and reconnect.'
}
