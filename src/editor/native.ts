import {
  PDFDocument,
  PDFArray,
  PDFDict,
  PDFName,
  PDFRawStream,
  StandardFonts,
  decodePDFRawStream,
  type PDFPage,
} from '@cantoo/pdf-lib'
import {
  decodeShow,
  locate,
  requireLayout,
  rewrite,
  splitLines,
  textOperators,
  widthOf,
  type Code,
  type Display,
  type Run,
} from './content.ts'
import type { Evidence } from '../agent/document.ts'

const key = PDFName.of
function streams(page: PDFPage) {
  const contents = page.node.Contents()
  if (!contents) return []
  if (contents instanceof PDFArray) return contents.asArray().map((r) => page.doc.context.lookup(r))
  return [contents]
}

function unitSize(font: PDFDict) {
  const kind = font.get(key('Subtype'))?.toString()
  if (kind === '/Type0') {
    requireLayout(font.get(key('Encoding'))?.toString() === '/Identity-H')
    return 2
  }
  requireLayout(kind === '/TrueType' || kind === '/Type1')
  return 1
}

function fallbackFamily(name: string) {
  const bold = /bold|black/i.test(name)
  const italic = /italic|oblique/i.test(name)
  if (/times|serif/i.test(name) && !/sans/i.test(name))
    return bold
      ? italic
        ? StandardFonts.TimesRomanBoldItalic
        : StandardFonts.TimesRomanBold
      : italic
        ? StandardFonts.TimesRomanItalic
        : StandardFonts.TimesRoman
  if (/courier|mono/i.test(name))
    return bold
      ? italic
        ? StandardFonts.CourierBoldOblique
        : StandardFonts.CourierBold
      : italic
        ? StandardFonts.CourierOblique
        : StandardFonts.Courier
  return bold
    ? italic
      ? StandardFonts.HelveticaBoldOblique
      : StandardFonts.HelveticaBold
    : italic
      ? StandardFonts.HelveticaOblique
      : StandardFonts.Helvetica
}

// Prefer codes observed in the original font. A subset may lack new glyphs.
// In that case use an isolated standard-font resource for the changed run only.
async function encoder(page: PDFPage, fonts: PDFDict, runs: Run[], name: string, value: string) {
  const glyphs = new Map<string, Code>()
  for (const run of runs) {
    if (run.style.font !== name) continue
    for (const c of run.codes) if (c.text && c.width > 0) glyphs.set(c.text, c)
  }
  if ([...value].every((c) => glyphs.has(c))) {
    return { encode: (s: string) => [...s].map((c) => glyphs.get(c)!), substitute: undefined }
  }
  const family = fallbackFamily(
    fonts.lookup(key(name), PDFDict).get(key('BaseFont'))?.toString() ?? '',
  )
  const fallback = await page.doc.embedFont(family)
  const resources = page.node.Resources()!.clone()
  const isolated = fonts.clone()
  const fontKey = isolated.uniqueKey('ReaderFont')
  isolated.set(fontKey, fallback.ref)
  resources.set(key('Font'), isolated)
  page.node.set(key('Resources'), resources)
  for (const text of new Set(value)) {
    try {
      const width = fallback.widthOfTextAtSize(text, 1000)
      glyphs.set(text, { width, text, hex: fallback.encodeText(text).toString() })
    } catch {
      throw Error(
        'The original font lacks a character and the available substitute cannot encode it. Try simpler text.',
      )
    }
  }
  return {
    encode: (s: string) => [...s].map((c) => glyphs.get(c)!),
    substitute: fontKey.toString(),
  }
}

function concatenate(chunks: Uint8Array[]) {
  const result = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0))
  let p = 0
  for (const c of chunks) {
    result.set(c, p)
    p += c.length
  }
  return result
}

