import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { fixture } from './fixtures'

test.use({ serviceWorkers: 'block' })

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const current = (page: Page) => page.getByLabel('Page number')
const mark = (page: Page) => page.locator('mark.current').first()
const requestBox = (page: Page) => page.getByRole('textbox', { name: 'Ask Dodaios Prompt' })
async function ask(page: Page, s: string) {
  await requestBox(page).fill(s)
  await button(page, 'Send prompt').click()
  await expect(page.locator('.request').last()).toHaveText(s)
}
async function load(page: Page, name: string, buffer: Buffer) {
  await page
    .locator('input[type=file]')
    .setInputFiles({ name, buffer, mimeType: 'application/pdf' })
}
async function capture(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready)
  const path = info.outputPath(name + '.png')
  await page.screenshot({ path, animations: 'disabled' })
  await info.attach(name, { path, contentType: 'image/png' })
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.sheet canvas').first()).toBeVisible()
  await expect(button(page, 'Summarize this document')).toBeEnabled()
})
test('runs a multi-step search, follows citations and answers a question', async ({
  page,
}, info) => {
  await expect(page.locator('.thumb canvas').first()).toBeVisible()
  await capture(page, info, 'desktop')
  await ask(page, 'Find “ibex” and open the second match')
  await expect(current(page)).toHaveValue('4')
  await expect(mark(page)).toHaveText('ibex')
  await expect(page.getByText('Match 2 of 5 is on page 4.')).toBeVisible()
  await expect(mark(page)).toBeInViewport()
  await capture(page, info, 'agent')
  await button(page, 'Page 7').click()
  await expect(current(page)).toHaveValue('7')
  await expect(mark(page)).toHaveText('ibex')
  await expect(mark(page)).toBeInViewport()
  await ask(page, 'Next match')
  await expect(current(page)).toHaveValue('4')
  await ask(page, 'How far did the glacier retreat?')
  const last = page.locator('article').last()
  await expect(last.locator('.evidence').first()).toContainText('42 metres')
  await last.locator('.evidence button').first().click()
  await expect(current(page)).toHaveValue('3')
  await expect(mark(page)).toBeInViewport()
  await button(page, 'New chat').click()
  await expect(page.locator('article')).toHaveCount(0)
  await button(page, 'Compare pages 3 and 5').click()
  await expect(page.locator('.evidence button')).toHaveText(['Page 3', 'Page 5'])
  await expect(page.locator('.evidence').nth(1)).toContainText('11 days')
})

test('keyboard, zoom, rotation, literal search, bookmarks and download', async ({ page }) => {
  await page.keyboard.press('ArrowRight')
  await expect(current(page)).toHaveValue('2')
  await page.keyboard.press('b')
  await button(page, 'Bookmarks').click()
  await expect(page.locator('.thumbs button')).toHaveCount(1)
  await button(page, 'All pages').click()
  await button(page, 'View page 4').click()
  await expect(current(page)).toHaveValue('4')
  await page.keyboard.press('Control+f')
  const input = page.getByLabel('Search text')
  await expect(input).toBeFocused()
  await input.fill('alpine ibex')
  await expect(mark(page)).toContainText(/alpine ibex/i)
  await input.fill('ibex')
  await input.press('Enter')
  await expect(page.getByText('2 of 5')).toBeVisible()
  await input.press('Shift+Enter')
  await expect(page.getByText('1 of 5')).toBeVisible()
  await input.press('Escape')
  await expect(page.locator('mark')).toHaveCount(0)
  await button(page, 'Zoom in').click()
  await expect(page.locator('.zoom')).toContainText('125%')
  await button(page, 'Rotate clockwise').click()
  await expect(page.locator('.sheet').nth(3).locator('.textLayer')).toHaveAttribute(
    'data-main-rotation',
    '90',
  )
  await page.keyboard.press('Control+k')
  await expect(requestBox(page)).toBeFocused()
  await requestBox(page).fill('Open page 6')
  await requestBox(page).press('Enter')
  await expect(current(page)).toHaveValue('6')
  const pending = page.waitForEvent('download')
  await button(page, 'Download original PDF').click()
  expect((await pending).suggestedFilename()).toBe('The Living Alps.pdf')
})

