// Manual only. This never runs in CI. Use only a reviewed production build.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { chromium, expect } from '@playwright/test'
import { serve } from './host.mjs'

const [provider, model, consent] = process.argv.slice(2)
const cloud = provider === 'codex'
if (
  process.env.CI ||
  !['ollama', 'codex'].includes(provider) ||
  !model ||
  consent !== (cloud ? '--share-public-excerpt' : '--local-only')
) {
  throw Error('Use the manual instructions in README.md to opt into exactly one provider.')
}
const question = 'How far did the glacier retreat?'
const text = 'The upper glacier retreated 42 metres during the five years of the survey.'
const approved = { question, excerpts: [{ id: 0, page: 3, text }] }
const folder = 'tmp/live-' + provider
await mkdir(folder, { recursive: true })
const { listener, host } = await serve(0)
const origin = 'http://' + host
let browser
try {
  browser = await chromium.launch()
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
    serviceWorkers: 'block',
  })
  const button = (target, name) => target.getByRole('button', { name, exact: true })
  const snap = (name) =>
    page.screenshot({ path: folder + '/' + name + '.png', animations: 'disabled' })
  const calls = []
  let clicked = false
  const endpoint = cloud ? '/api/codex/answer' : '/api/chat'

  // Check outbound payloads before allowing real inference. No route mocks.
  await page.route('**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin !== origin && (cloud || url.origin !== 'http://127.0.0.1:11434'))
      return route.abort()
    if (url.pathname.startsWith('/api/')) {
      const path = url.pathname
      if (
        ![
          cloud ? '/api/codex/models' : '/api/tags',
          endpoint,
          ...(cloud ? [] : ['/api/show']),
        ].includes(path)
      )
        return route.abort()
      if (path === endpoint) {
        if (!clicked || calls.includes(endpoint)) return route.abort()
        const body = req.postDataJSON()
        assert.equal(body.model, model)
        if (cloud) assert.deepEqual(body, { confirm: true, model, ...approved })
        else assert.deepEqual(JSON.parse(body.messages[1].content), approved)
      }
      calls.push(path)
    }
    await route.continue()
  })
  const pdfResponse = page.waitForResponse((r) => r.url() === origin + '/the-living-alps.pdf')
  await page.goto(origin)
  const pdf = await readFile('dist/the-living-alps.pdf')
  assert.ok(pdf.equals(await (await pdfResponse).body()))
  await expect(page.getByText('The Living Alps.pdf')).toBeVisible()
  await expect(button(page, 'Compare pages 3 and 5')).toBeEnabled()
  assert.deepEqual(calls, [])
  await button(page, 'Choose model').click()
  await button(page, cloud ? 'Codex' : 'Ollama').click()
  await expect(page.locator('.connection [role=status]')).toContainText('connected', {
    timeout: 30000,
  })
  const choice = page.locator('.model-list button')
  const index = await choice.evaluateAll(
    (items, id) => items.findIndex((b) => b.querySelector('span').dataset.model === id),
    model,
  )
  assert.ok(index >= 0, 'Choose an available model ID.')
  await choice.nth(index).click()
  await page.getByLabel('Ask Dodaios Prompt').fill(question)
  await button(page, 'Send prompt').click()
  const checks = page.getByRole('checkbox')
  await expect(checks.first()).toBeChecked()
  for (let i = 1; i < (await checks.count()); i++) await checks.nth(i).uncheck()
  await expect(page.locator('.pick p').first()).toHaveText(text)
  await expect(page.locator('mark.current').first()).toBeInViewport()
  assert.deepEqual(calls, [cloud ? '/api/codex/models' : '/api/tags'])
  await snap('review')
  clicked = true
  await button(page, cloud ? 'Send to Codex once' : 'Generate locally').click()
  await page.locator('.model-result, .approval [role=alert]').first().waitFor({ timeout: 135000 })
  await snap('answer')
  if (await page.locator('.approval [role=alert]').count())
    throw Error(await page.locator('.approval [role=alert]').innerText())
  const answer = await page.locator('.model-result p').innerText()
  assert.match(answer, /42\b/)
  assert.equal(calls.filter((p) => p === endpoint).length, 1)
  await button(page, 'View page 2').click()
  await expect(page.getByLabel('Page number')).toHaveValue('2')
  await page.locator('.source-chips button').first().click()
  await expect(page.getByLabel('Page number')).toHaveValue('3')
  await expect(page.locator('mark.current').first()).toBeInViewport()
  const marked = (await page.locator('mark.current').allTextContents()).join(' ')
  assert.equal(marked, text)
  await snap('citation')
  const result = {
    date: new Date().toISOString(),
    os: process.platform,
    chromium: browser.version(),
    provider,
    model,
    pdfSHA256: createHash('sha256').update(pdf).digest('hex'),
    approved,
    answer,
    calls,
    citationPage: 3,
    marked,
  }
  await writeFile(folder + '/result.json', JSON.stringify(result, null, 2))
  console.log(result)
} finally {
  await browser?.close()
  listener.close()
  listener.closeAllConnections()
}
