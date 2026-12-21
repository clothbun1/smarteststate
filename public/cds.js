'use strict'
const el = id => document.getElementById(id)
const storageKey = 'smarteststate.cds.v1'
const idOf = q => q.paper + '/' + q.number
let historyById = {}
try {
  const saved = JSON.parse(localStorage.getItem(storageKey))
  if (saved && typeof saved === 'object') historyById = saved
} catch {} // Practice also works without browser storage.
function save() {
  try { localStorage.setItem(storageKey, JSON.stringify(historyById)) } catch {}
}
function populate(select, title, values) {
  select.replaceChildren(new Option(title, ''))
  for (const value of new Set(values)) select.add(new Option(value, value))
}
function start(bank) {
  const paper = el('paper'), topic = el('topic')
  const papers = bank.map(q => q.paper)
  populate(paper, 'All papers', papers)
  el('summary').textContent = bank.length.toLocaleString('en-IN') + ' questions across ' +
    new Set(papers).size + ' past papers · 2015–2023'
  let pool, index

  function show(moveFocus = false) {
    const q = pool[index]
    const chosen = historyById[idOf(q)]
    const answered = pool.filter(item => Number.isInteger(historyById[idOf(item)]))
    const correct = answered.filter(item => historyById[idOf(item)] === item.answer).length
    el('position').textContent = 'Question ' + (index + 1) + ' of ' + pool.length
    el('score').textContent = correct + ' correct · ' + answered.length + ' tried'
    el('progress').max = pool.length
    el('progress').value = answered.length
    el('subject').textContent = q.category
    el('source').textContent = 'CDS ' + q.paper + ' · Series ' + q.series + ' · Q' + q.number + ' · PDF p. ' + q.page
    el('question').textContent = q.question.replace(/ (?=(?:[1-9]\. [A-Z]|Statement II:|Select the correct answer))/g, '\n')
    el('previous').disabled = index === 0
    el('random').disabled = el('next').disabled = pool.length < 2
    el('next').textContent = index === pool.length - 1 ? 'First ↺' : 'Next →'
    el('choices').replaceChildren(...q.choices.map((option, i) => {
      const button = document.createElement('button')
      const letter = document.createElement('b')
      letter.textContent = 'ABCD'[i]
      button.append(letter, document.createTextNode(option))
      if (Number.isInteger(chosen)) {
        button.disabled = true
        if (i === q.answer) button.className = 'correct'
        else if (i === chosen) button.className = 'wrong'
      } else button.onclick = () => {
        historyById[idOf(q)] = i
        save()
        show()
        el('next').focus({preventScroll:true})
        el('feedback').scrollIntoView({block:'nearest'})
      }
      return button
    }))
    el('feedback').textContent = Number.isInteger(chosen)
      ? (chosen === q.answer ? 'Correct! ' : 'You chose ' + 'ABCD'[chosen] + '. Correct answer · ') +
        'ABCD'[q.answer] + ' — ' + q.choices[q.answer] + ' · Key p. ' + q.keyPage
      : ''
    if (moveFocus) {
      el('question').focus({preventScroll:true})
      el('subject').scrollIntoView({block:'nearest'})
    }
  }
  function filter(updateTopics) {
    const items = bank.filter(q => !paper.value || q.paper === paper.value)
    if (updateTopics) {
      const previous = topic.value
      const topics = items.map(q => q.category).sort()
      populate(topic, 'All topics', topics)
      if (topics.includes(previous)) topic.value = previous
    }
    pool = items.filter(q => !topic.value || q.category === topic.value)
    index = Math.max(0, pool.findIndex(q => !Number.isInteger(historyById[idOf(q)])))
    show()
  }
  paper.onchange = () => filter(true)
  topic.onchange = () => filter(false)
  el('previous').onclick = () => { index--; show(true) }
  el('next').onclick = () => { index = (index + 1) % pool.length; show(true) }
  el('random').onclick = () => {
    const other = pool.filter((_, i) => i !== index)
    const untried = other.filter(q => !Number.isInteger(historyById[idOf(q)]))
    const list = untried.length ? untried : other
    index = pool.indexOf(list[Math.floor(Math.random() * list.length)])
    show(true)
  }
  el('reset').onclick = () => {
    if (!confirm('Clear your answers for all CDS papers on this browser?')) return
    historyById = {}
    save()
    filter(false)
  }
  filter(true)
  el('study').hidden = false
}
fetch('/cds.json').then(response => {
  if (!response.ok) throw Error('Bank unavailable')
  return response.json()
}).then(start).catch(() => {
  el('summary').textContent = 'Unable to load the question bank. Please refresh to try again.'
})
