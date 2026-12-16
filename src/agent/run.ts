import {
  excerpt,
  find,
  hitLimit,
  rank,
  supportsQuestion,
  type Evidence,
  type Hit,
  type Index,
} from './document.ts'
import { plan } from './planner.ts'

export type Focus = { hits: Hit[]; selected: number }
export const empty: Focus = { hits: [], selected: 0 }
export type Answer = {
  title: string
  steps: string[]
  evidence: Evidence[]
  note?: string
}
export function run(request: string, index: Index, current: number, previous: Focus = empty) {
  const pages = Array.from({ length: index.size }, (_, i) => i + 1)
  const actions = plan(request, current, pages.length)
  let focus = previous
  let page = current
  let title = ''
  let evidence: Evidence[] = []
  const steps: string[] = []
  const notes: string[] = []
  const visited = new Set<number>()
  const issues = [...index.values()].filter((p) => p.failed).length
  if (issues)
    notes.push('Text extraction failed on ' + issues + ' page(s). Results may be incomplete.')
  function citeResults() {
    const chosen = [
      focus.hits[focus.selected],
      ...focus.hits.filter((_, i) => i !== focus.selected),
    ]
    evidence = chosen.slice(0, 5).map((hit) => excerpt(index, hit))
    if (focus.hits.length > 5)
      notes.push('Showing five passages. Use the match arrows to visit the rest.')
  }
  for (const action of actions) {
    if (action.kind === 'countPages') {
      title = 'This PDF has ' + pages.length + (pages.length === 1 ? ' page.' : ' pages.')
      steps.push('Checked page count')
      evidence = []
      continue
    }
    if (action.kind === 'clear') {
      focus = empty
      title = 'Highlights cleared.'
      evidence = []
      steps.push('Cleared marks')
      continue
    }
    const scope =
      action.kind === 'visit' ? [action.page] : 'pages' in action ? action.pages : undefined
    const targets =
      scope === 'current'
        ? [page]
        : scope === 'results'
          ? [...new Set(focus.hits.map((h) => h.page))]
          : (scope ?? pages)
    const invalid = targets.find((p) => !index.has(p))
    if (invalid !== undefined) {
      title =
        'Page ' + invalid + ' is outside this PDF. Choose a page from 1 to ' + pages.length + '.'
      break
    }
    if (action.kind === 'visit') {
      page = action.page
      steps.push('Opened page ' + page)
      title = 'Opened page ' + page + '.'
      evidence = []
      focus = empty
      continue
    }
    if (action.kind === 'select') {
      const n = focus.hits.length
      if (!n) {
        title = 'Find a passage first, then choose a match.'
        break
      }
      const pos = action.position
      const selected =
        typeof pos === 'number'
          ? pos
          : pos === 'last'
            ? n - 1
            : pos === 'next'
              ? (focus.selected + 1) % n
              : pos === 'previous'
                ? (focus.selected + n - 1) % n
                : 0
      if (selected < 0 || selected >= n) {
        title = 'There are only ' + n + ' matching passages.'
        break
      }
      focus = { ...focus, selected }
      page = focus.hits[selected].page
      title = 'Match ' + (selected + 1) + ' of ' + n + ' is on page ' + page + '.'
      steps.push('Opened match ' + (selected + 1))
      citeResults()
      continue
    }
    if (!targets.length) {
      title = 'Find passages to use for this step first.'
      break
    }
    for (const p of targets) visited.add(p)
    const hasText = targets.some((p) => index.get(p)!.text.trim())
    if (!hasText) {
      title = 'No readable text here. Image-only pages need OCR before I can search them.'
      focus = empty
      evidence = []
      break
    }
    if (action.kind === 'find') {
      const all = action.terms.flatMap((t) => find(index, t, targets))
      const hits = all
        .sort((a, b) => a.page - b.page || a.start - b.start)
        .filter((h, i, list) => !i || h.page !== list[i - 1].page || h.start !== list[i - 1].start)
        .slice(0, hitLimit)
      focus = { hits, selected: 0 }
      if (hits.length) {
        page = hits[0].page
        const n = new Set(hits.map((h) => h.page)).size
        const amount = hits.length + (hits.length === hitLimit ? '+' : '')
        title =
          amount +
          (hits.length === 1 ? ' match' : ' matches') +
          ' on ' +
          n +
          (n === 1 ? ' page.' : ' pages.')
        steps.push('Marked ' + amount)
        citeResults()
        continue
      }
      if (action.exact) {
        title = 'No exact matches. Try a shorter phrase or ask a question without quotation marks.'
        evidence = []
        break
      }
      notes.push('No exact match. These passages share keywords with your search.')
    }
    const query = action.kind === 'find' ? action.terms.join(' ') : action.query
    const mode = action.kind === 'find' ? 'answer' : action.mode
    let ranked: Evidence[]
    if (mode === 'compare') {
      ranked = targets.slice(0, 6).flatMap((p) => rank(index, [p], '', false, 1))
      if (targets.length > 6) notes.push('Compared the first six pages of the selection.')
      title = 'Key passages by page'
    } else {
      ranked = rank(
        index,
        targets,
        query,
        mode === 'figures',
        action.kind === 'extract' ? action.limit : undefined,
      )
      title =
        mode === 'answer'
          ? 'Closest passages'
          : mode === 'figures'
            ? 'Figures in context'
            : 'Summary in the document’s words'
    }
    if (!ranked.length || (mode === 'answer' && !supportsQuestion(query, ranked))) {
      title = 'I couldn’t find supporting text for that request. Try a term from the PDF.'
      evidence = []
      focus = empty
      break
    }
    steps.push(mode === 'compare' ? 'Compared pages' : 'Ranked passages')
    evidence = ranked
    focus = { hits: ranked, selected: 0 }
    page = ranked[0].page
  }
  if (visited.size)
    steps.unshift('Read ' + visited.size + (visited.size === 1 ? ' page' : ' pages'))
  if (evidence.length) steps.push('Page ' + page)
  const answer: Answer = {
    title: title || 'Try “Summarize this document” or “Open page 2”.',
    steps,
    evidence,
    note: [...new Set(notes)].join(' '),
  }
  return { answer, page, focus }
}
