import {
  answerFormat,
  checkedAnswer,
  instructions,
  type ModelInfo,
  type Submission,
} from './model-contract'

const root = 'http://127.0.0.1:11434/api/'

async function local(path: 'tags' | 'show' | 'chat', signal: AbortSignal, body?: object) {
  const res = await fetch(root + path, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    signal: AbortSignal.any([signal, AbortSignal.timeout(path === 'chat' ? 120000 : 8000)]),
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    cache: 'no-store',
  })
  if (!res.ok) {
    if (path === 'chat') {
      const detail = await res.json().catch(() => ({}))
      if (typeof detail.error === 'string' && /memory|allocation|VRAM/i.test(detail.error))
        throw Error('memory')
      throw Error('inference')
    }
    throw Error('unreachable')
  }
  return res.json()
}

type Tag = {
  name: string
  remote_host?: string
  remote_model?: string
  details?: { format?: string }
}
function installed(m: Tag) {
  return !m.remote_host && !m.remote_model && m.details?.format === 'gguf'
}

export async function listModels(signal: AbortSignal): Promise<ModelInfo[]> {
  const { models } = await local('tags', signal)
  const options = models
    .filter((m: Tag) => installed(m) && typeof m.name === 'string' && !/cloud/i.test(m.name))
    .map((m: Tag) => ({ id: m.name, name: m.name }))
  if (!options.length) throw Error('empty')
  return options
}

export async function ollama(model: string, data: Submission, signal: AbortSignal) {
  // Check again immediately before sharing excerpts in case a tag changed.
  if (!(await listModels(signal)).some((m) => m.id === model)) throw Error('stale')
  const details = await local('show', signal, { model })
  if (!installed(details) || !details.capabilities?.includes('completion')) throw Error('stale')
  const format = answerFormat(data.excerpts)
  Object.assign(format.properties.sources, { minItems: 1, maxItems: data.excerpts.length })
  const result = await local('chat', signal, {
    model,
    stream: false,
    format,
    options: { temperature: 0, num_predict: 768, num_ctx: 4096 },
    messages: [
      { role: 'system', content: instructions },
      { role: 'user', content: JSON.stringify(data) },
    ],
  })
  if (result.done !== true || result.done_reason === 'length' || result.message?.tool_calls?.length)
    throw Error('invalid')
  try {
    return checkedAnswer(JSON.parse(result.message.content), data.excerpts.length)
  } catch {
    throw Error('invalid')
  }
}
