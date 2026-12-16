// Only the installed OpenAI CLI handles login and credentials. Neither the
// browser nor this adapter reads the credential store or any user config.
import { spawn } from 'node:child_process'
import { access, mkdtemp, realpath, rmdir, unlink, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, isAbsolute, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'

const checkout = fileURLToPath(new URL('../', import.meta.url))
const windows = process.platform === 'win32'
const flags = [
  '-c',
  'model_provider="openai"',
  '-c',
  'web_search="disabled"',
  '-c',
  'project_doc_max_bytes=0',
  ...[
    'apps',
    'plugins',
    'memories',
    'hooks',
    'shell_tool',
    'unified_exec',
    'computer_use',
    'image_generation',
    'view_image',
    'multi_agent',
  ].flatMap((name) => ['--disable', name]),
]

export class CodexError extends Error {}

// npm prepends the checkout's node_modules/.bin to PATH. Never run a
// project shim with the user's account. On Windows resolve npm's native
// binary directly so no shell or .cmd interpolation is involved.
function outsideProject(path) {
  const rel = relative(checkout, path)
  return isAbsolute(rel) || rel === '..' || rel.startsWith('../') || rel.startsWith('..\\')
}
async function executable(paths) {
  for (const dir of paths) {
    const files = [join(dir, windows ? 'codex.exe' : 'codex')]
    if (windows) {
      const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
      const vendor = join(
        'vendor',
        arch === 'arm64' ? 'aarch64-pc-windows-msvc' : 'x86_64-pc-windows-msvc',
      )
      const pkg = join(
        dir,
        'node_modules',
        '@openai',
        'codex',
        'node_modules',
        '@openai',
        'codex-win32-' + arch,
      )
      for (const folder of ['bin', 'codex']) files.push(join(pkg, vendor, folder, 'codex.exe'))
    }
    for (const file of files) {
      try {
        const abs = await realpath(file)
        if (!outsideProject(abs)) continue
        await access(abs, constants.X_OK)
        return abs
      } catch {
        /* Try the next installed launcher. */
      }
    }
  }
  throw new CodexError('missing')
}

export function cliEnvironment(source) {
  const paths = (source.PATH ?? '')
    .split(delimiter)
    .filter((d) => isAbsolute(d) && outsideProject(d) && !/[\\/]node_modules[\\/]\.bin/i.test(d))
  const env = { PATH: paths.join(delimiter) }
  for (const [key, value] of Object.entries(source)) {
    if (
      /^(?:HOME|USER|USERPROFILE|USERNAME|SYSTEMROOT|WINDIR|SYSTEMDRIVE|TEMP|TMP|TMPDIR|APPDATA|LOCALAPPDATA|PROGRAMDATA|PROGRAMFILES|COMSPEC|LANG|LC_ALL|XDG_RUNTIME_DIR|DBUS_SESSION_BUS_ADDRESS|CODEX_HOME)$/i.test(
        key,
      )
    ) {
      env[key] = value
    }
  }
  return { env, paths }
}

async function startCli(binary, args, { cwd, signal, env }, interact) {
  signal.throwIfAborted()
  const child = spawn(binary, args, { cwd, env, windowsHide: true, shell: false, stdio: 'pipe' })
  child.stdin.on('error', () => {})
  child.stderr.resume()
  let bytes = 0
  const lines = createInterface({ input: child.stdout })
  try {
    return await new Promise((resolve, reject) => {
      const fail = (code) => reject(new CodexError(code))
      const cancel = () => {
        child.kill()
        fail('cancelled')
      }
      signal.addEventListener('abort', cancel, { once: true })
      child.once('error', () => fail('missing'))
      child.once('close', (code) => {
        signal.removeEventListener('abort', cancel)
        if (code !== 0) fail('cli')
        else handlers.closed()
      })
      const handlers = interact(child.stdin, resolve, fail)
      lines.on('line', (line) => {
        bytes += line.length
        if (bytes > 2_000_000) return fail('invalid')
        try {
          handlers.line(JSON.parse(line))
        } catch {
          fail('invalid')
        }
      })
    })
  } finally {
    lines.close()
    if (child.exitCode === null && !child.killed) child.kill()
  }
}

export function checkQuota(bucket) {
  if (
    !bucket ||
    bucket.rateLimitReachedType ||
    bucket.spendControlReached ||
    [bucket.primary, bucket.secondary].some((window) => window?.usedPercent >= 100)
  )
    throw new CodexError('limit')
  if (!Number.isFinite(bucket.primary?.usedPercent)) throw new CodexError('quota_unknown')
}

// The short-lived app server only reads account type, capacity and the
// picker catalog. It never receives prompts, registers tools or starts turns.
export function catalogProtocol(input, resolve, fail) {
  let next = 1
  const models = []
  const send = (method, params, id) => input.write(JSON.stringify({ method, params, id }) + '\n')
  send(
    'initialize',
    { clientInfo: { name: 'pdf_reader', title: 'PDF Reader', version: '1.0.0' } },
    next,
  )
  return {
    closed: () => fail('cli'),
    line({ id, result, error, method }) {
      if (id === undefined) return
      if (method || id !== next || error) return fail('cli')
      if (id === 1) {
        send('initialized', {})
        send('account/read', { refreshToken: false }, ++next)
      } else if (id === 2) {
        if (!result.account) return fail('signed_out')
        if (result.account.type !== 'chatgpt') return fail('wrong_auth')
        send('account/rateLimits/read', {}, ++next)
      } else if (id === 3) {
        try {
          checkQuota(result.rateLimits)
        } catch (e) {
          return fail(e.message)
        }
        send('model/list', { modelProvider: 'openai', includeHidden: false }, ++next)
      } else {
        for (const m of result.data) {
          if (
            !m.hidden &&
            typeof m.model === 'string' &&
            /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(m.model) &&
            (!m.inputModalities || m.inputModalities.includes('text'))
          ) {
            models.push({ id: m.model, name: m.displayName || m.model })
          }
        }
        if (result.nextCursor && next < 14)
          send(
            'model/list',
            { modelProvider: 'openai', includeHidden: false, cursor: result.nextCursor },
            ++next,
          )
        else if (!models.length) fail('empty')
        else resolve(models)
      }
    },
  }
}

export function executionArgs(model, schema) {
  return [
    'exec',
    '--ignore-user-config',
    '--skip-git-repo-check',
    '--ephemeral',
    '--sandbox',
    'read-only',
    '--model',
    model,
    '--json',
    '--output-schema',
    schema,
    '-c',
    'forced_login_method="chatgpt"',
    ...flags,
    '-',
  ]
}

function execute(binary, options, model, schema, prompt) {
  return startCli(binary, executionArgs(model, schema), options, (input, resolve, fail) => {
    let message,
      completed = false
    input.end(prompt)
    return {
      line(event) {
        if (event.type === 'turn.failed') return fail('cli')
        if (event.item && !['agent_message', 'reasoning'].includes(event.item.type))
          return fail('unexpected_action')
        if (event.type === 'item.completed' && event.item?.type === 'agent_message')
          message = event.item.text
        if (event.type === 'turn.completed') completed = true
      },
      closed() {
        if (!message || !completed) return fail('invalid')
        try {
          resolve(JSON.parse(message))
        } catch {
          fail('invalid')
        }
      },
    }
  })
}

export async function codex(request, signal) {
  const { env, paths } = cliEnvironment(process.env)
  const binary = await executable(paths)
  const cwd = await mkdtemp(join(tmpdir(), 'pdf-reader-'))
  const schema = join(cwd, 'answer.json')
  try {
    const models = await startCli(
      binary,
      ['app-server', ...flags],
      { cwd, env, signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]) },
      catalogProtocol,
    )
    if (!request) return { models }
    if (!models.some((m) => m.id === request.model)) throw new CodexError('stale')
    await writeFile(schema, JSON.stringify(request.format), { flag: 'wx', mode: 0o600 })
    return await execute(binary, { cwd, env, signal }, request.model, schema, request.prompt)
  } finally {
    await unlink(schema).catch(() => {})
    await rmdir(cwd).catch(() => {})
  }
}
