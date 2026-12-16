import { test, expect } from '@playwright/test'

// Route interception must own every request, including in WebKit. Offline
// behavior with the real service worker is exercised in integration.spec.ts.
test.use({ serviceWorkers: 'block' })

test('only sends cited excerpts after opt-in and validates model sources', async ({ page }) => {
  const paths: string[] = []
  const local = { name: 'fixture:latest', details: { format: 'gguf' } }
  let valid = false
  let remote = false
  let payload = ''
  await page.route('http://127.0.0.1:11434/api/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    paths.push(path)
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Private-Network': 'true',
    }
    if (req.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 })
    if (path === '/api/tags')
      return route.fulfill({
        headers,
        json: {
          models: [
            local,
            { ...local, name: 'model:cloud' },
            { ...local, name: 'remote', remote_host: 'cloud' },
          ],
        },
      })
    if (path === '/api/show')
      return route.fulfill({
        headers,
        json: { ...local, remote_host: remote ? 'cloud' : undefined, capabilities: ['completion'] },
      })
    payload = req.postData()!
    const content = JSON.stringify({
      answer: 'The first bloom was earlier. <img src=x>',
      sources: valid ? [1] : [9000],
    })
    await route.fulfill({ headers, json: { done: true, message: { content } } })
  })
  await page.goto('/')
  await page.getByText('Compare pages 3 and 5').click()
  await page.getByText('Answer with Ollama').click()
  expect(paths).toEqual([])
  await page.getByText('List local models').click()
  await expect(page.getByLabel('Local model').locator('option')).toHaveText(['fixture:latest'])
  expect(payload).toBe('')
  remote = true
  await page.getByText('Generate answer').click()
  await expect(page.getByRole('alert')).toContainText('No verified')
  expect(payload).toBe('')
  remote = false
  await page.getByText('Generate answer').click()
  await expect.poll(() => payload.length).toBeGreaterThan(0)
  await expect(page.getByRole('alert')).toContainText('No verified')
  expect(payload).toContain('42 metres')
  expect(payload).toContain('11 days')
  expect(payload).not.toContain('ibex')
  expect(payload).not.toContain('.pdf')
  expect(JSON.parse(payload)).not.toHaveProperty('tools')
  valid = true
  await page.getByText('Generate answer').click()
  await expect(page.locator('.model p')).toContainText('earlier')
  await expect(page.locator('.model img')).toHaveCount(0)
  await page.locator('.model').getByText('Page 5').click()
  await expect(page.getByLabel('Page number')).toHaveValue('5')
})
