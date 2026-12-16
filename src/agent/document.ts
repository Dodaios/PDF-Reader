export type Hit = { page: number; start: number; end: number }
export type Evidence = Hit & { quote: string }
export type PageText = { text: string; failed?: boolean }
export type Index = Map<number, PageText>

// Use the same coordinates for search, evidence and the selectable text layer.
// Keep just the text in the index. Rebuild offsets only for visible pages.
export function joinItems(items: string[], offsets?: number[]) {
  let text = ''
  let newLine = false
  for (const item of items) {
    if (text && item && !/\s$/.test(text) && !/^[\s.,:;!?)]/.test(item))
      text += newLine ? '\n' : ' '
    offsets?.push(text.length)
    text += item
    newLine = item === ''
  }
  return text
}

export function literal(needle: string) {
  const pattern = needle
    .trim()
    .split(/\s+/)
    .map((s) => s.replace(/[.*+?^$'{}()|[\]\\]/g, (ch) => (ch === "'" ? "['’]" : '\\' + ch)))
    .join('\\s+')
  return new RegExp(pattern || '(?!)', 'giu')
}

export const hitLimit = 2000

export function find(index: Index, query: string, pages: number[] = [...index.keys()]) {
  const hits: Hit[] = []
  const pattern = literal(query)
  for (const page of pages) {
    const text = index.get(page)?.text
    if (!text) continue
    for (const match of text.matchAll(pattern)) {
      hits.push({ page, start: match.index, end: match.index + match[0].length })
      if (hits.length === hitLimit) return hits
    }
  }
  return hits
}

function sentences(text: string) {
  // Bound runs of unpunctuated text (tables, page furniture, OCR artifacts).
  return text.matchAll(/.{1,360}?(?:[.!?](?=\s|$)|(?=\n|$))|.{1,360}(?:\s|$)|.{360}/gu)
}

export function excerpt(index: Index, hit: Hit): Evidence {
  const text = index.get(hit.page)!.text
  const prefix = text.slice(0, hit.start)
  const before = Math.max(
    0,
    hit.start - 110,
    prefix.lastIndexOf('. ') + 2 * Number(prefix.includes('. ')),
    prefix.lastIndexOf('\n') + 1,
  )
  const after = text.slice(hit.end).search(/[.!?](?=\s|$)|\n/)
  const end = hit.end + (after < 0 ? 150 : Math.min(after + 1, 150))
  return {
    ...hit,
    quote:
      (before === hit.start - 110 ? '…' : '') +
      text.slice(before, end).trim() +
      (end < text.length && after !== end - hit.end - 1 ? '…' : ''),
  }
}

const stop = new Set(
  'the a an about any are for in at on what where who which how why when much many do did does can could would you please this that these those your it is as of from and but or to be by with was were has have there its give me tell show find list all mention mentions mentioned says say explain describe report document pdf text pages page according key main points takeaways highlights important summarize summarise summary compare versus between related relevant passages section extract highlight search results'.split(
    ' ',
  ),
)

function words(s: string) {
  const tokens =
    s
      .toLowerCase()
      .replace(/['’]s\b/g, '')
      .match(/[\p{L}\d]+/gu) ?? []
  return [
    ...new Set(
      tokens
        .filter((t) => !stop.has(t))
        .map((t) => (t.length > 4 ? t.replace(/(?:ing|ed|s)$/, '').replace(/e$/, '') : t)),
    ),
  ]
}

// Excerpts are leads, not proof. Refuse weak matches, especially a single
// shared generic word in a question about an unrelated fact.
export function supportsQuestion(query: string, results: Evidence[]) {
  const terms = words(
    query.replace(
      /\b(?:far|long|high|often|amount|total|number|value|answer|question|does|give|information|across|provide)\b/gi,
      '',
    ),
  )
  if (!terms.length) return false
  const body = results.map((r) => r.quote).join(' ')
  const matched = new Set(words(body))
  if (terms.filter((t) => matched.has(t)).length < Math.ceil(terms.length * 0.6)) return false
  if (
    /\bhow (?:many|much|far)\b/i.test(query) &&
    !/\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|hundred|thousand)\b/i.test(body)
  )
    return false
  return true
}

// Pick verbatim evidence. Reward query coverage and uncommon terms, penalize
// recurring headers, and visit different pages before repeating one.
export function rank(index: Index, pages: number[], query = '', figures = false, limit = 4) {
  const terms = words(query)
  const freq = new Map<string, number>()
  const seen = new Set<string>()
  const pool: (Evidence & { score: number })[] = []
  for (const page of pages) {
    const text = index.get(page)?.text ?? ''
    if (!terms.length) break
    const tokens = new Set(words(text))
    for (const term of terms) if (tokens.has(term)) freq.set(term, (freq.get(term) ?? 0) + 1)
  }
  for (const page of pages) {
    const text = index.get(page)?.text ?? ''
    const local: typeof pool = []
    for (const chunk of sentences(text)) {
      const quote = chunk[0].trim()
      const body = quote.replace(/\bpage\s+\d+\b/gi, '')
      if (
        !quote ||
        seen.has(quote) ||
        /(?:\b[A-Z]\s){4}/.test(quote) ||
        (figures && !/\d/.test(body))
      )
        continue
      const tokens = new Set(terms.length ? words(quote) : [])
      const matched = terms.filter((t) => tokens.has(t))
      if (terms.length && !matched.length) continue
      const score =
        matched.reduce(
          (s, t) => s + 2 + Math.log((pages.length + 1) / ((freq.get(t) ?? 0) + 1)),
          0,
        ) +
        Number(quote.length >= 35 && quote.length < 265) * 0.6 +
        Number(/[.!?]$/.test(quote)) * 0.4 +
        Number(terms.length > 0 && /\d/.test(quote)) * 0.15 -
        Math.min(1, chunk.index / Math.max(1, text.length)) * 0.2
      const start = chunk.index + chunk[0].indexOf(quote)
      local.push({ page, start, end: start + quote.length, quote, score })
    }
    const best = local.sort((a, b) => b.score - a.score).slice(0, limit)
    best.forEach((v, i) => {
      seen.add(v.quote)
      pool.push({ ...v, score: v.score - i * 0.8 })
    })
  }
  return pool.sort((a, b) => b.score - a.score).slice(0, limit)
}