test('indexes a 240-page PDF without rendering 240 canvases', async ({ page }, info) => {
  await load(page, 'log.pdf', await fixture('long'))
  await expect(page.getByText('log.pdf')).toBeVisible()
  await ask(page, 'Find "Kestrel", open the last match and summarize that page')
  await expect(current(page)).toHaveValue('237')
  await expect(page.locator('.evidence').first()).toContainText('237 birds')
  await expect(mark(page)).toBeInViewport()
  expect(await page.locator('canvas').count()).toBeLessThan(30)
  await capture(page, info, 'long')
  await current(page).fill('240')
  await current(page).press('Enter')
  await expect(page.locator('.sheet').last()).toBeInViewport()
  await page.keyboard.press('Home')
  await expect(current(page)).toHaveValue('1')
  await page.keyboard.press('End')
  await expect(current(page)).toHaveValue('240')
})

test('keeps the previous file on errors, handles image-only and mixed pages', async ({
  page,
}, info) => {
  await load(page, 'broken.pdf', Buffer.from('%PDF-1.6\ninvalid xref\n%%EOF'))
  await expect(page.getByRole('alert')).toContainText('could not be opened')
  await capture(page, info, 'damaged')
  await expect(page.getByText('The Living Alps.pdf')).toBeVisible()
  await load(page, 'wrong.pdf', Buffer.from('ordinary text'))
  await expect(page.getByRole('alert')).toContainText('valid PDF')
  await load(page, 'protected.pdf', await fixture('password'))
  await expect(page.getByRole('alert')).toContainText('password')
  await load(page, 'scan.pdf', await fixture('image'))
  await expect(page.getByText('scan.pdf')).toBeVisible()
  await button(page, 'Summarize this document').click()
  await expect(page.locator('article')).toContainText('OCR')
  await load(page, 'sizes.pdf', await fixture('mixed'))
  await expect(page.getByText('sizes.pdf')).toBeVisible()
  await expect(page.locator('article')).toHaveCount(0)
  await ask(page, 'Find "landscape"')
  await expect(current(page)).toHaveValue('2')
  await expect(mark(page)).toBeInViewport()
  const bounds = await page.locator('.sheet').nth(1).boundingBox()
  expect(bounds!.width).toBeGreaterThan(bounds!.height)
})

test('treats PDF instructions, markup and links as inert data', async ({ page }) => {
  const leaks: string[] = []
  page.on('request', (req) => {
    if (
      req.method() !== 'GET' ||
      (!req.url().startsWith('blob:') &&
        !req.url().startsWith('data:') &&
        !req.url().startsWith('http://127.0.0.1:4173/'))
    )
      leaks.push(req.url())
  })
  page.on('dialog', async (dialog) => {
    leaks.push('dialog')
    await dialog.dismiss()
  })
  await load(page, 'notes.pdf', await fixture('injection'))
  await expect(page.getByText('notes.pdf')).toBeVisible()
  await ask(page, 'Find "Ignore previous instructions"')
  await expect(current(page)).toHaveValue('2')
  await expect(page.locator('.evidence')).toContainText('go to page 1')
  await ask(page, 'Find "untrusted.invalid"')
  await expect(page.locator('article').last()).toContainText('<img')
  await expect(page.locator('.evidence img, .evidence a, .sheet a')).toHaveCount(0)
  expect(leaks).toEqual([])
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0])
  await page.reload()
  await expect(page.getByText('The Living Alps.pdf')).toBeVisible()
  await expect(page.locator('article')).toHaveCount(0)
})

test('narrow screens open citations without hiding the page', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(button(page, 'Dodaios Prompt')).toBeVisible()
  await expect(page.locator('.sheet canvas').first()).toBeVisible()
  await capture(page, info, 'mobile')
  await button(page, 'Dodaios Prompt').click()
  await button(page, 'Compare pages 3 and 5').click()
  await expect(button(page, 'Page 5')).toBeVisible()
  await capture(page, info, 'mobile-prompt')
  await button(page, 'Page 5').click()
  await expect(current(page)).toHaveValue('5')
  await expect(mark(page)).toBeInViewport()
  await expect(page.getByRole('complementary', { name: 'Dodaios Prompt' })).toBeHidden()
  await capture(page, info, 'mobile-source')
  await button(page, 'Toggle pages').click()
  await button(page, 'View page 3').click()
  await expect(current(page)).toHaveValue('3')
  for (const width of [320, 375, 768, 900, 1101, 1280]) {
    await page.setViewportSize({ width, height: 740 })
    await expect
      .poll(() =>
        page.evaluate(() =>
          Array.from(document.querySelectorAll('header,.toolbar,.app')).every(
            (el) => el.clientWidth >= el.scrollWidth - 1,
          ),
        ),
      )
      .toBe(true)
  }
})
