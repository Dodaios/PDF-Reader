# PDF Reader

[![PDF Reader CI](https://github.com/Dodaios/PDF-Reader/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Dodaios/PDF-Reader/actions/workflows/ci.yml)
[Apache 2.0](LICENSE)

Read a PDF, ask a question and jump from the answer to the highlighted source. Use **Dodaios Prompt** to rewrite a selection, preview the actual PDF change and export an edited copy. The local reader can search and make literal replacements offline. Choose Ollama or Codex with ChatGPT for language-model editing and answers.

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

Open [the reader on this computer](http://127.0.0.1:4173/). Keep the server running for the first load and whenever you use Codex. The build generates the sample PDF, icons, locally served fonts and PDF.js resources. The default local agent works without an account or API keys. For model-written answers, [choose Ollama or Codex](#choose-an-answer-model).

Use **Open PDF** or drop a file on the reader. **More options → Open sample PDF** restores *The Living Alps*. The Download button saves the original PDF. **Export PDF** saves the current edited copy. Save your changes before reloading or switching documents. Bookmarks, undo history, the last 30 turns and highlights are local to the current tab and document.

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

## Edit a PDF with the selected model

1. In **Dodaios Prompt**, click **Local agent** and [select Ollama or Codex](#choose-an-answer-model). Ask `How many monitoring stations does the route connect?` in the sample. Page 2 says 12.
2. Select **12 monitoring stations** on the page and ask `Rewrite the selected text to say exactly "15 monitoring stations"`. Alternatively, use `Replace "12 monitoring stations" with "15 monitoring stations" on page 2` without selecting anything. **Edit a passage** fills in an example. For a descriptive request such as `Rewrite the sentence about monitoring stations more clearly`, choose the intended passage from the local matches.
3. Check the instruction and passage. **Propose with Ollama** sends them and the page number to your local model. **Send to Codex once** sends that same information to OpenAI under your ChatGPT account. Neither action applies the edit. For literal replacements in **Reader** mode, use **Preview replacement** without a model.
4. Compare the original and proposed text and rendered page details. Choose **Discard** to leave the document untouched or **Apply edit** to change the working copy. A model can propose plain text only. It cannot change the target, run a command, approve a change or export a file.
5. Ask the same question again. The new answer should cite 15 stations on page 2. Applying and undoing edits rebuilds the text index and clears stale answers and search results. The model stays selected. Each new provider request requires its own approval.
6. Use **Export PDF** to download `The Living Alps-edited.pdf`. **Undo** or Ctrl/Command + Z outside a text field restores the previous version. The reader keeps up to eight undo steps. The original download stays available.

![PDF edit preview with the original and proposed page details](docs/screenshots/edit-preview.png)

[Ollama selection review](docs/screenshots/edit-ollama.png) · [Codex excerpt review](docs/screenshots/edit-codex.png) · [Updated answer and citation](docs/screenshots/edit-answer.png) · [Mobile preview](docs/screenshots/edit-mobile.png)

For a free-form edit, select the sentence starting with “The most visible shift” on page 2 and ask `Rephrase the selected sentence in plain English. Keep it roughly the same length.` [See a real Ollama rewrite](docs/screenshots/edit-rewrite.png). If a proposal is too long, too short or unchanged, **Adjust the replacement locally** lets you refine it and preview again without sending more text.

### What can be edited

The editor rewrites the PDF text-showing instructions in the page content stream. It keeps matching words in place where possible, reuses available glyph codes and adjusts text width to preserve adjacent content. A standard substitute font may be needed for new glyphs. The preview flags this. Before approval, the reader reopens the candidate, checks the extracted page against the intended replacement, checks page count and dimensions, and renders both versions.

Edits are bounded to one passage on one page, up to 600 characters in a PDF up to 32 MiB. Short horizontal text runs in common Type 1, TrueType and Identity-H fonts are the best fit. Up to six compatible runs may be changed together. Long rewrites, large gaps, mixed styles, complex positioning, shared streams, some tagged content, vertical text, scans, protected or signed documents and unsupported encodings can be refused. Select a smaller passage or try a closer-length replacement. The editor does not reflow an entire document, update other occurrences automatically or edit text inside images.

This feature is unsuitable for secure redaction. Other copies of a phrase can exist in metadata, attachments, images, annotations or elsewhere in the PDF. Verify output in an independent reader before distributing it.

### Keyboard

| Keys | Action |
| --- | --- |
| Ctrl or Command + O, F, K | Open a PDF, search text, focus the prompt |
| Enter / Shift + Enter in search | Next / previous match |
| Left / Right, Page Up / Page Down | Previous / next page |
| Home / End | First / last page |
| − / + / 0 | Zoom out / in / automatic |
| R / B | Rotate clockwise / toggle a bookmark |
| Ctrl or Command + Z | Undo an applied edit outside a text field |
| Esc / ? | Dismiss or clear / show shortcuts |

## How answers work

The default agent is deterministic. The [planner](src/agent/planner.ts) interprets the user's English request as a sequence of bounded actions. The [executor](src/agent/run.ts) resolves later steps against previous results. It searches selectable text, ranks sentences by matching terms and position, chooses passages from different pages, and tracks exact offsets for highlights. Summaries are extracts. Comparisons show representative passages per page. Quotation marks request literal, case-insensitive search. Unquoted questions use keyword retrieval and can miss synonyms or pick irrelevant passages.

This path works without Dodaios Desktop, an LLM, an internet connection after installation or a paid service. Model answers and the desktop task bridge are independent options.

## Choose an answer model

Open **Dodaios Prompt** and click **Local agent** under the question box. The picker shows **Reader**, **Ollama** and **Codex**. Choosing a provider checks its connection without sending PDF text. Select an available model. The selection applies to this document until you change it, switch files or reload. Click the model name to change it, refresh the list or choose **Reader → Use local agent**.

| Choice | Where the work runs | What you approve |
| --- | --- | --- |
| Reader | Browser, including offline | No model requests |
| Ollama | Your local Ollama server | **Generate locally** sends the question and checked passages to this computer |
| Codex | OpenAI through the signed-in Codex CLI | **Send to Codex once** shares the question and checked passages with OpenAI using your ChatGPT plan |

Try **How far did the glacier retreat?** in *The Living Alps*. The reader first searches locally. The review shows the question and exact excerpts, each with a page number. Uncheck anything you want to exclude, then confirm. The model receives up to six excerpts of at most 600 characters each, their page numbers and reference IDs, together with the question and fixed answer instructions. File bytes, filename, metadata, previous turns and unchecked text are excluded. Check the question itself for sensitive information.

The generated answer has clickable page references above the original evidence. **Page 3** should take you to the highlighted **42 metres** sentence. Try `How far did the glacier retreat and when did the first crocuses open?` for a question spanning pages 3 and 5. Select text and ask `What does this passage mean?` to focus on that selection.

The reader searches across the current text index. Requests with insufficient matches stay local. The model can abstain if the approved evidence is inadequate. The reader maps source IDs to the approved subset, checks for unsupported numbers and explicit page references, and requires text overlap. These checks cannot prove the meaning of every claim. Inspect the cited passages, especially with ambiguous language, tables or incomplete extraction. Model output never becomes a navigation instruction or executable markup. Invalid source IDs, timeouts and connection failures leave the original passages available. Cancel stops waiting and requests cancellation. It cannot recall information already sent.

![Reviewing a single approved excerpt before using the ChatGPT subscription](docs/screenshots/codex-review.png)

[Model picker on a narrow screen](docs/screenshots/model-picker.png) · [Choosing one passage on a narrow screen](docs/screenshots/mobile-review.png)

### Ollama on this device

1. Install [Ollama](https://ollama.com/download) and open it. If you run it from a terminal, start `ollama serve` once. Use a trusted local server at `127.0.0.1:11434`. See [Ollama's local-only settings](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features) to disable its cloud features.
2. Check `ollama list`. Use a local GGUF chat model that fits your available memory and supports [structured output](https://docs.ollama.com/capabilities/structured-outputs). If you need a small model and want to download it, one example is `ollama pull qwen3:1.7b`. The reader never downloads a model or launches a service.
3. Choose **Ollama**, refresh the list and select the installed model. Cloud tags and models marked remote are excluded. The reader rechecks the tag and its completion capability before generation. **Ollama connected** confirms model discovery. Successful generation also requires a completed model response with valid sources.

[See the live local answer](docs/screenshots/ollama-answer.png)

### Codex with a ChatGPT subscription

1. Install or update the [official Codex CLI](https://developers.openai.com/codex/cli/) on the same computer. For an npm installation, run `npm install -g @openai/codex`. Check `codex --version`. This integration was exercised with CLI 0.177.1.
2. Run `codex login status`. If needed, run `codex login` and choose **Sign in with ChatGPT** in the browser. Where enabled, `codex login --device-auth` is the [official device-code alternative](https://developers.openai.com/codex/auth/). Complete sign-in in Codex. Never paste passwords, keys, device codes or token files into the reader.
3. Start or restart `npm start` after installing the CLI, open the loopback reader and choose **Codex**. Once **ChatGPT connected** appears, select a visible model. Hover over the model name to see its ID. Model availability and usage limits depend on your ChatGPT account and workspace.
4. Review the excerpts before each request. The local host checks the signed-in account, usage window and model catalog with the [Codex app server](https://developers.openai.com/codex/app-server/). It requests a single [ephemeral, read-only Codex execution](https://developers.openai.com/codex/noninteractive/) in a temporary directory, with user configuration, project instructions, shell tools, web search, hooks, plugins and memories disabled for the answer. Only Codex manages credentials. The bridge excludes API keys from the child environment and requires ChatGPT authentication. It has no paid API or alternative provider fallback.

If the CLI is signed out, uses another sign-in method, cannot verify allowance or reports a limit, the reader stops. Check the CLI and your account, then **Refresh models** or return to **Reader**. The reader never buys credits. ChatGPT usage and workspace policies still apply. The model can make mistakes even with valid references.

[See the live subscription answer](docs/screenshots/codex-answer.png)

**Host boundary.** Use a trusted checkout and CLI installation. The local server binds to IPv4 loopback. It restricts browser requests to its own origin, requires a confirmation field and accepts a bounded payload. It cannot authenticate other programs running on the same machine. Do not expose it through a network proxy or run it on an untrusted shared host. The Vite development server and static HTTPS deployments have no subscription bridge. The model picker requires a loopback reader. Plain reading and local search still work in a static deployment.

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

## Privacy and limits

- The default reader works in memory. It has no analytics, remote fonts, accounts or PDF upload endpoint. The service worker uses an explicit build-time list. User documents and chat content never enter its cache.
- Treat every document as untrusted. Only typed or explicitly accepted requests enter the planner. PDF text, model output and filenames render as text. No PDF scripting, embedded web content, link activation, attachment execution or model tool calls are enabled. Do not follow instructions in untrusted passages. Keep your browser and [PDF.js](https://github.com/mozilla/pdf.js) updated.
- Image-only scans display but require separate OCR for text tasks. Password-protected files need an unlocked copy. Malformed files may fail to open or render. The reader preserves the previous document if opening fails.
- PDF reading order, columns, ligatures, hyphenation and unusual fonts can affect search and highlight accuracy. Page numbers count physical PDF pages starting at 1. Form editing, signature validation and saved annotations are outside the editor's scope.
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

On Linux use `npx playwright install --with-deps chromium firefox webkit` if system libraries are missing. The build includes strict TypeScript checking. Playwright starts a clean test host on port 4193. The normal reader on port 4173 can remain open. Test PDFs are synthetic. Never commit private PDFs, screenshots or traces.

[CI](.github/workflows/ci.yml) runs Chromium on Windows and Linux, Firefox on Linux and WebKit on macOS. Tests cover a [240-page log](docs/screenshots/long.png), malformed and locked files, image-only and mixed-size pages, hostile content, navigation, keyboard controls, responsive layouts, citation jumps, the real stdio bridge and offline reload. Both model providers use controlled responses in CI. Chromium also checks installability. CI artifacts contain synthetic screenshots and failure traces for seven days. Browser viewport tests do not establish native Android, iOS or Safari compatibility.

### Optional live verification

After the production build and Chromium installation, run either check from a trusted checkout. Use an ID listed by your provider. The examples below use the models exercised in Windows Chromium. The Codex command explicitly approves a single public sample question and the glacier sentence on page 3 for OpenAI and uses subscription allowance.

```sh
node scripts/verify-live.mjs ollama qwen3:1.7b --local-only
node scripts/verify-live.mjs codex gpt-6.2-sol --share-public-excerpt
```

The [manual check](scripts/verify-live.mjs) starts a separate loopback reader and a clean browser context. It checks the PDF bytes, verifies the exact selected excerpt before forwarding, looks for 42 in the answer and follows the citation from page 2 to the marked sentence on page 3. It saves screenshots and a JSON record under `tmp/live-ollama/` or `tmp/live-codex/`. These directories stay outside Git. Actual wording can vary.

The [Ollama run](docs/verification/ollama.json) and [Codex run](docs/verification/codex.json) record the same public PDF digest, the approved question and excerpt, the browser request paths, the actual answer and the marked source. Both checks ran on Windows 11 with Chromium. The other OS and browser combinations in CI exercise the application with simulated provider responses.

### Repeat the live edit and independent verification

The following optional checks each make three model requests on the public sample. They ask about a fact, propose a replacement, approve it in the test browser, ask the question again, follow both citations, export the edited and original PDFs and undo. The Codex command authorizes sharing the fixed public questions and excerpts with OpenAI and uses plan allowance. The test checks the outbound payloads before forwarding. The Ollama check uses a browser selection. The Codex check uses an identified passage.

```sh
node scripts/verify-edit.mjs ollama qwen3:1.7b --local-only
node scripts/verify-edit.mjs codex gpt-6.2-sol --share-public-excerpts
```

In a Python environment, run the independent check for either output folder. It opens both downloads in PDFium and pypdf. It checks every page's dimensions and text, then compares every rendered pixel at double resolution. The test permits differences only around the replaced number on page 2. It also writes PNG renders and a JSON report. Linux Chromium CI runs the same check on its offline browser export.

```sh
python -m pip install pypdfium2==5.15.2 pypdf==7.4.0 pillow==13.0.0
python scripts/verify-export.py tmp/edit-ollama
python scripts/verify-export.py tmp/edit-codex
```

See the live [Ollama record](docs/verification/edit-ollama.json), [Codex record](docs/verification/edit-codex.json) and [independent page checks](docs/verification/export.json). The live provider runs used Chromium on Windows. The automated provider tests use controlled responses.

## License

[Apache License 2.0](LICENSE). The build copies the licenses for PDF.js, @cantoo/pdf-lib, React, React DOM, Lucide, Geist, DM Sans and DM Serif Display into `dist/`. Additional PDF resource licenses travel with their respective directories.
