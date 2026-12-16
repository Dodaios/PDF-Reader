import { parseContentStream, type ContentStreamOperand } from '@cantoo/pdf-lib'

export const unsupported =
  'This PDF has a text layout or encoding I cannot safely edit. Try a single horizontal passage in a different PDF.'
export function requireLayout(condition: unknown, message = unsupported): asserts condition {
  if (!condition) throw Error(message)
}

export type Glyph = { unicode: string; width: number; vmetric?: unknown }
export type Display = (Glyph | number)[]
type Style = {
  font: string
  size: number
  tracking: number
  word: number
  scale: number
  mode: number
}
export type Show = { start: number; end: number; style: Style; parts: ContentStreamOperand[] }

// Find byte ranges, including escaped and nested PDF strings. Only decode
// the operands we need. Leave every unrelated instruction byte-for-byte intact.
const gap = /[\x00\t\n\f\r ]/
const boundary = /[\x00\t\n\f\r ()<>[\]{}%/]/
function tokenize(bytes: Uint8Array) {
  requireLayout(bytes.length <= 8_000_000)
  let src = ''
  for (let i = 0; i < bytes.length; i += 8192)
    src += String.fromCharCode(...bytes.subarray(i, i + 8192))
  const ops: { start: number; end: number; op: string }[] = []
  let pos = 0,
    start = -1,
    array = false
  while (pos < src.length) {
    const c = src[pos]
    if (gap.test(c)) {
      pos++
      continue
    }
    if (c === '%') {
      while (pos < src.length && !/[\n\r]/.test(src[pos])) pos++
      continue
    }
    const at = pos++
    if (start < 0) start = at
    if (c === '(') {
      let depth = 1
      while (pos < src.length && depth) {
        const ch = src[pos++]
        if (ch === '\\') pos++
        else if (ch === '(') depth++
        else if (ch === ')') depth--
      }
      requireLayout(!depth)
    } else if (c === '<') {
      requireLayout(
        src[pos] !== '<',
        'Tagged content with inline dictionaries is not supported on this page.',
      )
      pos = src.indexOf('>', pos) + 1
      requireLayout(pos > 0)
    } else if (c === '[') {
      requireLayout(!array)
      array = true
    } else if (c === ']') {
      requireLayout(array)
      array = false
    } else {
      while (pos < src.length && !boundary.test(src[pos])) pos++
      if (c === '/' || array || /[+\-.\d]/.test(c)) continue
      const op = src.slice(at, pos)
      requireLayout(op !== 'BI' && op !== "'" && op !== '"' && op !== 'BDC' && op !== 'BX')
      ops.push({ start, end: pos, op })
      requireLayout(ops.length < 150000)
      start = -1
    }
  }
  requireLayout(!array && start === -1)
  return ops
}

export function textOperators(bytes: Uint8Array): Show[] {
  const shows: Show[] = []
  const stack: Style[] = []
  let style: Style = { font: '', size: 0, tracking: 0, word: 0, scale: 100, mode: 0 }
  const keys: Record<string, 'tracking' | 'word' | 'scale' | 'mode'> = {
    Tc: 'tracking',
    Tw: 'word',
    Tz: 'scale',
    Tr: 'mode',
  }
  for (const { start, end, op } of tokenize(bytes)) {
    if (op === 'q') {
      stack.push({ ...style })
      continue
    }
    if (op === 'Q') {
      requireLayout(stack.length)
      style = stack.pop()!
      continue
    }
    if (op !== 'Tf' && op !== 'TJ' && op !== 'Tj' && !Object.hasOwn(keys, op)) continue
    const parsed = parseContentStream(bytes.subarray(start, end))
    requireLayout(parsed.length === 1 && parsed[0].name === op)
    const [arg, n] = parsed[0].args
    if (op === 'Tf') {
      requireLayout(
        typeof arg === 'object' &&
          'type' in arg &&
          arg.type === 'name' &&
          typeof arg.value === 'string' &&
          typeof n === 'number',
      )
      style = { ...style, font: arg.value, size: n }
    } else if (op === 'Tj' || op === 'TJ') {
      requireLayout(parsed[0].args.length === 1)
      shows.push({ start, end, style: { ...style }, parts: Array.isArray(arg) ? arg : [arg] })
    } else {
      requireLayout(typeof arg === 'number')
      style[keys[op]] = arg
    }
  }
  return shows
}

