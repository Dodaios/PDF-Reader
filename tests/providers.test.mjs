import test from 'node:test'
import assert from 'node:assert/strict'
import { delimiter, dirname, join } from 'node:path'
import { catalogProtocol, checkQuota, cliEnvironment, executionArgs } from '../scripts/codex.mjs'
import { checkedAnswer } from '../src/agent/model-contract.ts'

test('the CLI child receives no API keys, endpoint overrides or checkout launchers', () => {
  const system = dirname(process.execPath)
  const { env, paths } = cliEnvironment({
    PATH: ['.', join(process.cwd(), 'node_modules', '.bin'), process.cwd(), system].join(delimiter),
    OPENAI_API_KEY: 'fake',
    CODEX_API_KEY: 'fake',
    OPENAI_BASE_URL: 'https://example.invalid',
    OPENAI_ORG_ID: 'fake',
    CODEX_ACCESS_TOKEN: 'fake',
    NODE_OPTIONS: 'fake',
    HOME: 'home',
  })
  assert.deepEqual(paths, [system])
  assert.deepEqual(env, { PATH: system, HOME: 'home' })
  const args = executionArgs('test-model', 'schema.json')
  assert.equal(args[0], 'exec')
  assert.equal(args.at(-1), '-')
  assert.equal(args[args.indexOf('--model') + 1], 'test-model')
  for (const item of [
    '--ignore-user-config',
    '--ephemeral',
    'read-only',
    'forced_login_method="chatgpt"',
    'model_provider="openai"',
    'web_search="disabled"',
  ])
    assert.ok(args.includes(item))
  for (const tool of [
    'apps',
    'memories',
    'hooks',
    'plugins',
    'shell_tool',
    'unified_exec',
    'computer_use',
  ])
    assert.equal(args[args.indexOf(tool) - 1], '--disable')
})

function discovery(account) {
  const messages = []
  let models, error
  const rpc = catalogProtocol(
    { write: (line) => messages.push(JSON.parse(line)) },
    (value) => {
      models = value
    },
    (code) => {
      error = code
    },
  )
  rpc.line({ id: 1, result: {} })
  rpc.line({ id: 2, result: { account } })
  return { rpc, messages, result: () => ({ models, error }) }
}
test('Codex rejects signed-out, key-only and third-party sessions before model lookup', () => {
  for (const account of [
    null,
    { type: 'apiKey' },
    { type: 'amazonBedrock' },
    { type: 'unknown' },
  ]) {
    const flow = discovery(account)
    assert.equal(flow.result().error, account ? 'wrong_auth' : 'signed_out')
    assert.deepEqual(
      flow.messages.map((m) => m.method),
      ['initialize', 'initialized', 'account/read'],
    )
  }
})
test('subscription picker filters hidden and unsupported models and returns no account details', () => {
  const flow = discovery({ type: 'chatgpt', email: 'private@example.invalid' })
  flow.rpc.line({ id: 3, result: { rateLimits: { primary: { usedPercent: 10 } } } })
  assert.equal(flow.messages.at(-1).method, 'model/list')
  flow.rpc.line({
    id: 4,
    result: {
      data: [
        { model: 'hidden', hidden: true },
        { model: 'image', inputModalities: ['image'] },
        { model: '--invalid' },
        { model: 'valid-v1', displayName: 'Valid', inputModalities: ['text'] },
      ],
      nextCursor: 'two',
    },
  })
  assert.equal(flow.messages.at(-1).params.cursor, 'two')
  flow.rpc.line({ id: 5, result: { data: [{ model: 'next' }] } })
  assert.deepEqual(flow.result().models, [
    { id: 'valid-v1', name: 'Valid' },
    { id: 'next', name: 'next' },
  ])
})
test('unverified or exhausted allowance never starts a model turn', () => {
  for (const blocked of [
    null,
    {},
    { primary: { usedPercent: 100 } },
    { primary: { usedPercent: 1 }, secondary: { usedPercent: 100 } },
    { primary: { usedPercent: 30 }, spendControlReached: true },
    { rateLimitReachedType: 'rate_limit_reached' },
  ]) {
    assert.throws(() => checkQuota(blocked))
    const flow = discovery({ type: 'chatgpt' })
    flow.rpc.line({ id: 3, result: { rateLimits: blocked } })
    assert.ok(flow.result().error)
    assert.equal(flow.messages.at(-1).method, 'account/rateLimits/read')
  }
})
test('model references can only select provided excerpts', () => {
  for (const sources of [[], [1], [-1], [0.2], ['0'], null])
    assert.throws(() => checkedAnswer({ answer: 'example', sources }, 1))
  assert.deepEqual(checkedAnswer({ answer: ' ok ', sources: [0], untrusted: true }, 1), {
    answer: 'ok',
    sources: [0],
  })
})