export async function replaceText(
  bytes: Uint8Array,
  pageText: string,
  target: Evidence,
  value: string,
  displays: Display[],
) {
  requireLayout(
    pageText.slice(target.start, target.end) === target.quote,
    'The passage has changed. Select it again.',
  )
  requireLayout(
    value.length > 0 && value.length <= 600 && !/[\p{Cc}\p{Cf}]/u.test(value),
    'Use a plain-text replacement of 1–600 characters.',
  )
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: true })
  requireLayout(!doc.isEncrypted, 'Encrypted PDFs cannot be edited.')
  requireLayout(
    !doc.catalog.has(key('Perms')) &&
      !doc.context
        .enumerateIndirectObjects()
        .some(
          ([, obj]) =>
            obj instanceof PDFDict &&
            (obj.has(key('ByteRange')) ||
              obj.get(key('FT'))?.toString() === '/Sig' ||
              obj.get(key('Type'))?.toString() === '/Sig'),
        ),
    'Signed documents and signature forms cannot be edited.',
  )
  const page = doc.getPage(target.page - 1)
  const resources = page.node.Resources()
  const fonts = resources?.lookupMaybe(key('Font'), PDFDict)
  requireLayout(fonts)
  const input = streams(page)
  requireLayout(input.length > 0 && new Set(input).size === input.length)
  for (const other of doc.getPages()) {
    if (other.ref !== page.ref)
      requireLayout(
        !streams(other).some((s) => input.includes(s)),
        'This page shares drawing instructions with another page. The edit was stopped.',
      )
  }
  const chunks = input.map((stream) => {
    requireLayout(stream instanceof PDFRawStream)
    return decodePDFRawStream(stream).decode()
  })
  const raw = concatenate(chunks.flatMap((c) => [c, new Uint8Array([10])]))
  const ops = textOperators(raw)
  requireLayout(ops.length === displays.length)
  const runs = ops.map((op, i) => {
    const font = fonts.lookup(key(op.style.font), PDFDict)
    return { ...op, codes: decodeShow(op, displays[i], unitSize(font)) }
  })
  // Keep matching words in their original font, even if a changed character
  // requires a substitute. Retain the full span if trimming would delete it.
  const words = [...target.quote.matchAll(/\S+/g)]
  const nextWords = value.split(' ')
  const limit = Math.min(words.length, nextWords.length) - 1
  let first = 0,
    last = 0
  while (first < limit && words[first][0] === nextWords[first]) first++
  while (
    first + last < limit &&
    words[words.length - last - 1][0] === nextWords[nextWords.length - last - 1]
  )
    last++
  requireLayout(words.length > 0)
  const from = target.start + words[first].index
  const to = target.start + (last ? words[words.length - last].index : target.quote.length)
  let change = nextWords.slice(first, nextWords.length - last).join(' ')
  requireLayout(
    change.length <= Math.max(6, (to - from) * 3),
    'The replacement is too wide for this space. Shorten it or select a longer passage.',
  )
  let slices = locate(runs, pageText, from, to)
  const { encode, substitute } = await encoder(page, fonts, runs, slices[0].run.style.font, value)
  // If a rewritten phrase needs more room, use the whole approved span.
  // Never borrow space from neighbouring text outside the selection.
  if ((first || last) && slices.length === 1) {
    const ratio = slices[0].width / widthOf(encode(change))
    if (ratio < 0.76 || ratio > 1.12) {
      const whole = locate(runs, pageText, target.start, target.end)
      if (whole.length === 1) {
        slices = whole
        change = value
      }
    }
  }
  const lines = splitLines(change, slices, (s) => widthOf(encode(s)))
  const patches = slices.map((slice, i) => ({
    start: slice.run.start,
    end: slice.run.end,
    replacement: new TextEncoder().encode(rewrite(slice, encode(lines[i]), substitute)),
  }))
  let pos = 0,
    applied = 0
  for (const [i, chunk] of chunks.entries()) {
    const end = pos + chunk.length
    const changes = patches.filter((p) => p.start >= pos && p.end <= end)
    if (changes.length) {
      const original = input[i]
      requireLayout(original instanceof PDFRawStream)
      const ref = doc.context.getObjectRef(original)
      requireLayout(ref)
      const parts: Uint8Array[] = []
      let cursor = pos
      for (const change of changes) {
        parts.push(raw.subarray(cursor, change.start), change.replacement)
        cursor = change.end
        applied++
      }
      parts.push(raw.subarray(cursor, end))
      // Replace the stream object in a full save. Do not retain the old object
      // or append an overlay that leaves the previous text selectable.
      const next = doc.context.flateStream(concatenate(parts))
      for (const [k, v] of original.dict.entries()) {
        if (!['/Length', '/Filter', '/DecodeParms', '/DL'].includes(k.toString()))
          next.dict.set(k, v)
      }
      doc.context.assign(ref, next)
    }
    pos = end + 1
  }
  requireLayout(applied === patches.length)
  return {
    bytes: await doc.save({ useObjectStreams: false, updateFieldAppearances: false }),
    substitute: !!substitute,
  }
}
