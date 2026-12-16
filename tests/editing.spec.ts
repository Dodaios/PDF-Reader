import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import PDFDocument from 'pdfkit'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function ask(page: Page, request: string) {
  await page.getByLabel('Ask Dodaios Prompt').fill(request)
  await button(page, 'Send prompt').click()
  await expect(page.locator('.request').last()).toHaveText(request)
}
async function choose(page: Page, provider: string) {
  await button(page, 'Choose model').click()
  await button(page, provider).click()
  await button(page, 'test-model').click()
}
async function ready(page: Page) {
  await page.goto('/')
  await expect(button(page, 'Summarize this document')).toBeEnabled()
}
const question = 'How many monitoring stations does the route connect?'
const edit = 'Replace “12 monitoring stations” with “15 monitoring stations” on page 2'

test.use({ serviceWorkers: 'block' })
test('links answers across pages and honors an explicit model abstention', async ({ page }) => {
  let abstain = false
  await page.route('**/api/codex/models', (r) =>
    r.fulfill({ json: { models: [{ id: 'sample', name: 'test-model' }] } }),
  )
  await page.route('**/api/codex/answer', async (r) => {
    const excerpts = r.request().postDataJSON().excerpts as {
      id: number
      page: number
      text: string
    }[]
    const sources = ['42 metres', '11 days'].map(
      (word) => excerpts.find((e) => e.text.includes(word))?.id,
    )
    await r.fulfill({
      json: abstain
        ? { answer: 'NOT_FOUND', sources: [] }
        : {
            answer: 'The glacier retreated 42 metres and the crocuses opened 11 days earlier.',
            sources,
          },
    })
  })
  await ready(page)
  await choose(page, 'Codex')
  await ask(page, 'How far did the glacier retreat and when did the first crocuses open?')
  await button(page, 'Send to Codex once').click()
  await expect(page.locator('.source-chips button')).toHaveText(['Page 3', 'Page 5'])
  for (const n of [5, 3]) {
    await page
      .locator('.source-chips')
      .getByText('Page ' + n)
      .click()
    await expect(page.getByLabel('Page number')).toHaveValue(String(n))
    await expect(page.locator('mark.current').first()).toBeInViewport()
  }
  abstain = true
  await ask(page, 'How far did the glacier retreat?')
  await button(page, 'Send to Codex once').click()
  const last = page.locator('article').last()
  await expect(last.locator('.model-result')).toContainText('couldn’t verify')
  await expect(last.locator('.source-chips button')).toHaveCount(0)
})
test('asks about a selection and refuses an unrelated claim without sending a PDF', async ({
  page,
}) => {
  await ready(page)
  await button(page, 'View page 2').click()
  await selectText(page, '12 monitoring stations')
  await ask(page, 'What does this passage say?')
  await expect(page.locator('.evidence p')).toHaveText('12 monitoring stations')
  await ask(page, 'What price was paid for the monitoring stations?')
  await expect(page.locator('article').last()).toContainText('supporting text')
  await expect(page.locator('article').last().locator('.evidence')).toHaveCount(0)
})
test('previews, discards, applies, exports and undoes a real replacement', async ({
  page,
}, info) => {
  await ready(page)
  await ask(page, question)
  await expect(page.locator('.evidence').first()).toContainText('12 monitoring stations')
  await ask(page, edit)
  await button(page, 'Preview replacement').click()
  const modal = page.getByRole('dialog', { name: 'Preview PDF edit' })
  await expect(modal).toBeVisible()
  await expect(modal.locator('.replacement p')).toHaveText('15 monitoring stations')
  await expect(modal.locator('img')).toHaveCount(2)
  await button(page, 'Discard').click()
  await expect(button(page, 'Export PDF')).toHaveCount(0)
  await expect(page.locator('.sheet').nth(1)).toContainText('12 monitoring stations')
  await button(page, 'Preview replacement').click()
  await button(page, 'Apply edit').click()
  await expect(button(page, 'Export PDF')).toBeVisible()
  await expect(page.locator('article')).toHaveCount(0)
  await ask(page, question)
  await expect(page.locator('.evidence').first()).toContainText('15 monitoring stations')
  await expect(page.locator('mark.current').first()).toBeInViewport()
  await button(page, 'Find in PDF').click()
  await page.getByLabel('Search text').fill('12 monitoring stations')
  await expect(page.getByText('No matches')).toBeVisible()
  await page.getByLabel('Search text').fill('15 monitoring stations')
  // A changed number and the retained original words may have different font runs.
  await expect
    .poll(async () =>
      (await page.locator('mark.current').allTextContents()).join(' ').replace(/\s+/g, ' ').trim(),
    )
    .toBe('15 monitoring stations')
  const download = async (label: string, name: string) => {
    const event = page.waitForEvent('download')
    await button(page, label).click()
    const file = await event
    expect(file.suggestedFilename()).toBe(name)
    await file.saveAs(info.outputPath(name))
    return readFile(info.outputPath(name))
  }
  const bytes = await download('Export PDF', 'The Living Alps-edited.pdf')
  const original = await download('Download original PDF', 'The Living Alps.pdf')
  expect(original.equals(await readFile('dist/the-living-alps.pdf'))).toBe(true)
  expect(bytes.equals(original)).toBe(false)
  await button(page, 'Undo').click()
  await expect(button(page, 'Export PDF')).toHaveCount(0)
  await ask(page, question)
  await expect(page.locator('.evidence').first()).toContainText('12 monitoring stations')
  await page
    .locator('input[type=file]')
    .setInputFiles(info.outputPath('The Living Alps-edited.pdf'))
  await expect(page.getByText('The Living Alps-edited.pdf')).toBeVisible()
  await ask(page, question)
  await expect(page.locator('.evidence').first()).toContainText('15 monitoring stations')
})

