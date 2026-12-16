# PDF Reader

[![PDF Reader CI](https://github.com/Dodaios/PDF-Reader/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Dodaios/PDF-Reader/actions/workflows/ci.yml)
[Apache 2.0](LICENSE)

Read a PDF, ask a question and jump from the answer to the highlighted source. **Dodaios Prompt** can chain document tasks in English. A browser, an account-free local search agent and a fictional field report are enough to try the full reading workflow.

![PDF Reader with thumbnails, the illustrated cover of The Living Alps and the prompt panel](docs/screenshots/desktop.png)

## Run it

Use Node.js 24 LTS and npm. The same commands work in PowerShell, Terminal and a Linux shell.

```sh
git clone https://github.com/Dodaios/PDF-Reader.git
cd PDF-Reader
npm ci
npm run build
npm start
```

Open [the reader on this computer](http://127.0.0.1:4173/). Keep the server running for the first load. The build generates the sample PDF, icons, locally served fonts and PDF.js resources. There are no API keys or provider accounts to configure.

Use **Open PDF** or drop a file on the reader. **More options → Open sample PDF** restores *The Living Alps*. The Download button saves the original PDF. Bookmarks, the last 30 turns and highlights belong to the current tab and document. Reloading or replacing the document clears them.

### Install and use offline

In a browser that supports [web app installation](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable), choose **Install** or **Add to Home Screen** from the browser menu. Browser support and menu names vary. Allow the initial download to finish. The production service worker caches the application, PDF resources and public sample. Reopen the app offline and pick a local file again. Browser storage eviction may require a new online load.

For a separate device, serve the contents of `dist/` at the root of a dedicated HTTPS origin. The loopback URL only works on the machine running the server. Use a static file host that serves JavaScript modules and WebAssembly with the correct MIME types. Do not expose the development or preview server to the network.

## Try Dodaios Prompt

Start with the included eight-page report. Its illustration, field notes and measurements are synthetic. On narrow screens, open **Dodaios Prompt** at the bottom. Select a page chip to return to the exact passage.

| Ask in the sample | What to check |
| --- | --- |
| Find “ibex” and open the second match | Five matches. Page 4 opens with the second occurrence selected. |
| Next match | The selection advances within the same result set. |
| Find “ibex”, open the last match and summarize that page | The agent reads eight pages, selects match five and extracts passages from page 7. |
| How far did the glacier retreat? | The first quote gives 42 metres. Select **Page 3** to check it. |
| Compare pages 3 and 5 | Jump between the glacier observation and the first bloom. |
| Summarize pages 2–5 in three bullet points | Read up to three passages from the specified range. |
| Clear highlights | The marks disappear. Older citations still reopen their source. |

![A multi-step prompt with search highlights and page citations](docs/screenshots/agent.png)

<p>
  <img src="docs/screenshots/mobile.png" width="30%" alt="Narrow reading layout">
  <img src="docs/screenshots/mobile-prompt.png" width="30%" alt="Comparing two pages on a narrow screen">
  <img src="docs/screenshots/mobile-source.png" width="30%" alt="Selected page 5 citation in the document">
</p>

### Keyboard

| Keys | Action |
| --- | --- |
| Ctrl or Command + O, F, K | Open a PDF, search text, focus the prompt |
| Enter / Shift + Enter in search | Next / previous match |
| Left / Right, Page Up / Page Down | Previous / next page |
| Home / End | First / last page |
| − / + / 0 | Zoom out / in / automatic |
| R / B | Rotate clockwise / toggle a bookmark |
| Esc / ? | Dismiss or clear / show shortcuts |

## How answers work

The default agent is deterministic. The [planner](src/agent/planner.ts) interprets the user's English request as a sequence of bounded actions. The [executor](src/agent/run.ts) resolves later steps against previous results. It searches selectable text, ranks sentences by matching terms and position, chooses passages from different pages, and tracks exact offsets for highlights. Summaries are extracts. Comparisons show representative passages per page. Quotation marks request literal, case-insensitive search. Unquoted questions use keyword retrieval and can miss synonyms or pick irrelevant passages.

This path works without Dodaios Desktop, an LLM, an internet connection after installation or a paid service. The two integrations below are optional and independent.

### Receive tasks from Dodaios Desktop

This project implements the public [Dodaios MCP connection contract](https://github.com/Dodaios/Dodaios/blob/main/docs/product/extend-and-automate/mcp-connections.md) using the [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk). The browser agent in this repository is separate from the desktop assistant. The bridge has one tool, `pdf_reader_prompt`. It can propose an English task for review. It has no document readback channel.

1. Complete the production build. Find the absolute script path with `node -p "require('node:path').resolve('scripts/dodaios.mjs')"`.
2. In **Dodaios → MCPs → mcp.json**, add the entry under your existing `mcpServers`. Replace the example path. On Windows use forward slashes or escaped backslashes. Keep a path containing spaces as one argument.

```json
{
  "mcpServers": {
    "pdf-reader": {
      "command": "node",
      "args": ["/absolute/path/to/PDF-Reader/scripts/dodaios.mjs"],
      "enabled": false
    }
  }
}
```

3. Save, review the command and enable it. Dodaios starts the local stdio server. Open [the bridge tab](http://127.0.0.1:4174/#dodaios) on the same machine and choose a PDF. Use one connected tab. The regular reader on port 4173 stays independent.
4. Ask Dodaios to call `pdf_reader_prompt` with `{"request":"Find the last occurrence of 'ibex'"}`. Review the request and choose **Run in reader** or **Dismiss**. The tool reports delivery for review. The answer stays in the reader, and the assistant receives no file name, document text or results.

Use this optional channel only on a trusted local machine. The loopback event stream is single-client and does not authenticate other local processes. Do not include private content in the task sent through Dodaios. Its own configured provider and billing rules apply separately. Disable the MCP connection in Dodaios to stop the bridge.

### Optional answer with a local model

On the loopback reader, a response with citations offers **Answer with Ollama**. Use an existing local [Ollama](https://docs.ollama.com/faq) server on `127.0.0.1:11434` with a downloaded GGUF chat model supporting [structured output](https://docs.ollama.com/capabilities/structured-outputs). Run the service in local-only mode and trust its configuration before sharing text. The reader installs no models and sends no credentials.

1. Choose **List local models** to inspect installed models. Select one.
2. **Generate answer** sends the current question and up to 600 characters from each cited passage to that service once. No file bytes, file name, earlier turns or tools are sent. Remote and cloud tags are rejected.
3. Check generated prose against the quotes. Only valid excerpt IDs become page buttons. The reader cannot guarantee that a model's claims follow from those excerpts. Cancellation, timeouts and invalid references leave the original evidence available.

## Privacy and limits

- The default reader works in memory. It has no analytics, remote fonts, accounts or PDF upload endpoint. The service worker uses an explicit build-time list. User documents and chat content never enter its cache.
- Treat every document as untrusted. Only typed or explicitly accepted requests enter the planner. PDF text, model output and filenames render as text. No PDF scripting, embedded web content, link activation, attachment execution or model tool calls are enabled. Do not follow instructions in untrusted passages. Keep your browser and [PDF.js](https://github.com/mozilla/pdf.js) updated.
- Image-only scans display but require separate OCR for text tasks. Password-protected files need an unlocked copy. Malformed files may fail to open or render. The reader preserves the previous document if opening fails.
- PDF reading order, columns, ligatures, hyphenation and unusual fonts can affect search and highlight accuracy. Page numbers count physical PDF pages starting at 1. This is a viewer, with no form editing, signature validation or saved annotations.
- Limits include 128 MiB, 3,000 pages, 500,000 extracted characters on a page and a roughly 12-million-character document index. Large images and extreme page dimensions may be omitted. Results can be incomplete if extraction fails. Only nearby pages get canvases, but complex documents can still consume significant memory.
- A request uses at most 1,000 characters and ten clauses. A search retains up to 2,000 matches and previews five. A comparison covers up to six pages. Verify the highlighted source before relying on an answer.

## Develop and verify

```sh
npm run dev
```

The development server regenerates the sample and serves source modules. Run the following separately to test the production build.

```sh
npm test
npm run build
npx playwright install chromium firefox webkit
npm run e2e
```

On Linux use `npx playwright install --with-deps chromium firefox webkit` if system libraries are missing. The build includes strict TypeScript checking. Playwright starts the preview on port 4173 or reuses a local preview. Test PDF files are generated in memory. Never commit private PDFs, screenshots or traces.

[CI](.github/workflows/ci.yml) runs Chromium on Windows and Linux, Firefox on Linux and WebKit on macOS. Tests cover a [240-page log](docs/screenshots/long.png), malformed and locked files, image-only and mixed-size pages, hostile content, navigation, keyboard controls, responsive layouts, citation jumps, the real stdio bridge and offline reload. Ollama tests use controlled responses. Chromium also checks installability. CI artifacts contain synthetic screenshots and failure traces for seven days. Browser viewport tests do not establish native Android, iOS or Safari compatibility.

## License

[Apache License 2.0](LICENSE). The build copies the licenses for PDF.js, React, React DOM, Lucide, Geist, DM Sans and DM Serif Display into `dist/`. Additional PDF resource licenses travel with their respective directories.
