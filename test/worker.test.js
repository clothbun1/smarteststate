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

async function workerFixture(t,clientId){
 const cookies=new Map()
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
 const fetch=async (path,options)=>worker.fetch(new Request(origin+path,options),{DB,GOOGLE_CLIENT_ID:clientId})
 for(const path of ['/cds.json','/general-studies-review.json','/general-studies.json','/pandey.json','/pandey-markdown.json','/imported.js']) assert.equal((await fetch(path)).status,404)
 assert.doesNotMatch(await (await fetch('/')).text(),/id="category"|cds-link/)
 const post=async (key,type,params={})=>{
  const res=await fetch('/api',{method:'POST',headers:{origin,cookie:cookies.get(key)||'','Content-Type':'application/json'},
   body:JSON.stringify({key:key.repeat(32),type,lang:'en',...params})})
  assert.equal(res.status,200)
  const cookie=res.headers.get('set-cookie')
  if(cookie)cookies.set(key,cookie.split(';')[0])
  const data=await res.json()
  assert.doesNotMatch(JSON.stringify(data),/"category":|"played":\[.*?"mixed"/)
  return data
 }
 const event=(data,type)=>data.events.find(e=>e.type===type)
 return {event,post,db,cookies}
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
 assert(deck.some(q=>require('../imported').some(row=>row.en[0]===q.question)))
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
 let response=await post('a','poll',{game})
 assert.deepEqual(response.events.map(e=>e.type),['round'])
 const first=event(response,'round')
 assert.equal(first.duration,15000)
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

test('A fallback in progress at deployment moves directly to the first round',async t=>{
 const {post,event,db}=await workerFixture(t)
 await post('a','init')
 const {game}=await post('a','join',{id:1})
 const data=JSON.parse(db.prepare('SELECT data FROM arena WHERE id=?').get(game).data)
 data.kind='Practice'
 data.fromSearch=true
 data.people[1]=require('../matchmaking').computerOpponent()
 db.prepare("UPDATE arena SET status='intro',data=? WHERE id=?").run(JSON.stringify(data),game)
 const response=await post('a','poll',{game})
 assert.deepEqual(response.events.map(e=>e.type),['round'])
 const round=event(response,'round')
 assert.deepEqual(round.identity,data.people[1].identity)
 assert.equal(round.duration,15000)
 assert.equal(db.prepare('SELECT status FROM arena WHERE id=?').get(game).status,'play')
})

test('Topic decks draw five distinct prompts or outlines and preserve answer choices',()=>{
 const quiz=require('../questions')
 assert.equal(quiz.topics.length,9)
 for(const topic of quiz.topics){
  const rounds=quiz(new Set(),[],topic)
  assert.equal(new Set(rounds.map(q=>q.outline||q.question)).size,5)
  for(const q of rounds){
   assert.equal(new Set(q.options).size,4)
   assert.ok(q.options[q.key])
   if(topic==='shapes')assert.equal(q.options[q.key],q.outline)
   if(topic==='capitals')assert.ok(q.capitalOf)
   if(topic==='cricket')assert.match(q.question,/cricket/i)
  }
 }
})

test('Worker matches only selected topic and shares the same unnamed outline',async t=>{
 const {post,event}=await workerFixture(t)
 for(const k of ['a','b','c'])await post(k,'init')
 const {game}=await post('a','join',{topic:'shapes',id:0})
 assert.ok(event(await post('b','join',{topic:'math',id:1}),'waiting'))
 const other=event(await post('c','join',{topic:'shapes',id:2}),'round')
 assert.equal(other.outline.length,2)
 assert.match(other.outline[1],/^M/)
 assert.deepEqual(other.outline,event(await post('a','poll',{game}),'round').outline)
})

test('Google nonce, audience, device session and chat membership are enforced',async t=>{
 const clientId='test.apps.googleusercontent.com'
 const {post,event,db,cookies}=await workerFixture(t,clientId)
 const {generateKeyPair,exportJWK,SignJWT}=await import('jose')
 const {privateKey,publicKey}=await generateKeyPair('RS256')
 const jwk=await exportJWK(publicKey)
 t.mock.method(globalThis,'fetch',async url=>{
  assert.equal(String(url),'https://www.googleapis.com/oauth2/v3/certs')
  return Response.json({keys:[{...jwk,kid:'test',alg:'RS256'}]})
 })
 for(const k of ['a','b','c'])await post(k,'init')
 const {game}=await post('a','join',{id:0})
 await post('b','join',{id:1})
 for(const k of ['a','b','c']){
  const {nonce}=await post(k,'challenge')
  const sign=aud=>new SignJWT({nonce}).setProtectedHeader({alg:'RS256',kid:'test'})
   .setAudience(aud).setIssuedAt().setExpirationTime('3m').setIssuer('https://accounts.google.com').setSubject(k).sign(privateKey)
  assert.equal((await post(k,'login',{credential:await sign('wrong')})).signedIn,false)
  const credential=await sign(clientId)
  assert.equal((await post(k,'login',{credential})).signedIn,true)
  assert.equal((await post(k,'login',{credential})).signedIn,false)
 }
 const chat={game,series:0,text:'Well played!'}
 assert.ok(!event(await post('a','chat',chat),'conversation'))
 db.prepare("UPDATE arena SET status='done',data=json_set(data,'$.finished',1,'$.ended',?) WHERE id=?").run(Date.now(),game)
 const messages=async(k,type='poll',data=chat)=>event(await post(k,type,data),'conversation')?.messages
 assert.deepEqual(await messages('a','chat'),[{mine:true,text:chat.text}])
 assert.deepEqual(await messages('b'),[{mine:false,text:chat.text}])
 assert.equal(await messages('c'),undefined)
 assert.equal((await messages('a','chat')).length,1)
 assert.equal((await messages('b','chat',{...chat,text:'<script>'})).length,1)
 cookies.set('b',cookies.get('a'))
 assert.equal(await messages('b'),undefined)
 await post('a','logout')
 assert.equal(await messages('a'),undefined)
})

test('Google profile migration and two independent devices preserve stats, badges, history and guest isolation',async t=>{
 const clientId='devices.apps.googleusercontent.com'
 const {post,event,db,cookies}=await workerFixture(t,clientId)
 const {generateKeyPair,exportJWK,SignJWT}=await import('jose')
 const {privateKey,publicKey}=await generateKeyPair('RS256')
 const jwk=await exportJWK(publicKey)
 t.mock.method(globalThis,'fetch',async()=>Response.json({keys:[{...jwk,kid:'test',alg:'RS256'}]}))
 const login=async (k,sub='one')=>{
  const {nonce}=await post(k,'challenge')
  const credential=await new SignJWT({nonce}).setProtectedHeader({alg:'RS256',kid:'test'})
   .setAudience(clientId).setIssuedAt().setExpirationTime('3m').setIssuer('https://accounts.google.com').setSubject(sub).sign(privateKey)
  assert.equal((await post(k,'login',{credential,region:4})).signedIn,true)
 }
 const profile=async k=>event(await post(k,'init'),'profile')
 await profile('a')
 await post('a','edit',{name:'First player',avatar:6})
 const {day}=event(await post('a','standings'),'standings')
 await post('a','cup',{day,id:4})
 const history=[{kind:'Friend',region:4,opponent:3,score:650,other:500,correct:5,played:12}]
 db.prepare("UPDATE guest SET stats=?").run(JSON.stringify({games:1,correct:5,perfect:1,friends:1,wins:1,history,total:650,best:650}))
 await login('a')
 const first=await profile('a')
 assert.equal(first.name,'First player')
 assert.equal(first.avatar,6)
 assert.equal(first.perfect,1)
 assert.deepEqual(first.history,history)
 await profile('b')
 await post('b','edit',{name:'Separate guest',avatar:1})
 await login('b')
 assert.deepEqual(await profile('b'),first)
 assert.equal(event(await post('b','standings'),'standings').used,true)
 assert.ok(event(await post('b','cup',{day,id:3}),'standings').used)
 const host=await post('a','host',{id:4})
 assert.ok(event(await post('b','friend',{id:3,code:host.game}),'self'))
 await post('b','edit',{name:'Updated player',avatar:2})
 await post('b','region',{id:12})
 const updated=event(await post('a','refresh'),'profile')
 assert.equal(updated.name,'Updated player')
 assert.equal(updated.avatar,2)
 assert.equal(updated.region,12)
 assert.equal(updated.games,1)
 let now=Date.now()
 t.mock.method(Date,'now',()=>now)
 let response=await post('b','practice',{id:12})
 for(let i=1;i<=5;i++){
  now+=16000
  await post('b','poll',{game:response.game})
  now+=2400
  response=await post('b','poll',{game:response.game})
 }
 const saved=await profile('a')
 assert.equal(saved.games,2)
 assert.equal(saved.history.length,2)
 assert.deepEqual(saved.history[1],history[0])
 assert.equal(saved.history[0].kind,'Practice')
 assert.equal(saved.perfect,1)
 assert.deepEqual(await profile('b'),saved)
 const token=cookies.get('b')
 await post('b','logout')
 cookies.set('b',token)
 assert.equal((await profile('b')).name,'Separate guest')
 assert.deepEqual(await profile('a'),saved)
 await login('b','two')
 assert.equal((await profile('b')).games,0)
 await post('a','logout')
 assert.equal((await profile('a')).games,0)
 await login('a')
 assert.deepEqual(await profile('a'),saved)
 db.exec('UPDATE chat_session SET expires=0')
 assert.equal((await post('a','refresh',{signedIn:true})).resetSession,true)
 assert.equal((await profile('a')).games,0)
})
