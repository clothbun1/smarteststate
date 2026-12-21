const {test} = require('node:test')
const assert = require('node:assert/strict')
const questions = require('../cds.json')

test('CDS reservoir has four distinct options and traceable, unique keyed items', () => {
  const ids = new Set(), items = new Set()
  const normalize = s => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  assert.ok(questions.length > 1300)
  for (const q of questions) {
    const id = q.paper + '/' + q.number
    assert.ok(!ids.has(id), id)
    ids.add(id)
    assert.ok(q.page > 0 && q.keyPage > 0 && q.number >= 1 && q.number <= 120, id)
    assert.ok(q.category && q.question && ['A','B'].includes(q.series), id)
    assert.ok(Number.isInteger(q.answer) && q.choices[q.answer], id)
    const options = q.choices.map(normalize).sort()
    assert.equal(options.length, 4, id)
    assert.ok(options.every(Boolean) && new Set(options).size === 4, id)
    const item = [normalize(q.question), ...options].join('|')
    assert.ok(!items.has(item), id)
    items.add(item)
  }
})

const quiz = require('../questions')
test('all 1,338 CDS records retain their answer through multiplayer formatting', () => {
  assert.equal(questions.length, 1338)
  assert.equal(quiz.reservoir.length, quiz.decks.length + questions.length)
  const records = quiz.reservoir.slice(quiz.decks.length)
  for (const [index, item] of records.entries()) {
    const q = questions[index]
    const round = quiz.formatRound(item)
    assert.equal(round.question, q.question)
    assert.equal(round.options[round.key], q.choices[q.answer])
    assert.deepEqual([...round.options].sort(), [...q.choices].sort())
    assert.equal(item.category, q.category)
    assert.equal(round.category, undefined)
    if (q.choices.some(x => /\([abcd]\)|above/i.test(x))) assert.deepEqual(round.options, q.choices)
  }
})

test('mixed games prefer fresh, distinct topics and respect either player’s language', () => {
  const recent = new Set(quiz.decks.map(q => q.en[0]))
  for (let i = 0; i < 20; i++) {
    const deck = quiz(recent, [{lang:'en'}, {lang:'en'}])
    const categories = new Set()
    for (const round of deck) {
      assert(!recent.has(round.question))
      const item = questions.find(q => q.question === round.question && q.choices.includes(round.options[0]))
      assert(item)
      categories.add(item.category)
      recent.add(round.question)
    }
    assert.equal(categories.size, 5)
  }
  for (const players of [[{lang:'hi'}, {lang:'en'}], [{lang:'en'}, {lang:'mr'}]]) {
    for (const q of quiz(new Set(), players)) assert(q.hi && q.mr)
  }
})
