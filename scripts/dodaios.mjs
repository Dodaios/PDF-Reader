// Optional, one-way MCP integration. Only a stdio client can propose a task.
// The MCP tool has no way to retrieve a PDF, text or an answer.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { serve } from './host.mjs'
import { z } from 'zod'

const { app, listener, host } = await serve(Number(process.argv[2] ?? 4174))
const url = 'http://' + host + '/#dodaios'
let recipient
app.get('/dodaios/requests', (req, res) => {
  if (
    req.headers.accept !== 'text/event-stream' ||
    (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')
  )
    return res.sendStatus(403)
  if (recipient) return res.sendStatus(409)
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
  res.write(': ready\n\n')
  recipient = res
  res.on('close', () => {
    if (recipient === res) recipient = undefined
  })
})

const mcp = new McpServer({ name: 'dodaios-pdf-reader', version: '1.0.0' })
mcp.registerTool(
  'pdf_reader_prompt',
  {
    description:
      'Propose an English task in PDF Reader, for example Find "water", open the last match and summarize that page. The person reviews it in the reader. No PDF text or answer comes back. Never claim it has run.',
    inputSchema: { request: z.string().trim().min(1).max(1000) },
  },
  async ({ request }) => {
    if (!recipient || recipient.destroyed)
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: 'Open ' + url + ' and choose a PDF, then try again. No request was sent.',
          },
        ],
      }
    recipient.write('data: ' + JSON.stringify(request) + '\n\n')
    return {
      content: [
        { type: 'text', text: 'Proposed for review in PDF Reader. The answer stays in that tab.' },
      ],
    }
  },
)
mcp.server.onclose = () => {
  recipient?.end()
  listener.close()
  listener.closeAllConnections()
}
await mcp.connect(new StdioServerTransport())
