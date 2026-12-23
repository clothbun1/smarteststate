// All source banks use zero-based keys. Keep references to option letters
// and positions intact. Cloudflare computes these flags once, at build time.
function loadBank(items, source) {
 return items.map(({question, choices, category, answer}) => {
  const en = [question, ...choices]
  const fixed = en.some(text =>
   /\([abcd]\)|\b(?:above|below|first two|last two|option [abcd])\b/i.test(text))
  return {en, category, answer, fixed, source}
 })
}
module.exports = [...loadBank(require('./cds.json'), 'cds'), ...loadBank(require('./pandey.json'), 'pandey'),
 ...loadBank(require('./pandey-markdown.json'), 'pandey'),
 ...loadBank(require('./general-studies.json'), 'general-studies'),
 ...loadBank(require('./general-studies-review.json'), 'general-studies')]
