// Both source banks use zero-based keys. Keep references to option letters
// and positions intact. Cloudflare computes these flags once, at build time.
const items = [...require('./cds.json'), ...require('./pandey.json')]
module.exports = items.map(({question, choices, category, answer}) => {
 const en = [question, ...choices]
 const fixed = en.some(text =>
  /\([abcd]\)|\b(?:above|below|first two|last two|option [abcd])\b/i.test(text))
 return {en, category, answer, fixed}
})
