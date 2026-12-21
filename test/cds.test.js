const {test} = require('node:test')
const assert = require('node:assert/strict')
const questions = require('../public/cds.json')

test('CDS practice has four distinct options and traceable, unique keyed items', () => {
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
