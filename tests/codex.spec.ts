import { test, expect, type Page } from '@playwright/test'

test.use({ serviceWorkers: 'block' })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const stub = {
  models: [
    { id: 'fixture-1', name: 'First fixture' },
    { id: 'fixture-2', name: 'Second fixture' },
  ],
}

test('Codex gets only approved text, links remapped sources and keeps each approval separate', async ({
  page,
}) => {
  const calls: string[] = []
  const bodies: unknown[] = []
  await page.route('**/api/codex/*', async (r) => {
    const req = r.request()
    const endpoint = new URL(req.url()).pathname
    calls.push(endpoint)
    expect(req.method()).toBe('POST')
    expect(req.headers()['x-pdf-reader']).toBe('prompt')
    expect(req.headers().authorization).toBeUndefined()
    if (endpoint.endsWith('models')) {
      expect(req.postDataJSON()).toEqual({})
      return r.fulfill({ json: stub })
    }
    bodies.push(req.postDataJSON())
    await r.fulfill({ json: { answer: '<img src=x> Earlier bloom.', sources: [0] } })
  })
  const ollama: string[] = []
  await page.route('http://127.0.0.1:11434/**', (r) => {
    ollama.push(r.request().url())
    return r.abort()
  })
  await page.goto('/')
  await button(page, 'Choose model').click()
  expect(calls).toEqual([])
  await button(page, 'Codex').click()
  await expect(page.getByText('ChatGPT connected')).toBeVisible()
  await button(page, 'Second fixture').click()
  await button(page, 'Compare pages 3 and 5').click()
  await expect(
    page.getByRole('heading', { name: 'Review before sending', exact: true }),
  ).toBeVisible()
  const checkboxes = page.locator('.review input')
  await checkboxes.first().uncheck()
  await checkboxes.last().uncheck()
  await expect(button(page, 'Send to Codex once')).toBeDisabled()
  await checkboxes.last().check()
  expect(calls).toEqual(['/api/codex/models'])
  const text = await page.locator('.pick p').last().innerText()
  await button(page, 'Send to Codex once').click()
  await expect(page.locator('.model-result p')).toContainText('Earlier bloom')
  await expect(page.locator('.model-result img')).toHaveCount(0)
  expect(bodies).toEqual([
    {
      confirm: true,
      model: 'fixture-2',
      question: 'Compare pages 3 and 5',
      excerpts: [{ id: 0, page: 5, text }],
    },
  ])
  await page.locator('.source-chips button').click()
  await expect(page.getByLabel('Page number')).toHaveValue('5')
  await expect(page.locator('mark.current').first()).toBeInViewport()
  await page
    .getByLabel('Ask Dodaios Prompt')
    .fill('Find "ibex", open the last match and summarize that page')
  await button(page, 'Send prompt').click()
  await expect(page.getByLabel('Page number')).toHaveValue('7')
  await expect(button(page, 'Choose model')).toContainText('Second fixture')
  await expect(button(page, 'Send to Codex once')).toBeEnabled()
  await button(page, 'Choose model').click()
  await button(page, 'Reader').click()
  await button(page, 'Use local agent').click()
  await expect(button(page, 'Send to Codex once')).toHaveCount(0)
  expect(bodies).toHaveLength(1)
  expect(ollama).toEqual([])
})

test('setup, refresh, failed recheck and cancellation preserve local evidence on mobile', async ({
  page,
}) => {
  let ready = false
  let pending = false
  await page.route('**/api/codex/models', (r) =>
    ready ? r.fulfill({ json: stub }) : r.fulfill({ status: 503, json: { error: 'signed_out' } }),
  )
  await page.route('**/api/codex/answer', async (r) => {
    if (!pending) return r.fulfill({ status: 503, json: { error: 'wrong_auth' } })
    await new Promise((resolve) => setTimeout(resolve, 700))
    await r.fulfill({ json: { answer: 'Late answer', sources: [0] } }).catch(() => {})
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await button(page, 'Dodaios Prompt').click()
  await button(page, 'Choose model').click()
  await button(page, 'Codex').click()
  await expect(page.getByRole('alert')).toContainText('codex login')
  await expect(page.getByText('codex login --device-auth', { exact: true })).toBeVisible()
  ready = true
  await button(page, 'Refresh models').click()
  await button(page, 'First fixture').click()
  await button(page, 'Compare pages 3 and 5').click()
  await button(page, 'Send to Codex once').click()
  await expect(page.getByRole('alert')).toContainText('API keys')
  await expect(page.locator('.evidence').first()).toContainText('42 metres')
  pending = true
  await button(page, 'Send to Codex once').click()
  await button(page, 'Cancel').click()
  await expect(page.getByRole('alert')).toContainText('cancelled')
  await expect(page.locator('.model-result')).toHaveCount(0)
  await button(page, 'Page 5').click()
  await expect(page.getByLabel('Page number')).toHaveValue('5')
  await expect(page.locator('mark.current').first()).toBeInViewport()
})

test('local Codex host rejects cross-origin, unsigned and overbroad requests before invoking CLI', async ({
  request,
  baseURL,
}) => {
  const data = {
    confirm: true,
    question: 'Question',
    model: 'fixture',
    excerpts: [{ page: 2, id: 0, text: 'Text' }],
  }
  const headers = { Origin: baseURL!, 'X-PDF-Reader': 'prompt', 'Sec-Fetch-Site': 'same-origin' }
  const api = '/api/codex/answer'
  for (const invalid of [
    { ...headers, Origin: 'https://example.invalid' },
    { ...headers, 'Sec-Fetch-Site': 'cross-site' },
    { Origin: baseURL! },
  ]) {
    expect((await request.post(api, { headers: invalid, data })).status()).toBe(403)
  }
  expect((await request.get('/api/codex/models')).status()).toBe(403)
  for (const invalid of [
    { ...data, confirm: false },
    { ...data, command: 'test' },
    { ...data, model: '--help' },
    { ...data, excerpts: [{ id: 0, text: 'x'.repeat(601), page: 1 }] },
    { ...data, excerpts: [] },
  ]) {
    expect((await request.post(api, { headers, data: invalid })).status()).toBe(400)
  }
})
