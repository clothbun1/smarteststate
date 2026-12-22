const test=require('node:test')
const assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const {execFileSync}=require('node:child_process')
const {readFileSync}=require('node:fs')

test.before(()=>execFileSync(process.execPath,['cloudflare/build.mjs']))

test('Worker initializes empty D1 and preserves existing data on cold start',async()=>{
 const db=new DatabaseSync(':memory:')
 const DB={
  prepare(sql){
   const stmt=()=>db.prepare(sql)
   return {all:()=>({results:stmt().all()}),first:()=>stmt().get(),run:()=>stmt().run()}
  },
  batch(stmts){return stmts.map(s=>s.run())}
 }
 const health=async n=>{
  const {default:worker}=await import('../dist/index.mjs?instance='+n)
  const res=await worker.fetch(new Request('https://example.org/health'),{DB})
  assert.equal(res.status,200)
 }
 await health(1)
 db.exec("INSERT INTO guest(id,name) VALUES('test','test player')")
 db.exec('DROP INDEX lobby')
 await health(2)
 assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name='lobby'").get())
 db.exec(readFileSync('drizzle/0000_launch.sql','utf8'))
 await health(3)
 assert.equal(db.prepare('SELECT name FROM guest').get().name,'test player')
 db.close()
})

async function workerFixture(t){
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 const DB={
  prepare(sql){
   let args=[]
   return {
    bind(...values){args=values;return this},
    first:()=>db.prepare(sql).get(...args),
    all:()=>({results:db.prepare(sql).all(...args)}),
    run:()=>({meta:db.prepare(sql).run(...args)})
   }
  },
  batch:stmts=>stmts.map(stmt=>stmt.run())
 }
 const {default:worker}=await import('../dist/index.mjs?match='+encodeURIComponent(t.name))
 const origin='https://example.org'
 const fetch=async (path,options)=>worker.fetch(new Request(origin+path,options),{DB})
 assert.equal((await fetch('/cds.json')).status,404)
 assert.doesNotMatch(await (await fetch('/')).text(),/id="category"|cds-link/)
 const post=async (key,type,params={})=>{
  const res=await fetch('/api',{method:'POST',headers:{origin,'Content-Type':'application/json'},
   body:JSON.stringify({key:key.repeat(32),type,lang:'en',...params})})
  assert.equal(res.status,200)
  const data=await res.json()
  assert.doesNotMatch(JSON.stringify(data),/"category":|"played":\[.*?"mixed"/)
  return data
 }
 const event=(data,type)=>data.events.find(e=>e.type===type)
 return {event,post,db}
}

test('Worker pairs players in one queue and sends only the active prompt until reveal',async t=>{
 const {event,post,db}=await workerFixture(t)
 for(const who of ['a','b','c','d'])await post(who,'init')
 const {game}=await post('a','join',{id:0,category:'history'})
 const second=event(await post('b','join',{id:1,category:'sports'}),'round')
 const first=event(await post('a','poll',{game}),'round')
 assert.equal(first.kind,'Live')
 assert.equal(first.question,second.question)
 assert.deepEqual(first.options,second.options)
 assert(!('key' in first || 'deck' in first))
 const deck=JSON.parse(db.prepare('SELECT data FROM arena WHERE id=?').get(game).data).deck
 assert.equal(deck.length,5)
 assert(deck.some(q=>require('../cds.json').some(row=>row.question===q.question)))
 const choice=deck[0].key
 assert(!event(await post('a','answer',{game,number:1,choice}),'reveal'))
 const result=event(await post('b','answer',{game,number:1,choice}),'reveal')
 assert.equal(result.key,choice)
 assert(result.points>=100)
 const room=await post('c','host',{id:3})
 const translated=event(await post('d','friend',{id:4,code:room.game,lang:'hi'}),'round')
 assert.match(translated.question,/[ऀ-ॿ]/)
 assert.equal(translated.kind,'Friend')
})

test('Worker search expires at 5s, keeps computer results personal and never changes state standings',async t=>{
 const {event,post,db}=await workerFixture(t)
 let now=Date.now()
 t.mock.method(Date,'now',()=>now)
 for(const key of ['a','b'])await post(key,'init')
 db.exec('INSERT INTO ranking VALUES(2,1610,9,6,34)')
 const standings=()=>db.prepare('SELECT * FROM ranking ORDER BY id').all()
 const before=standings()
 const {game}=await post('a','join',{id:2})
 now+=4999
 const waiting=await post('a','poll',{game})
 assert.equal(waiting.delay,1)
 assert(!event(waiting,'round'))
 now++
 const late=await post('b','join',{id:1})
 assert.notEqual(late.game,game)
 assert(event(late,'waiting'))
 await post('b','leave',{game:late.game})
 const intro=await post('a','poll',{game})
 const notice=event(intro,'intro')
 assert.equal(notice.identity.computer,true)
 assert.equal(intro.delay,3000)
 assert(!event(intro,'round'))
 now+=2999
 const early=await post('a','answer',{game,last:notice.tag,number:1,choice:1})
 assert.deepEqual(early.events,[])
 assert.equal(early.delay,1)
 now++
 let response=await post('a','poll',{game,last:notice.tag})
 const first=event(response,'round')
 assert.equal(first.duration,15000)
 assert.deepEqual(first.identity,notice.identity)
 assert.equal(first.kind,'Practice')
 assert.equal(first.opponent,null)
 assert.equal(first.identity.computer,true)
 assert.match(first.identity.name,/^[A-Z][a-z]+$/)
 for(let number=1;number<=5;number++){
  const round=event(response,'round')
  assert.equal(round.number,number)
  assert.deepEqual(round.identity,first.identity)
  now+=2200
  const reply=await post('a','answer',{game,number,choice:0})
  assert(event(reply,'reveal'))
  now+=2351
  response=await post('a','poll',{game})
 }
 const end=event(response,'end')
 assert.equal(end.delta,null)
 assert.equal(end.fromSearch,true)
 assert.equal(end.replay,false)
 const profile=event(response,'profile')
 assert.equal(profile.games,1)
 assert.equal(profile.rankedWins,0)
 assert.equal(profile.history[0].rival,first.identity.name)
 assert.equal(event(response,'board').online,2)
 assert.equal(db.prepare('SELECT count(*) n FROM guest').get().n,2)
 assert.deepEqual(standings(),before)
 assert.equal(db.prepare('SELECT status FROM arena WHERE id=?').get(late.game).status,'closed')
})

test('Worker preserves a live pairing made just before timeout and honors cancellation',async t=>{
 const {post,event}=await workerFixture(t)
 let now=Date.now()
 t.mock.method(Date,'now',()=>now)
 for(const key of ['a','b'])await post(key,'init')
 const canceled=await post('a','join',{id:3})
 now+=4999
 assert(event(await post('a','leave',{game:canceled.game}),'home'))
 now+=2
 assert(!event(await post('a','poll',{game:canceled.game}),'round'))
 const {game}=await post('a','join',{id:3})
 now+=4999
 assert.equal((await post('b','join',{id:4})).game,game)
 now+=1500
 const round=event(await post('a','poll',{game}),'round')
 assert.equal(round.kind,'Live')
 assert.equal(round.opponent,4)
 assert(!round.identity.computer)
})

test('Leaving during the introduction cancels the match before the first question',async t=>{
 const {post,event,db}=await workerFixture(t)
 let now=Date.now()
 t.mock.method(Date,'now',()=>now)
 await post('a','init')
 const {game}=await post('a','join',{id:1})
 now+=5000
 assert(event(await post('a','poll',{game}),'intro'))
 assert(event(await post('a','leave',{game}),'home'))
 now+=3000
 assert(!event(await post('a','poll',{game}),'round'))
 assert.equal(db.prepare('SELECT status FROM arena WHERE id=?').get(game).status,'closed')
 assert.equal(db.prepare('SELECT count(*) n FROM ranking').get().n,0)
})
