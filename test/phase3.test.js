const test=require('node:test')
const assert=require('node:assert/strict')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const {chromium}=require('playwright-core')
const quiz=require('../questions')
const cup=require('../cup')
const {DatabaseSync}=require('node:sqlite')
test('every category and translation shares one answer key',()=>{
 for(const row of quiz.decks)for(const lang of ['hi','mr']){
  assert.equal(row[lang].length,5)
  assert.match(row[lang][0],/[ऀ-ॿ]/)
  assert.equal(new Set(row[lang].slice(1)).size,4)
 }
 for(const category of quiz.categories){
  for(const q of quiz(new Set(),category)){
   const original=quiz.decks.find(d=>d.en[0]===q.question)
   if(category==='math')assert.ok(!original)
   else{
    if(category!=='mixed')assert.equal(category,original.category)
    for(const l of ['hi','mr'])assert.equal(q[l].options[q.key],original[l][1])
   }
  }
 }
})
test('India midnight, shared deck, one attempt and tied standings',()=>{
 assert.equal(cup.dayKey(Date.parse('2026-12-21T18:29:59Z')),'2026-12-21')
 assert.equal(cup.dayKey(Date.parse('2026-12-21T18:30:00Z')),'2026-12-22')
 const db=new DatabaseSync(':memory:')
 require('../profiles')(db)
 const event=cup(db),day=cup.dayKey()
 let deck
 for(const key of ['a','b','c']){
  db.prepare('INSERT INTO player VALUES(?,?,?)').run(key,key,1)
  const p={key,id:0,score:key==='c'?100:400,correct:3}
  const q=event.enter(p,day)
  if(deck)assert.deepEqual(q,deck)
  deck=q
  assert.equal(event.enter(p,day),null)
  event.finish(p)
 }
 assert.deepEqual(event.standings('a',false).rows.map(r=>r.position),[1,1,3])
 db.close()
})
test('Chrome: Hindi and Marathi competition and achievements',async t=>{
 const server=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:'39845',DB_FILE:':memory:',ROUND_MS:'3500',REVEAL_MS:'450'}})
 t.after(()=>server.kill())
 await once(server.stdout,'data')
 const browser=await chromium.launch({channel:'chrome'})
 t.after(()=>browser.close())
 const errors=[]
 async function player(lang,id,category){
  const page=await browser.newPage({viewport:{width:390,height:844}})
  page.setDefaultTimeout(5000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto('http://127.0.0.1:39845/')
  await page.waitForSelector('.region')
  await page.selectOption('#language',lang)
  await page.waitForSelector('html[lang="'+lang+'"] .region')
  await page.selectOption('#category',category)
  await page.click('#select')
  await page.click('[data-id="'+id+'"]')
  assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth))
  return page
 }
 const a=await player('hi',1,'sports'),b=await player('mr',2,'science')
 await a.click('#join');await b.click('#join')
 await b.waitForSelector('#cancel')
 await b.click('#cancel')
 await b.selectOption('#category','sports')
 await b.click('#join')
 for(let n=1;n<=5;n++){
  await Promise.all([a,b].map(p=>p.getByText('प्रश्न '+n+'/5').waitFor()))
  assert.notEqual(await a.innerText('.card h2'),await b.innerText('.card h2'))
  await Promise.all([a,b].map(p=>p.locator('.choice').first().click()))
  await Promise.all([a,b].map(p=>p.waitForSelector('.good')))
  assert.equal(await a.locator('.choice').evaluateAll(bs=>bs.findIndex(x=>x.classList.contains('good'))),await b.locator('.choice').evaluateAll(bs=>bs.findIndex(x=>x.classList.contains('good'))))
 }
 await a.click('#back')
 await a.click('#cup')
 await a.click('#enterCup')
 for(let n=1;n<=5;n++){
  await a.getByText('प्रश्न '+n+'/5').waitFor()
  await a.locator('.choice').first().click()
 }
 await a.click('#viewCup')
 await a.waitForSelector('.history')
 await a.reload()
 await a.waitForSelector('.region')
 await a.click('#cup')
 await a.waitForSelector('.history')
 assert.equal(await a.locator('#enterCup').count(),0)
 await a.click('#close')
 await a.click('#badges')
 assert.equal(await a.locator('.medal').count(),8)
 assert.ok(await a.locator('.medal:not(.locked)').count()>=2)
 assert.deepEqual(errors,[])
})