test('asks for a specific occurrence and refuses unsupported changes', async ({ page }) => {
  await ready(page)
  await ask(page, 'Change "42 metres" to "54 metres" on page 3')
  await expect(page.locator('.targets button')).toHaveCount(2)
  await expect(button(page, 'Preview replacement')).toHaveCount(0)
  await page.locator('.targets button').first().click()
  await button(page, 'Preview replacement').click()
  await button(page, 'Apply edit').click()
  await expect(page.getByRole('status').first()).toContainText('Edit applied')
  await ask(page, 'Find "42 metres"')
  await expect(page.locator('article h3')).toContainText('1 match')
  await ask(
    page,
    'Replace "54 metres" with "a very long requested sentence that cannot fit in the original phrase"',
  )
  await button(page, 'Preview replacement').click()
  await expect(page.getByRole('alert')).toContainText('too wide')
  await expect(button(page, 'Apply edit')).toHaveCount(0)
  await page.getByLabel('Adjust the replacement locally').fill('64 metres')
  await button(page, 'Preview revised text').click()
  await expect(page.locator('.replacement p')).toHaveText('64 metres')
  await button(page, 'Discard').click()
  await ask(page, 'Replace all "ibex" with "wolf"')
  await expect(page.locator('article').last()).toContainText('single passage')
  await ask(page, 'Replace "nonexistent symbol" with "answer"')
  await expect(page.locator('article').last()).toContainText('No exact match')
})

async function selectText(page: Page, needle: string) {
  const span = page.locator('.sheet .textLayer span').filter({ hasText: needle }).first()
  await span.evaluate((element, text) => {
    const node = element.firstChild!
    const index = node.textContent!.indexOf(text)
    const range = document.createRange()
    range.setStart(node, index)
    range.setEnd(node, index + text.length)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
  }, needle)
  await expect(page.locator('.selection-note')).toContainText(needle)
}

