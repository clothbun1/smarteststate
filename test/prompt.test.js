const test=require('node:test')
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {join}=require('node:path')
const source=require('../pandey.json').find(q=>q.question.includes('Seventy-Third Amendment')&&q.question.includes('District Planning Committees'))

test('multi-statement prompts align on desktop and mobile without changing text',async t=>{
 const browser=await chromium.launch({channel:'chrome'})
 t.after(()=>browser.close())
 const page=await browser.newPage()
 await page.route('http://quiz.test/**',route=>{
  const path=new URL(route.request().url()).pathname
  if(!['/style.css','/font.woff2','/prompt.js','/languages.js','/regional.js'].includes(path))return route.abort()
  return route.fulfill({path:join(__dirname,'../public',path)})
 })
 await page.route('http://quiz.test/',route=>route.fulfill({path:join(__dirname,'../public/index.html')}))
 await page.goto('http://quiz.test/')
 await page.evaluate(q=>{
  document.getElementById('home').hidden=true
  const game=document.getElementById('game')
  game.hidden=false
  game.innerHTML='<div class="card"><div id="prompt"></div></div>'
  renderPrompt(document.getElementById('prompt'),q)
 },source.question)
 for(const width of [1200,360]){
  await page.setViewportSize({width,height:850})
  const prompt=page.locator('#prompt')
  assert.deepEqual(await prompt.locator('li b').allTextContents(),['I.','II.','III.'])
  const positions=await prompt.locator('li span').evaluateAll(items=>items.map(x=>x.getBoundingClientRect().left))
  assert.equal(new Set(positions).size,1)
  assert.match(await prompt.locator('p').innerText(),/^Select the correct answer/)
  assert.equal((await prompt.innerText()).replace(/\s+/g,''),source.question.replace(/\s+/g,''))
  assert(await prompt.evaluate(el=>el.scrollWidth<=el.clientWidth))
  if(process.env.PROMPT_PREVIEW)await page.locator('#game .card').screenshot({path:'/tmp/ss-card-'+width+'.png'})
 }
 for(const [q,count] of [['Which year was 1.5% growth recorded?',0],['Consider these. 1. A. 2. B. Which of these is true?',2],['Statement I: First. Statement II: Second.',2],['Assertion (A) First. Reason (R) Second.',2],['Which year did Elizabeth I. die?',0]]){
  assert.equal(await page.evaluate(s=>splitPrompt(s).items.length,q),count)
 }
})