// PDF.js supplies the decoded glyph and advance. Pair them with the original
// font codes from Tj/TJ, preserving kerning and ligature boundaries.
export type Code = { text: string; hex: string; width: number }
export function decodeShow(show: Show, display: Display, unit: number) {
  const codes: Code[] = []
  let i = 0
  for (const part of show.parts) {
    if (typeof part === 'number') {
      if (part === 0 && display[i] !== 0) continue
      requireLayout(display[i++] === part)
      codes.push({ text: '', hex: String(part), width: -part })
      continue
    }
    requireLayout(typeof part === 'object' && 'bytes' in part && part.bytes instanceof Uint8Array)
    const bytes = part.bytes
    requireLayout(bytes.length % unit === 0)
    for (let k = 0; k < bytes.length; k += unit) {
      const glyph = display[i++]
      requireLayout(
        glyph &&
          typeof glyph !== 'number' &&
          !glyph.vmetric &&
          typeof glyph.unicode === 'string' &&
          Number.isFinite(glyph.width),
      )
      const code = unit === 1 ? bytes[k] : bytes[k] * 256 + bytes[k + 1]
      codes.push({
        text: glyph.unicode,
        hex: '<' + code.toString(16).padStart(unit * 2, '0') + '>',
        width: glyph.width,
      })
    }
  }
  requireLayout(i === display.length)
  return codes
}

export const compact = (s: string) => s.normalize('NFKC').replace(/\s/g, '')
export const widthOf = (codes: Code[]) => codes.reduce((width, c) => width + c.width, 0)
export type Run = Show & { codes: Code[] }
export type Slice = { run: Run; before: Code[]; after: Code[]; width: number }

export function locate(runs: Run[], pageText: string, start: number, end: number): Slice[] {
  const left = compact(pageText.slice(0, start)).length
  const right = compact(pageText.slice(0, end)).length
  requireLayout(right > left)
  let decoded = ''
  const slices: Slice[] = []
  for (const run of runs) {
    let a = -1,
      b = -1
    for (const [i, c] of run.codes.entries()) {
      const at = decoded.length
      decoded += compact(c.text)
      if (at >= left && decoded.length <= right && decoded.length > at) {
        if (a < 0) a = i
        b = i + 1
      } else if ((at < left && decoded.length > left) || (at < right && decoded.length > right)) {
        throw Error('Select the entire joined character or ligature.')
      }
    }
    if (a >= 0) {
      const s = run.style
      requireLayout(
        s.size > 0 &&
          s.size < 2000 &&
          s.scale > 0 &&
          s.scale <= 500 &&
          s.tracking === 0 &&
          s.word === 0 &&
          s.mode === 0,
      )
      const width = widthOf(run.codes.slice(a, b))
      requireLayout(width > 0)
      slices.push({ run, before: run.codes.slice(0, a), after: run.codes.slice(b), width })
    }
  }
  requireLayout(decoded === compact(pageText) && slices.length > 0)
  requireLayout(
    slices.length <= 6 &&
      slices.every(
        (s) =>
          s.run.style.font === slices[0].run.style.font &&
          s.run.style.size === slices[0].run.style.size,
      ),
    'Select up to six lines in a single font and size.',
  )
  return slices
}

export function splitLines(value: string, slices: Slice[], measure: (s: string) => number) {
  const words = value.split(' ')
  requireLayout(
    words.length >= slices.length,
    'This rewrite is too short for the selected lines. Select a smaller passage.',
  )
  let weight = slices.reduce((sum, s) => sum + s.width, 0)
  return slices.map(({ width }, i) => {
    const remaining = slices.length - i - 1
    if (!remaining) return words.join(' ')
    const goal = (measure(words.join(' ')) * width) / weight
    let best = 1
    for (let j = 2; j <= words.length - remaining; j++) {
      if (
        Math.abs(measure(words.slice(0, j).join(' ')) - goal) >=
        Math.abs(measure(words.slice(0, best).join(' ')) - goal)
      )
        break
      best = j
    }
    weight -= width
    return words.splice(0, best).join(' ')
  })
}

const show = (parts: Code[]) =>
  parts.length ? '[' + parts.map((c) => c.hex).join(' ') + '] TJ ' : ''
export function rewrite(slice: Slice, replacement: Code[], substitute?: string) {
  const { before, after, width, run } = slice
  const natural = widthOf(replacement)
  const ratio = width / natural
  requireLayout(
    Number.isFinite(ratio) && ratio >= 0.76 && ratio * run.style.scale >= 70,
    'The replacement is too wide for this space. Shorten it or select a longer passage.',
  )
  // Keep the following glyph at its original position. Leave unused space
  // at line end instead of stretching a short rewrite across the whole line.
  const scale = Math.min(ratio, 1.12)
  const gap = width - natural * scale
  const suffix = after.map((c) => c.text).join('')
  requireLayout(
    gap < 270 || !suffix.trim(),
    'This change would leave a large gap. Select the full phrase or line.',
  )
  const restore = substitute ? '/' + run.style.font + ' ' + run.style.size + ' Tf ' : ''
  requireLayout(!substitute || /^[A-Za-z0-9._+-]+$/.test(run.style.font))
  return (
    show(before) +
    (substitute ? substitute + ' ' + run.style.size + ' Tf ' : '') +
    (scale * run.style.scale).toFixed(6) +
    ' Tz ' +
    show(replacement) +
    run.style.scale +
    ' Tz ' +
    restore +
    (gap > 0.0001 ? '[' + (-gap).toFixed(5) + '] TJ ' : '') +
    show(after)
  )
}