test('rewrites a browser selection through Ollama after local approval and invalidates old answers', async ({
  page,
}) => {
  const log: string[] = []
  await page.route('http://127.0.0.1:11434/api/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Private-Network': 'true',
    }
    const model = { name: 'test-model', details: { format: 'gguf' }, capabilities: ['completion'] }
    if (req.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 })
    if (path.endsWith('tags')) return route.fulfill({ headers, json: { models: [model] } })
    if (path.endsWith('show')) return route.fulfill({ headers, json: model })
    log.push(req.postData()!)
    const edit = req.postDataJSON().format.properties.replacement
    const content = edit
      ? { replacement: '15 monitoring stations' }
      : { answer: 'There are 15 monitoring stations.', sources: [0] }
    await route.fulfill({
      headers,
      json: { done: true, message: { content: JSON.stringify(content) } },
    })
  })
  await ready(page)
  await choose(page, 'Ollama')
  await button(page, 'View page 2').click()
  await selectText(page, '12 monitoring stations')
  await ask(page, 'Update the selected text to use fifteen stations')
  expect(log).toHaveLength(0)
  await button(page, 'Propose with Ollama').click()
  await expect(button(page, 'Apply edit')).toBeVisible()
  expect(JSON.parse(JSON.parse(log[0]).messages[1].content).excerpts).toEqual([
    { id: 0, page: 2, text: '12 monitoring stations' },
  ])
  expect(log[0]).not.toContain('three elevations')
  await button(page, 'Apply edit').click()
  await expect(button(page, 'Export PDF')).toBeVisible()
  await expect(button(page, 'Choose model')).toContainText('test-model')
  await ask(page, question)
  await button(page, 'Generate locally').click()
  await expect(page.locator('.model-result p')).toContainText('15 monitoring stations')
  expect(log[1]).not.toContain('12 monitoring')
  await button(page, 'View page 4').click()
  await page.locator('.source-chips button').click()
  await expect(page.getByLabel('Page number')).toHaveValue('2')
  await page.keyboard.press('Control+z')
  await expect(page.locator('.model-result')).toHaveCount(0)
  await expect(page.locator('.version-bar')).toContainText('Edit undone')
})

test('distinguishes Codex edits, rejects a bad proposal and abstains without support', async ({
  page,
}) => {
  const calls: string[] = []
  await page.route('**/api/codex/models', (r) =>
    r.fulfill({ json: { models: [{ id: 'sample', name: 'test-model' }] } }),
  )
  await page.route('**/api/codex/answer', async (r) => {
    const data = r.request().postDataJSON()
    calls.push(data)
    if (data.mode === 'edit')
      return r.fulfill({
        json: {
          replacement: calls.length === 1 ? 'an unrelated change' : '15 monitoring stations',
        },
      })
    return r.fulfill({ json: { answer: 'There are 89313 stations on page 800.', sources: [0] } })
  })
  await ready(page)
  await choose(page, 'Codex')
  await ask(page, edit)
  await expect(page.locator('.edit-request')).toContainText('12 monitoring stations')
  expect(calls).toHaveLength(0)
  await button(page, 'Send to Codex once').click()
  await expect(page.getByRole('alert')).toContainText('changed your requested wording')
  expect(calls[0]).toEqual({
    model: 'sample',
    confirm: true,
    mode: 'edit',
    question: edit,
    excerpts: [{ id: 0, page: 2, text: '12 monitoring stations' }],
  })
  await button(page, 'Send to Codex once').click()
  await button(page, 'Apply edit').click()
  await expect(button(page, 'Export PDF')).toBeVisible()
  await ask(page, question)
  await button(page, 'Send to Codex once').click()
  await expect(page.locator('.model-result')).toContainText('couldn’t verify')
  await expect(page.locator('.source-chips button')).toHaveCount(0)
  await ask(page, 'What is the price of a glacier ticket?')
  await expect(page.locator('article').last()).toContainText('supporting text')
  expect(calls).toHaveLength(3)
})

test('edits an uploaded PDF with embedded punctuation and preserves a second page', async ({
  page,
}) => {
  const bytes = await new Promise<Buffer>((resolve) => {
    const doc = new PDFDocument({ margin: 0 })
    const parts: Buffer[] = []
    doc.on('data', (d) => parts.push(d)).on('end', () => resolve(Buffer.concat(parts)))
    doc.fontSize(17).text('The Blue River station opened in 2008.', 48, 76)
    doc.addPage().text('Unrelated text (unchanged).', 48, 76)
    doc.end()
  })
  await ready(page)
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'river.pdf', mimeType: 'application/pdf', buffer: bytes })
  await expect(page.getByText('river.pdf')).toBeVisible()
  await ask(page, 'Change "Blue River" to "Red River"')
  await button(page, 'Preview replacement').click()
  await button(page, 'Apply edit').click()
  await expect(page.locator('.sheet').first()).toContainText('Red River')
  await button(page, 'View page 2').click()
  await expect(page.locator('.sheet').nth(1)).toContainText('Unrelated text (unchanged).')
})
