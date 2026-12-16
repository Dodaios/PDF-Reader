// Input boundary: only a person's request (or an explicitly accepted MCP
// request) reaches this parser. Never interpolate a PDF excerpt into a plan.
export type Action =
  | { kind: 'visit'; page: number }
  | { kind: 'countPages' }
  | { kind: 'select'; position: 'first' | 'last' | 'next' | 'previous' | number }
  | { kind: 'find'; terms: string[]; pages?: number[]; exact: boolean }
  | {
      kind: 'extract'
      mode: 'summary' | 'figures' | 'answer' | 'compare'
      query: string
      limit?: number
      pages?: number[] | 'current' | 'results'
    }
  | { kind: 'clear' }

const ordinals = [
  'first',
  'second',
  'third',
  'fourth',
  'fifth',
  'sixth',
  'seventh',
  'eighth',
  'ninth',
  'tenth',
]
const selection =
  /\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|next|previous|last|\d+(?:st|nd|rd|th))\b(?:\s+(?:one|occurrence|result|match|mention|hit|passage|citation|instance|reference)\b|$)/i
const searching =
  /\b(?:find|search(?: for)?|locate|look for|highlight|show(?: me)?|mark|count|jump to|take me to|go to|open)\b/i
const summary =
  /\b(summariz\w*|summaris\w*|summar(?:y|ies)|overview|key (?:points|takeaways|findings)|main (?:ideas|points)|recap)\b/i
const figures = /\b(?:figures|numbers|metrics|statistics|dates|deadlines|percentages)\b/i
const following = /\b(?:it|them|these|those|there|matches|results|passages|highlights|citations)\b/i
const go = /\b(?:open|go to|navigate to|take me to|jump to|turn to|show|visit|read)\b/i

function pageScope(text: string, page: number, total: number) {
  const relative = text
    .match(/\b(first|last|next|previous|this|current|that) page\b/i)?.[1]
    ?.toLowerCase()
  if (relative)
    return [
      ({ first: 1, last: total, next: page + 1, previous: page - 1 } as Record<string, number>)[
        relative
      ] ?? page,
    ]
  const found = text.match(
    /\b(?:pages?|pp?\.?)\s*(\d+)(?:\s*(-|–|through|to|and|,|vs\.?|with)\s*(?:page\s*)?(\d+))?\b/i,
  )
  if (!found) return
  const start = Number(found[1]),
    end = Number(found[3])
  if (!found[2]) return [start]
  if (!/^(?:-|–|through|to)$/i.test(found[2]) || end <= start || end > total) return [start, end]
  return Array.from({ length: end - start + 1 }, (_, i) => i + start)
}

