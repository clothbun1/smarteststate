const {test} = require('node:test')
const assert = require('node:assert/strict')
const questions = require('../cds.json')
const original = require('../pandey.json')
const additions = require('../pandey-markdown.json')
const pandey = [...original, ...additions]
const reviewed = require('../general-studies-review.json')
const studies = [...require('../general-studies.json'), ...reviewed]
const all = [...questions, ...pandey, ...studies]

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
  assert.equal(quiz.reservoir.length, quiz.decks.length + all.length)
  const records = quiz.reservoir.slice(quiz.decks.length, quiz.decks.length + questions.length)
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
      const item = all.find(q => q.question === round.question && q.choices.every(x=>round.options.includes(x)))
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

test('Pandey import is unique across banks and preserves every keyed answer', () => {
  const normalize = s => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  const key = ([prompt,...options]) => [normalize(prompt),...options.map(normalize).sort()].join('|')
  const start = quiz.decks.length + questions.length
  const previous = new Set(quiz.reservoir.slice(0,start).map(item => key(item.en)))
  const ids = new Set()
  assert.equal(original.length,16105)
  assert.equal(additions.length,159)
  assert.equal(new Set(additions.map(q=>q.line)).size, additions.length)
  for(const q of additions) assert(q.line > 0 && q.keyLine > q.line)
  assert.equal(new Set(pandey.map(x=>x.category)).size,12)
  for(const [i,item] of pandey.entries()){
    const id = item.page + '/' + item.number
    assert(!ids.has(id),id)
    ids.add(id)
    const record = quiz.reservoir[start+i]
    assert.equal(record.category,item.category,id)
    assert.equal(record.en[0],item.question,id)
    const signature = key(record.en)
    assert(!previous.has(signature),id)
    previous.add(signature)
    assert.equal(item.choices.length,4,id)
    assert.equal(new Set(item.choices).size,4,id)
    assert(item.choices.every(s=>s.trim()),id)
    assert(Number.isInteger(item.answer) && item.answer>=0 && item.answer<4,id)
    const round = quiz.formatRound(record)
    assert.equal(round.options[round.key],item.choices[item.answer],id)
    assert.equal(round.category,undefined)
    if(record.fixed) assert.deepEqual(round.options,item.choices)
  }
})

test('Play live excludes every CDS record and leaves the complete bank intact', () => {
  const signature = (prompt, options) => JSON.stringify([prompt,...[...options].sort()])
  const cds = new Set(questions.map(q => signature(q.question,q.choices)))
  const key = q => signature(q.en[0],q.en.slice(1))
  assert.equal(cds.size,1338)
  assert.equal(quiz.reservoir.filter(q=>cds.has(key(q))).length,1338)
  assert.equal(quiz.liveReservoir.length,quiz.reservoir.length-1338)
  for(const item of quiz.liveReservoir) assert(!cds.has(key(item)))
  for(const topic of quiz.topics){
    // Warm both caches in alternating order, including the exhausted-pool path.
    const exhausted=new Set(quiz.liveReservoir.map(q=>q.en[0]))
    for(const recent of [new Set(),exhausted]){
      quiz(recent,[],topic,true)
      const deck=quiz(recent,[],topic)
      assert.equal(deck.length,5)
      for(const q of deck){
        assert(!cds.has(signature(q.question,q.options)),topic)
        assert(!('source' in q))
      }
    }
  }
})

test('General Studies records are unique, available live and keep metadata private', () => {
  const normalize = s => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '')
  const signature = ([q,...o]) => [normalize(q),...o.map(normalize).sort()].join('|')
  const seen = new Set(quiz.reservoir.filter(q=>q.source!=='general-studies').map(q=>signature(q.en)))
  const live = quiz.liveReservoir.filter(q=>q.source==='general-studies')
  assert.equal(reviewed.length,1063)
  assert.equal(studies.length,2769)
  for(const q of reviewed) assert(q.page>0 && q.keyPage>=q.page)
  // Keep Roman numeral boundaries and comparison operators significant.
  const choiceKey = s => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9<>=≥≤]+/g,' ').trim()
  assert.equal(live.length,studies.length)
  assert.equal(new Set(studies.map(q=>q.chapter+'/'+q.number)).size,studies.length)
  const categories = new Set(pandey.map(q=>q.category))
  for(const [i,q] of studies.entries()){
    const item = live[i]
    assert(categories.has(q.category))
    if(!q.page) assert(q.line>0 && q.keyLine>q.line,q.line)
    assert.equal(item.category,q.category)
    assert.deepEqual(item.en,[q.question,...q.choices])
    assert.equal(q.choices.length,4)
    assert.equal(new Set(q.choices.map(choiceKey)).size,4)
    assert(item.en.every(x=>x.trim() && !x.includes('�')))
    const id = signature(item.en)
    assert(!seen.has(id),q.line)
    seen.add(id)
    const round = quiz.formatRound(item)
    assert.deepEqual(Object.keys(round).sort(),['key','options','question'])
    assert(q.choices[q.answer])
    assert.equal(round.options[round.key],q.choices[q.answer])
    if(item.fixed) assert.deepEqual(round.options,q.choices)
  }
})
