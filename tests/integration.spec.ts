import { test, expect } from '@playwright/test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { resolve } from 'node:path'

test('offers a Dodaios task for review over stdio without returning PDF text', async ({
  page,
  request,
}) => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [resolve('scripts/dodaios.mjs'), '0'],
  })
  const client = new Client({ name: 'reader-integration-test', version: '1' })
  try {
    await client.connect(transport)
    expect((await client.listTools()).tools.map((t) => t.name)).toEqual(['pdf_reader_prompt'])
    const send = () =>
      client.callTool({
        name: 'pdf_reader_prompt',
        arguments: { request: 'Find "ibex", open the last match and summarize that page' },
      })
    const offline = await send()
    expect(offline.isError).toBe(true)
    const url = JSON.stringify(offline.content).match(/http:\/\/127\.0\.0\.1:\d+\/#dodaios/)![0]
    const endpoint = new URL('/dodaios/requests', url).href
    expect(
      (
        await request.get(endpoint, {
          headers: { Origin: 'https://untrusted.invalid', Accept: 'text/event-stream' },
        })
      ).status(),
    ).toBe(403)
    expect((await request.post(endpoint)).status()).toBe(405)
    await page.goto(url)
    await expect(page.getByText('Dodaios connected', { exact: false })).toBeVisible()
    const result = await send()
    expect(result.content).toEqual([
      { type: 'text', text: 'Proposed for review in PDF Reader. The answer stays in that tab.' },
    ])
    const run = page.getByRole('button', { name: 'Run in reader' })
    await expect(run).toBeVisible()
    await expect(page.getByLabel('Page number')).toHaveValue('1')
    await page.getByRole('button', { name: 'Dismiss', exact: true }).click()
    await expect(run).toHaveCount(0)
    await expect(page.locator('article')).toHaveCount(0)
    await send()
    await run.click()
    await expect(page.getByLabel('Page number')).toHaveValue('7')
    await expect(page.locator('.evidence').first()).toContainText('Protect the crossings')
    await expect(page.locator('mark.current').first()).toBeInViewport()
  } finally {
    await page.close()
    await client.close()
  }
})

test('loads the installed shell offline and searches a PDF', async ({
  page,
  context,
  browserName,
}) => {
  await page.goto('/')
  const manifest = await page.evaluate(async () => {
    const link = document.querySelector<HTMLLinkElement>('link[rel=manifest]')!
    return (await fetch(link.href)).json()
  })
  expect(manifest.display).toBe('standalone')
  expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(['192x192', '512x512'])
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  if (browserName === 'chromium') {
    const cdp = await context.newCDPSession(page)
    const result = await cdp.send('Page.getInstallabilityErrors')
    expect(result.installabilityErrors).toEqual([])
  }
  await context.setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'Extract key figures' }).click()
  await expect(page.locator('.evidence').first()).toContainText('42 metres')
  await expect(page.locator('mark.current').first()).toBeInViewport()
  await page
    .getByLabel('Ask Dodaios Prompt')
    .fill('Replace "12 monitoring stations" with "15 monitoring stations"')
  await page.getByRole('button', { name: 'Send prompt' }).click()
  await page.getByRole('button', { name: 'Preview replacement' }).click()
  await page.getByRole('button', { name: 'Apply edit' }).click()
  await expect(page.getByRole('button', { name: 'Export PDF' })).toBeVisible()
  await expect(page.locator('.sheet').nth(1)).toContainText('15 monitoring stations')
})
