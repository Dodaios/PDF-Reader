import { fileURLToPath } from 'node:url'
import { access } from 'node:fs/promises'
import { once } from 'node:events'
import express from 'express'
import { z } from 'zod'
import { codex, CodexError } from './codex.mjs'
import {
  answerFormat,
  checkedAnswer,
  checkedEdit,
  editFormat,
  editInstructions,
  excerptLimit,
  instructions,
} from '../src/agent/model-contract.ts'

const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const submission = z
  .strictObject({
    confirm: z.literal(true),
    mode: z.literal('edit').optional(),
    model: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/),
    question: z.string().min(1).max(1000),
    excerpts: z
      .array(
        z.strictObject({
          id: z.number().int(),
          page: z.number().int().min(1).max(3000),
          text: z.string().min(1).max(excerptLimit),
        }),
      )
      .min(1)
      .max(6),
  })
  .refine(
    (data) =>
      data.excerpts.every((e, i) => e.id === i) &&
      (data.mode !== 'edit' || data.excerpts.length === 1),
  )

// The production build and the optional Dodaios bridge share this host.
// Keep the signed-in CLI away from dev middleware and arbitrary web origins.
export async function serve(port, invoke = codex) {
  await access(dist + 'index.html')
  const app = express()
  app.enable('case sensitive routing')
  app.enable('strict routing')
  app.disable('x-powered-by')
  const listener = app.listen(port, '127.0.0.1')
  await once(listener, 'listening')
  const activePort = listener.address().port
  const host = '127.0.0.1:' + activePort
  const hosts = new Set([host, 'localhost:' + activePort])
  let busy = false
  app.use((req, res, next) => {
    const origin = 'http://' + req.headers.host
    if (!hosts.has(req.headers.host) || (req.headers.origin && req.headers.origin !== origin))
      return res.sendStatus(403)
    res.set({
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
    })
    if (req.path.startsWith('/api/')) {
      res.set('Cache-Control', 'no-store')
      if (
        req.method !== 'POST' ||
        req.headers.origin !== origin ||
        req.headers['sec-fetch-site'] !== 'same-origin' ||
        req.headers['x-pdf-reader'] !== 'prompt' ||
        !req.is('application/json')
      )
        return res.sendStatus(403)
    } else if (!['GET', 'HEAD'].includes(req.method)) return res.sendStatus(405)
    next()
  })
  app.post(
    ['/api/codex/models', '/api/codex/answer'],
    express.json({ limit: '32kb', inflate: false }),
    async (req, res) => {
      const generating = req.path === '/api/codex/answer'
      const parsed = (generating ? submission : z.strictObject({})).safeParse(req.body)
      if (!parsed.success) return res.status(400).json({ error: 'invalid' })
      if (busy) return res.status(409).json({ error: 'busy' })
      busy = true
      const abort = new AbortController()
      res.on('close', () => abort.abort())
      const signal = AbortSignal.any([
        abort.signal,
        AbortSignal.timeout(generating ? 120000 : 25000),
      ])
      try {
        if (!generating) return res.json(await invoke(null, signal))
        const { question, excerpts, model } = parsed.data
        const edit = parsed.data.mode === 'edit'
        const result = await invoke(
          {
            model,
            format: edit ? editFormat : answerFormat(excerpts),
            prompt:
              (edit ? editInstructions : instructions) +
              '\n\n' +
              JSON.stringify({ question, excerpts }),
          },
          signal,
        )
        let checked
        try {
          checked = edit ? checkedEdit(result) : checkedAnswer(result, excerpts.length)
        } catch {
          throw new CodexError(edit ? 'invalid_edit' : 'invalid')
        }
        res.json(checked)
      } catch (error) {
        if (!abort.signal.aborted)
          res.status(503).json({
            error: signal.aborted
              ? 'cancelled'
              : error instanceof CodexError
                ? error.message
                : 'cli',
          })
      } finally {
        busy = false
      }
    },
  )
  app.use('/api', (_req, res) => res.sendStatus(404))
  app.use(express.static(dist, { redirect: false }))
  app.use((_error, _req, res, _next) => res.status(400).json({ error: 'invalid' }))
  return { app, listener, host }
}
