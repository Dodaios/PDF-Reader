import test from 'node:test'
import assert from 'node:assert/strict'
import { editIntent } from '../src/agent/edit.ts'
import { run } from '../src/agent/run.ts'
import { checkedEdit, grounded, checkedAnswer, abstention } from '../src/agent/model-contract.ts'
import { textOperators, decodeShow, locate, rewrite } from '../src/editor/content.ts'

const index = new Map([
  [1, { text: 'The river rose 42 metres. A ranger counted 17 birds.' }],
  [2, { text: 'The forest covers 12 hectares. Boats use the river.' }],
])
const selection = { page: 1, start: 4, end: 9, quote: 'river' }

test('resolves edits independently of the Q&A parser and requires disambiguation', () => {
  const edit = (q) => editIntent(q, index, 2)
  assert.equal(edit('What caused the river to change?'), undefined)
  assert.equal(edit('Change “river” to “brook”').choose, true)
  const scoped = edit('On page 2, replace "river" with "brook"')
  assert.deepEqual(
    scoped.targets.map((t) => [t.page, t.quote]),
    [[2, 'river']],
  )
  assert.equal(scoped.literal, 'brook')
  assert.equal(edit('Rewrite the sentence about birds').choose, true)
  assert.equal(edit('Change the number of birds to 24').choose, true)
  assert.match(edit('Replace "not found" with "river"').message, /No exact/)
  assert.match(edit('Delete page 1').message, /single passage/)
  assert.match(edit('Replace all birds with storks').message, /single passage/)
  const rewrite = editIntent('Make the selection more formal', index, 2, selection)
  assert.deepEqual(rewrite.targets, [selection])
  assert.match(editIntent('Change "forest" to "trees"', index, 1, selection).message, /differs/)
  assert.match(editIntent('Rewrite this on page 2', index, 1, selection).message, /different page/)
})
test('locates both facts, declines weak matches and refuses ungrounded model answers', () => {
  const result = run(
    'How many birds did the ranger count and what area does the forest cover?',
    index,
    1,
  )
  assert.deepEqual([...new Set(result.answer.evidence.map((e) => e.page))].sort(), [1, 2])
  assert.equal(run('What price was paid for the forest?', index, 2).answer.evidence.length, 0)
  const submitted = [
    { id: 0, page: 1, text: 'A ranger counted 17 birds.' },
    { id: 1, page: 2, text: 'The forest covers 12 hectares.' },
  ]
  for (const response of [
    { answer: 'NOT_FOUND', sources: [] },
    { answer: '17 birds', sources: [1] },
    { answer: 'The forest covers 65 hectares', sources: [1] },
    { answer: 'A ranger counted 17 birds on page 8', sources: [0] },
    { answer: 'The ocean is blue.', sources: [0] },
  ]) {
    assert.deepEqual(grounded(checkedAnswer(response, 2), submitted), {
      answer: abstention,
      sources: [],
    })
  }
  const ok = { answer: '17 birds and 12 hectares.', sources: [0, 1] }
  assert.deepEqual(grounded(ok, submitted), ok)
})
test('the model can propose plain text but cannot set a target, trigger a tool or supply bytes', () => {
  for (const proposal of [
    { replacement: 'one', page: 2 },
    { replacement: 'one', tool: 'run' },
    { replacement: '' },
    { replacement: 'a\u0000b' },
    { replacement: 'x'.repeat(601) },
    { bytes: 'example' },
  ])
    assert.throws(() => checkedEdit(proposal))
  assert.deepEqual(checkedEdit({ replacement: 'hello' }), { replacement: 'hello' })
})
test('tokenizes escaped text without interpreting fake operators or breaking kerning', () => {
  const stream = new TextEncoder().encode(
    '% fake (Tj)\nBT /F1 12 Tf [(ab) -10 <6364>] TJ (\\(e\\)) Tj ET',
  )
  const operators = textOperators(stream)
  assert.equal(operators.length, 2)
  const glyph = (unicode) => ({ unicode, width: 500 })
  const codes = decodeShow(operators[0], [glyph('a'), glyph('b'), -10, glyph('c'), glyph('d')], 1)
  const [slice] = locate([{ ...operators[0], codes }], 'abcd', 1, 3)
  assert.equal(slice.width, 1010)
  const updated = rewrite(slice, [{ text: 'x', hex: '<78>', width: 1000 }])
  assert.match(updated, /<61>/)
  assert.match(updated, /<64>/)
  assert.doesNotMatch(updated, /<62>|<63>/)
  assert.throws(() => textOperators(new TextEncoder().encode('BI /W 4 ID xxx EI')))
  assert.throws(() => locate([{ ...operators[0], codes }], 'mismatch', 1, 4))
})
