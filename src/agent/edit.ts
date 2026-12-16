import { find, rank, type Evidence, type Index } from './document.ts'
import { excerptLimit } from './model-contract.ts'

export type EditIntent = {
  targets: Evidence[]
  literal?: string
  message?: string
  choose?: boolean
}
const verb =
  /^(?:(?:could|would|can|will)\s+you\s+)?(?:please\s+)?(replace|change|update|rewrite|rephrase|correct|shorten|simplify|translate|revise|edit|fix|substitute|remove|delete|insert|add|move|make|redact|improve|polish|reword|rename)\b\s*/i
const quotes = /["“]([^"”]+)["”]|‘([^’]+)’|(?:^|\s)'([^']+)'/g
const selectedText =
  /^(?:(?:the|this|my)\s+)?(?:selection|selected(?: text| passage| sentence)?|this|it|that|highlighted text)$/i
export const noTarget =
  'Select a passage in the PDF or quote the text to change. Try “Replace ‘old text’ with ‘new text’”.'
export function normalize(text: string) {
  return text.replace(/\s+/g, ' ').trim()
}

export function editIntent(
  request: string,
  index: Index,
  page: number,
  selection?: Evidence,
): EditIntent | undefined {
  const command = request.trim().replace(/^(on\s+page\s+\d+)[,:]?\s+(.+)$/i, '$2 $1')
  const match = verb.exec(command)
  if (!match) return
  const action = match[1].toLowerCase()
  if (
    !selection &&
    /^(?:make|add|move)$/.test(action) &&
    !/\b(?:text|sentence|passage|selection|paragraph|page|title|shorter|word|formal)\b/i.test(
      request,
    )
  )
    return
  const error = (message: string) => ({ targets: [], message })
  if (
    /^(?:remove|delete|insert|add|move|redact)$/.test(action) ||
    /\b(?:replace|update|change|edit|rewrite)\s+(?:all|every)\b/i.test(request)
  ) {
    return error(
      'Only single passage replacements are supported. Select one passage to rewrite. This is not a redaction tool.',
    )
  }
  const phrases: string[] = []
  let body = command.slice(match[0].length).replace(quotes, (_, a, b, c) => {
    phrases.push(a ?? b ?? c)
    return ' #' + (phrases.length - 1) + '# '
  })
  const scope = body.match(
    /\b(?:(?:on|in|from)\s+)?(?:page\s+(\d+)|this page|the current page)\b[:,]?/i,
  )
  const n = scope ? (scope[1] ? Number(scope[1]) : page) : undefined
  if (n !== undefined && !index.has(n)) return error('That page is outside this PDF.')
  body = body
    .replace(scope?.[0] ?? '', '')
    .trim()
    .replace(/[.?]$/, '')
    .trim()
  if (phrases.length > 2 || /\b(?:and|then)\s+(?:replace|change|edit|update|rewrite)\b/i.test(body))
    return error('Request one change at a time.')
  const pair = body.match(/^(.+?)\s+(?:with|to|into|by|for|->|→)\s+(.+)$/i)
  const unwrap = (v: string) =>
    v
      .trim()
      .replace(/#(\d+)#/g, (_, i) => phrases[Number(i)] ?? '')
      .trim()
  const explicit = /^(?:replace|change|correct|update|substitute|fix|rename)$/.test(action)
  const descriptive =
    pair &&
    /^(?:use|say|mention|explain|reflect|include|read|refer|remove|indicate|show)\b/i.test(pair[2])
  const literal = explicit && pair && !descriptive ? unwrap(pair[2]) : undefined
  if (literal && literal.length > excerptLimit)
    return error('Use a replacement of at most 600 characters.')
  const needle =
    pair && explicit
      ? unwrap(pair[1]).replace(/^(the (?:word|phrase|text)|text)\s+/i, '')
      : phrases.length === 1 && !selection
        ? phrases[0]
        : ''
  if (selection) {
    if (n !== undefined && selection.page !== n)
      return error(
        'The selected passage is on a different page. Clear the selection or change the page number.',
      )
    if (selection.quote.length > excerptLimit) return error('Select at most 600 characters.')
    if (
      needle &&
      !selectedText.test(needle) &&
      !normalize(selection.quote).toLowerCase().includes(normalize(needle).toLowerCase())
    )
      return error(
        'The requested text differs from the selection. Clear the selection or choose the matching text.',
      )
    return {
      targets: [selection],
      literal:
        needle &&
        !selectedText.test(needle) &&
        normalize(needle).toLowerCase() !== normalize(selection.quote).toLowerCase()
          ? undefined
          : literal,
    }
  }
  if ((!needle && /^(?:to|with)\s+/i.test(body)) || selectedText.test(needle))
    return error(noTarget)
  const pages = n === undefined ? [...index.keys()] : [n]
  if (needle) {
    const hits = find(index, needle, pages)
    if (!hits.length) {
      if (!phrases.length || !body.split(/\s+(?:with|to|into|by|for)\s+/i)[0].includes('#')) {
        const options = rank(index, pages, needle)
        if (options.length) return { targets: options, choose: true }
      }
      return error('No exact match. Check the spelling and page, or select the passage in the PDF.')
    }
    if (hits.length > 24) return error('Too many matches. Include a page or select one occurrence.')
    const targets = hits.map((h) => ({
      ...h,
      quote: index.get(h.page)!.text.slice(h.start, h.end),
    }))
    if (targets.some((h) => h.quote.length > excerptLimit))
      return error('Select at most 600 characters.')
    return { targets, literal, choose: hits.length > 1 }
  }
  // Descriptions only retrieve candidates. The user must choose a concrete
  // span locally before it can ever be proposed to a provider.
  const description = body.match(/\b(?:about|mentioning|containing|that mentions|on)\s+(.+)/i)
  if (description) {
    const targets = rank(index, pages, description[1])
    if (targets.length) return { targets, choose: true }
  }
  return error(noTarget)
}
