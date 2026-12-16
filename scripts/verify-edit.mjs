// Manual provider check. Only the exact public fixture prompts below may pass.
// Run from a reviewed build with one installed local or signed-in Codex model.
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
  consent !== (cloud ? '--share-public-excerpts' : '--local-only')
)
  throw Error('Use the manual editing verification commands in the README.')
const question = 'How many monitoring stations does the route connect?'
const edit = cloud
  ? 'Replace "12 monitoring stations" with "15 monitoring stations" on page 2'
  : 'Rewrite the selected text to say exactly "15 monitoring stations"'
const sentence = (n) => 'The route connects ' + n + ' monitoring stations across three elevations.'
const payload = (question, text) => ({ question, excerpts: [{ id: 0, page: 2, text }] })
const approved = [
  payload(question, sentence(12)),
  payload(edit, '12 monitoring stations'),
  payload(question, sentence(15)),
]
const folder = 'tmp/edit-' + provider
await mkdir(folder, { recursive: true })
const { listener, host } = await serve(0)
const origin = 'http://' + host
const hash = (data) => createHash('sha256').update(data).digest('hex')
const result = {
  provider,
  model,
  date: new Date().toISOString(),
  os: process.platform,
  approved,
  answers: [],
}
let browser
try {
  browser = await chromium.launch()
  result.chromium = browser.version()
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
    serviceWorkers: 'block',
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const snap = (name) =>
    page.screenshot({ path: folder + '/' + name + '.png', animations: 'disabled' })
  const ask = async (text) => {
    await page.getByLabel('Ask Dodaios Prompt').fill(text)
    await button('Send prompt').click()
    await expect(page.locator('.request').last()).toHaveText(text)
  }
  let authorized = -1,
    requests = 0
  await page.route('**/*', async (r) => {
    const req = r.request()
    const { origin: location, pathname } = new URL(req.url())
    if (location !== origin && (cloud || location !== 'http://127.0.0.1:11434')) return r.abort()
    if (pathname.startsWith('/api/')) {
      const generate = cloud ? '/api/codex/answer' : '/api/chat'
      if (pathname === generate) {
        if (authorized !== requests || requests >= 3) return r.abort()
        const body = req.postDataJSON()
        assert.equal(body.model, model)
        const expected = approved[requests]
        if (cloud)
          assert.deepEqual(body, {
            confirm: true,
            model,
            ...(requests === 1 ? { mode: 'edit' } : {}),
            ...expected,
          })
        else assert.deepEqual(JSON.parse(body.messages[1].content), expected)
        requests++
      } else if (!(cloud ? ['/api/codex/models'] : ['/api/tags', '/api/show']).includes(pathname))
        return r.abort()
    }
    await r.continue()
  })
  const pdfResponse = page.waitForResponse((r) => r.url() === origin + '/the-living-alps.pdf')
  await page.goto(origin)
  result.original = hash(await readFile('dist/the-living-alps.pdf'))
  assert.equal(hash(await (await pdfResponse).body()), result.original)
  await expect(page.getByText('The Living Alps.pdf')).toBeVisible()
  await button('Choose model').click()
  await button(cloud ? 'Codex' : 'Ollama').click()
  await expect(page.locator('.connection [role=status]')).toContainText('connected', {
    timeout: 30000,
  })
  const rows = page.locator('.model-list button')
  const i = await rows.evaluateAll(
    (items, id) => items.findIndex((b) => b.querySelector('span').dataset.model === id),
    model,
  )
  assert.ok(i >= 0, 'Model not listed')
  await rows.nth(i).click()
  const verifyAnswer = async (n, step) => {
    await ask(question)
    const checks = page.getByRole('checkbox')
    await expect(checks.first()).toBeChecked()
    for (let i = 1; i < (await checks.count()); i++) await checks.nth(i).uncheck()
    await expect(page.locator('.pick p').first()).toHaveText(sentence(n))
    assert.equal(requests, step)
    authorized = step
    await button(cloud ? 'Send to Codex once' : 'Generate locally').click()
    const output = page.locator('article').last()
    await output.locator('.model-result,[role=alert]').first().waitFor({ timeout: 135000 })
    await snap('answer-' + n)
    assert.equal(await output.locator('[role=alert]').count(), 0, await output.innerText())
    const answer = await output.locator('.model-result p').innerText()
    assert.ok(answer.includes(String(n)), answer)
    await button('View page 4').click()
    await expect(page.getByLabel('Page number')).toHaveValue('4')
    await output.locator('.source-chips button').first().click()
    await expect(page.getByLabel('Page number')).toHaveValue('2')
    await expect(page.locator('mark.current').first()).toBeInViewport()
    assert.equal(
      (await page.locator('mark.current').allTextContents()).join(' ').replace(/\s+/g, ' '),
      sentence(n),
    )
    result.answers.push({ answer, page: 2, marked: sentence(n) })
    console.log('Verified answer and citation', n, answer)
  }
  await verifyAnswer(12, 0)
  if (!cloud) {
    const text = '12 monitoring stations'
    await page
      .locator('.sheet .textLayer mark.current')
      .filter({ hasText: text })
      .first()
      .evaluate((el, needle) => {
        const range = document.createRange(),
          offset = el.textContent.indexOf(needle)
        range.setStart(el.firstChild, offset)
        range.setEnd(el.firstChild, offset + needle.length)
        const selection = window.getSelection()
        selection.removeAllRanges()
        selection.addRange(range)
      }, text)
    await expect(page.locator('.selection-note')).toContainText(text)
  }
  await ask(edit)
  await expect(page.locator('.edit-request .evidence p')).toHaveText('12 monitoring stations')
  await snap('consent')
  assert.equal(requests, 1)
  authorized = 1
  await button(cloud ? 'Send to Codex once' : 'Propose with Ollama').click()
  await page
    .locator('.edit-preview,.edit-request [role=alert]')
    .first()
    .waitFor({ timeout: 135000 })
  await snap('preview')
  assert.equal(
    await page.locator('.edit-request [role=alert]').count(),
    0,
    await page.locator('article').last().innerText(),
  )
  await expect(page.locator('.replacement p')).toHaveText('15 monitoring stations')
  await button('Apply edit').click()
  await expect(button('Export PDF')).toBeVisible()
  await expect(page.locator('article')).toHaveCount(0)
  await verifyAnswer(15, 2)
  const exportAs = async (label, name) => {
    const event = page.waitForEvent('download')
    await button(label).click()
    const dl = await event
    await dl.saveAs(folder + '/' + name)
    return hash(await readFile(folder + '/' + name))
  }
  result.edited = await exportAs('Export PDF', 'edited.pdf')
  assert.notEqual(result.edited, result.original)
  assert.equal(await exportAs('Download original PDF', 'original.pdf'), result.original)
  await button('Undo').click()
  await expect(button('Export PDF')).toHaveCount(0)
  await button('Find in PDF').click()
  await page.getByLabel('Search text').fill('12 monitoring stations')
  await expect(page.locator('mark.current').first()).toContainText('12 monitoring stations')
  await snap('undo')
  assert.equal(requests, 3)
  result.undo = '12 monitoring stations'
  await writeFile(folder + '/result.json', JSON.stringify(result, null, 2))
  console.log('Verified three requests, export, original and undo.', result.edited)
} finally {
  await browser?.close()
  listener.close()
  listener.closeAllConnections()
}