export function plan(request: string, current: number, total: number) {
  const actions: Action[] = []
  const quoted: string[] = []
  const text = request
    .trim()
    .slice(0, 1000)
    .replace(/["“]([^"”]+)["”]|‘([^’]+)’|(?:^|\s)'([^']+)'/g, (_, a, b, c) => {
      quoted.push((a ?? b ?? c).trim())
      return ' #' + (quoted.length - 1) + '# '
    })
  const combined = text.replace(/\s+and\s+(?=(?:what|which|how|where|when|who|why)\b)/gi, ' & ')
  const clauses = combined.split(
    /\s*(?:;|\b(?:and\s+)?then\b|(?:,\s*(?:and\s+)?|\s+and\s+|[.!?]\s+)(?=(?:please\s+)?(?:go|jump|take|open|visit|navigate|select|highlight|show|summari\w*|compare|give|answer|what|find|search|extract|list|tell|explain|count|mark|read)\b))\s*/i,
  )
  let page = current
  for (const raw of clauses.slice(0, 10)) {
    const clause = raw.replace(/^[,\s]+|[.,!?\s]+$/g, '')
    if (!clause) continue
    const terms = [...clause.matchAll(/#(\d+)#/g)].map((m) => quoted[Number(m[1])]).filter(Boolean)
    const scope = pageScope(clause, page, total)
    const residual = clause
      .replace(
        /\b(?:on|in|from|of)?\s*(?:the\s+)?(?:(?:first|last|next|previous|this|current|that)\s+page|(?:pages?|pp?\.)\s*\d+(?:\s*(?:-|–|through|to|and|,|vs\.?|with)\s*(?:page\s*)?\d+)?)\b/gi,
        ' ',
      )
      .trim()
    const pos = residual.match(selection)?.[1]?.toLowerCase()
    const compare = /\bcompare|difference between/i.test(clause)
    const isSummary =
      summary.test(clause) || /what is (?:this|the) (?:document|pdf|report) about/i.test(clause)
    const isFigures =
      figures.test(clause) &&
      !terms.length &&
      /\b(?:key|extract|list|show|find|important|all|give)\b/i.test(clause)
    const ref = following.test(clause)
    if (
      /^\s*(?:how|what|when|who|where|why|which|does|did|is|was|were|are|can you explain)\b/i.test(
        clause,
      ) &&
      !isSummary &&
      !isFigures &&
      !compare &&
      !/\bhow many pages\b/i.test(clause)
    ) {
      actions.push({
        kind: 'extract',
        mode: 'answer',
        query: residual.replace(/#(\d+)#/g, (_, n) => quoted[Number(n)] ?? ''),
        pages: scope,
      })
      continue
    }
    if (
      !terms.length &&
      /\b(?:page count|number of pages|how many pages (?:are (?:there|in)|does|in))\b/i.test(clause)
    ) {
      actions.push({ kind: 'countPages' })
      continue
    }
    if (
      /^(?:please )?(?:clear|remove|reset)(?: all)? (?:highlights|results|marks)$/i.test(clause)
    ) {
      actions.push({ kind: 'clear' })
      continue
    }
    if (
      scope &&
      !compare &&
      !terms.length &&
      (go.test(clause) || !residual || /^please$/i.test(residual)) &&
      !isSummary &&
      !isFigures
    ) {
      page = scope[0]
      actions.push({ kind: 'visit', page })
      continue
    }
    if (isSummary || isFigures || (compare && scope) || (compare && ref && !terms.length)) {
      const mode = compare ? 'compare' : isFigures ? 'figures' : 'summary'
      const count =
        /\b(one|two|three|four|five|six|[1-6])\s+(?:bullet\s+)?(?:points?|bullets?|sentences?|passages?)\b/i
      const number = residual.match(count)?.[1]?.toLowerCase()
      const limit = number
        ? Number(number) || ['one', 'two', 'three', 'four', 'five', 'six'].indexOf(number) + 1
        : undefined
      const query = residual
        .replace(count, '')
        .replace(summary, '')
        .replace(figures, '')
        .replace(
          /\b(?:briefly|provide|create|write|short|give|please|list|all|current|entire|whole|extract|important|compare|bullet|bullets)\b/gi,
          '',
        )
        .trim()
      const here =
        /\b(?:this|that|current) page\b|\b(?:there|it)\b/i.test(clause) ||
        (!ref && actions.length > 0 && !/\b(?:pdf|document|report|whole|entire)\b/i.test(clause))
      actions.push({
        kind: 'extract',
        mode,
        limit,
        query: terms.join(' ') || (ref || mode === 'compare' ? '' : query),
        pages: /\b(?:this|that|current) page\b/i.test(clause)
          ? 'current'
          : (scope ?? (here ? 'current' : ref ? 'results' : undefined)),
      })
      continue
    }
    if (
      actions.length &&
      !pos &&
      !terms.length &&
      /^(?:highlight|mark)\s+(?:them|it|all|these|the matches|all matches|all occurrences)$/i.test(
        clause,
      )
    )
      continue
    if (actions.length && go.test(clause) && /\bmost (?:important|relevant)\b/i.test(clause)) {
      actions.push({ kind: 'select', position: 'first' })
      continue
    }
    if (
      !terms.length &&
      (ref || pos) &&
      (pos || searching.test(clause) || /^select/i.test(clause)) &&
      !/\b(?:of|for)\s+\S+/i.test(residual)
    ) {
      const n = pos ? ordinals.indexOf(pos) : 0
      actions.push({
        kind: 'select',
        position:
          n >= 0
            ? n
            : pos === 'next' || pos === 'previous' || pos === 'last'
              ? pos
              : parseInt(pos!, 10) - 1,
      })
      continue
    }
    if (terms.length || searching.test(clause)) {
      const term = residual
        .replace(
          /^.*?\b(?:find|search(?: for)?|locate|look for|highlight|show(?: me)?|mark|count|jump to|take me to|go to|open)\b/i,
          '',
        )
        .trim()
        .replace(
          /^(?:(?:all|the|every|first|last|occurrences?|matches|mentions?|instances?|references?|of|for|to|word|phrase|term|pages with|pages containing)\s+)+/i,
          '',
        )
        .trim()
      if (terms.length || term) {
        actions.push({
          kind: 'find',
          terms: terms.length ? terms : [term],
          pages: scope,
          exact: !!terms.length,
        })
        if (pos && !scope)
          actions.push({
            kind: 'select',
            position: pos === 'last' ? 'last' : Math.max(0, ordinals.indexOf(pos)),
          })
        continue
      }
      if (actions.length || clauses.length > 1) continue
    }
    actions.push({ kind: 'extract', mode: 'answer', query: residual, pages: scope })
  }
  return actions
}
