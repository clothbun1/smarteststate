// Stateless HTTP transport. D1 revisions serialize concurrent answers and final scores.
const dayKey=(time=Date.now())=>new Date(time+19800000).toISOString().slice(0,10)
const uid=()=>crypto.randomUUID().replaceAll('-','')
const hash=async str=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(str))),x=>x.toString(16).padStart(2,'0')).join('')
const slots=['partner','banner','result','cup']
const validText=(s,max)=>typeof s==='string'&&s.trim()&&s.length<=max&&!/[<>\x00-\x1f]/.test(s)
const headers={'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Cross-Origin-Opener-Policy':'same-origin-allow-popups','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Content-Security-Policy':"default-src 'self'; img-src 'self' data:; script-src 'self' https://accounts.google.com/gsi/client; connect-src 'self' https://accounts.google.com/gsi/; frame-src https://accounts.google.com/gsi/; style-src 'self' https://accounts.google.com/gsi/style 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",'Cache-Control':'no-store'}
// Boot an empty D1 after Wrangler provisions it. Do not cache an in-flight
// request across Worker contexts. D1 batches are atomic and repeatable.
let schemaReady=false
async function ensureLaunchSchema(db){
 if(schemaReady)return
 const required=launchSchema.map(sql=>sql.split(/\s+/)[5])
 const existing=await db.prepare("SELECT name FROM sqlite_master WHERE type IN ('table','index')").all()
 const names=new Set(existing.results.map(row=>row.name))
 if(required.some(name=>!names.has(name)))await db.batch(launchSchema.map(sql=>db.prepare(sql)))
 schemaReady=true
}
export default {
 async fetch(req,env){
  const url=new URL(req.url)
  if(url.pathname==='/health'){
   try{await ensureLaunchSchema(env.DB);await env.DB.prepare('SELECT id FROM guest LIMIT 1').first();return Response.json({ok:true},{headers})}
   catch{return new Response('Unavailable',{status:503,headers})}
  }
  if(url.pathname!=='/api'){
   const asset=assets[url.pathname==='/'?'/index.html':url.pathname]
   if(!asset)return new Response('Not found',{status:404,headers})
   return new Response(Uint8Array.from(atob(asset[1]),c=>c.charCodeAt(0)),{headers:{...headers,'Content-Type':asset[0]+(asset[0].startsWith('text/')?'; charset=utf-8':''),'Cache-Control':/woff2|svg/.test(asset[0])?'public,max-age=86400':'no-cache'}})
  }
  if(req.method!=='POST'||req.headers.get('origin')!==url.origin||!req.headers.get('content-type')?.startsWith('application/json')||Number(req.headers.get('content-length'))>4096)return new Response('Forbidden',{status:403,headers})
  const m=await req.json().catch(()=>null)
  if(!m||typeof m.type!=='string'||typeof m.key!=='string'||!/^([a-f0-9]{32})$/.test(m.key)||JSON.stringify(m).length>3000)return new Response('Invalid input',{status:400,headers})
  try{
   await ensureLaunchSchema(env.DB)
   const guest=await hash(m.key)
   if(['challenge','login','logout'].includes(m.type))return await authenticate(req,env.DB,m,guest,env.GOOGLE_CLIENT_ID)
   const user=await sessionAccount(req,env.DB,guest)
   if(m.type!=='init'&&typeof m.signedIn==='boolean'&&m.signedIn!==!!user)
    return Response.json({resetSession:true},{headers})
   if(user&&m.type==='init')await linkProfile(env.DB,guest,user.subject,m.region)
   const key=user?accountKey(user.subject):guest
   return Response.json(await serve(env.DB,m,key,!!user,!!env.GOOGLE_CLIENT_ID),{headers})
  }
  catch(e){console.error('Game request failed',e.name);return new Response('Retry',{status:503,headers})}
 }
}
async function serve(db,m,key,signedIn,configured){
 const now=Date.now(),day=dayKey(now)
 const sql=(q,...p)=>db.prepare(q).bind(...p)
 const get=(q,...p)=>sql(q,...p).first()
 const run=(q,...p)=>sql(q,...p).run()
 const rows=async(q,...p)=>(await sql(q,...p).all()).results
 const events=[]
 const emit=(type,data={})=>events.push({type,...data})
 let game=typeof m.game==='string'&&/^[A-F0-9]{10,32}$/.test(m.game)?m.game:null
 const out=(delay=0)=>({events,game,delay})
 const profile=async()=>{
  const p=await get('SELECT name,avatar,stats FROM guest WHERE id=?',key)
  const {played,topics,history=[],...stats}=JSON.parse(p.stats)
  emit('profile',{games:0,wins:0,draws:0,correct:0,best:null,average:null,streak:0,longest:0,perfect:0,friends:0,rankedWins:0,cups:0,history:history.map(({category,...item})=>item),...stats,name:p.name,avatar:p.avatar})
 }
 const board=async()=>{
  const data=await rows('SELECT * FROM ranking')
  const table=Array.from({length:36},(_,id)=>data.find(x=>x.id===id)||{id,rating:1500,games:0,wins:0,correct:0})
  table.sort((a,b)=>Number(b.games>0)-Number(a.games>0)||b.rating-a.rating||b.wins-a.wins||a.id-b.id)
  emit('board',{board:table,online:(await get('SELECT count(*) n FROM guest WHERE seen>?',now-65000)).n})
 }
 const inventory=async date=>{
  const ads=await rows('SELECT id,slot,brand,headline,cta,url FROM campaign WHERE paused=0 AND start<=? AND end>=?',date,date)
  return Object.fromEntries(ads.filter(x=>slots.includes(x.slot)&&/^https:\/\//i.test(x.url)).map(x=>[x.slot,x]))
 }
 const daily=async date=>{
  let event=await get('SELECT * FROM daily WHERE day=?',date)
  if(!event&&date===day){
   const cat=categories[Math.floor(Date.parse(day)/86400000)%categories.length]
   await run('INSERT OR IGNORE INTO daily VALUES(?,?,?)',day,cat,JSON.stringify(cupDeck(cat)))
   event=await get('SELECT * FROM daily WHERE day=?',day)
  }
  return event
 }
 const standings=async()=>{
  const previous=m.previous===true,date=previous?dayKey(now-86400000):day
  const event=await daily(date)
  const top=await rows(`WITH ranked AS (SELECT rank() OVER(ORDER BY score DESC,correct DESC) AS position,name,avatar,region,score,correct,guest.id=? AS mine FROM entry JOIN guest ON guest.id=entry.guest WHERE day=? AND score IS NOT NULL)
  SELECT * FROM ranked WHERE position<=20 OR mine ORDER BY mine DESC,position LIMIT 100`,key,date)
  emit('standings',{previous,day:date,rows:top.sort((a,b)=>a.position-b.position),sponsor:(await inventory(date)).cup,used:!!await get('SELECT 1 FROM entry WHERE day=? AND guest=?',date,key)})
 }
 if(m.type==='init'){
  await run('INSERT INTO guest(id,name,avatar,seen) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET seen=excluded.seen',key,'Player '+uid().slice(0,4).toUpperCase(),Math.floor(Math.random()*8),now)
  emit('auth',{configured,signedIn})
  await profile();await board();emit('campaigns',await inventory(day))
  if(Math.random()<.03)await run('DELETE FROM arena WHERE changed<?',now-86400000)
  return out()
 }
 if(m.type==='region'){
  if(signedIn&&Number.isInteger(m.id)&&m.id>=0&&m.id<36)
   await run("UPDATE guest SET stats=json_set(stats,'$.region',?) WHERE id=?",m.id,key)
  return out()
 }
 if(m.type==='sync'){await profile();return out()}
 if(m.type==='refresh'||m.type==='campaigns'){
  if(signedIn&&m.type==='refresh')await profile()
  await run('UPDATE guest SET seen=? WHERE id=?',now,key)
  await board();emit('campaigns',await inventory(day));return out()
 }
 if(m.type==='standings'){await standings();return out()}
 if(m.type==='measure'){
  if(slots.includes(m.slot)&&['views','clicks'].includes(m.metric)&&Number.isSafeInteger(m.campaign)&&(await inventory(day))[m.slot]?.id===m.campaign)
   await run('INSERT OR IGNORE INTO metrics VALUES(?,?,?,?)',m.campaign,day,await hash(day+key+m.campaign),m.metric)
  return out()
 }
 if(m.type==='enquire'){
  if(!validText(m.company,60)||!validText(m.email,120)||!/^\S+@[^@\s]+\.[^@\s]+$/.test(m.email)||!validText(m.brief,250)||m.consent!==true||!slots.includes(m.slot))emit('enquiry',{status:'invalid'})
  else{
   const r=await run(`INSERT INTO enquiry(day,company,email,slot,brief,guest) SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM enquiry WHERE day=? AND (guest=? OR lower(email)=lower(?)))<3`,day,m.company,m.email,m.slot,m.brief,key,day,key,m.email)
   emit('enquiry',{status:r.meta.changes?'saved':'limit'})
  }
  return out()
 }
 if(m.type==='edit'){
  if(typeof m.name!=='string'||!/^([\p{L}\p{M}\p{N} _-]){2,20}$/u.test(m.name.trim())||!Number.isInteger(m.avatar)||m.avatar<0||m.avatar>7)emit('invalid')
  else{await run('UPDATE guest SET name=?,avatar=? WHERE id=?',m.name.trim(),m.avatar,key);await profile()}
  return out()
 }
 const start=['host','friend','cup','join','practice'].includes(m.type)
 if(start){
  if(!Number.isInteger(m.id)||m.id<0||m.id>=36)return out()
  const person=await get(`UPDATE guest SET budget=CASE WHEN windowStart<? THEN 1 ELSE budget+1 END,windowStart=CASE WHEN windowStart<? THEN ? ELSE windowStart END,seen=? WHERE id=? AND (windowStart<? OR budget<20) RETURNING name,avatar`,now-60000,now-60000,now,now,key,now-60000)
  if(!person){emit('limit');return out()}
  if(game)await run("UPDATE arena SET status='closed',rev=rev+1 WHERE id=? AND (a=? OR b=?) AND status IN ('queue','intro','practiceOffer','host','done')",game,key,key)
  game=null
  let category=topics.includes(m.topic)?m.topic:'mixed'
  const human={id:m.id,identity:person,lang:['hi','mr'].includes(m.lang)?m.lang:'en'}
  let kind='Live',status='play',deck
  if(m.type==='cup'){
   const event=await daily(day)
   if(m.day!==day||!(await run('INSERT OR IGNORE INTO entry(day,guest,region) VALUES(?,?,?)',day,key,m.id)).meta.changes){await standings();return out()}
   category=event.category;kind='Cup';deck=JSON.parse(event.deck)
  }else if(m.type==='practice')kind='Practice'
  else if(m.type==='host'){kind='Friend';status='host'}
  else if(m.type==='friend'){
   if(typeof m.code!=='string'||!/^[A-F0-9]{10}$/.test(m.code)){emit('expired');return out()}
   const host=await get("SELECT a FROM arena WHERE id=? AND status='host' AND changed>?",m.code,now-600000)
   if(!host||host.a===key){emit(host?'self':'expired');return out()}
   game=m.code
  }else status='queue'
  if(game||status==='queue'){
   const target=game?"id=? AND status='host' AND changed>?":"status='queue' AND category=? AND region<>? AND changed>?"
   const params=game?[game,now-600000]:[category,m.id,now-searchMs]
   const joined=await get(`UPDATE arena SET b=?,status='play',rev=rev+1,changed=?,data=json_set(data,'$.people[1]',json(?),'$.since',?) WHERE id=(SELECT id FROM arena WHERE a<>? AND ${target} ORDER BY changed LIMIT 1) RETURNING id`,key,now,JSON.stringify(human),now,key,...params)
   if(game&&!joined){game=null;emit('expired');return out()}
   game=joined?.id
  }
  if(!game){
   game=uid().slice(0,status==='host'?10:32).toUpperCase()
   const data={kind,day,people:[human,{id:null}],deck:deck||(status==='play'?quiz(new Set(),[human],category,true):null),n:0,since:now,scores:[0,0],correct:[0,0],answers:[null,null],points:[0,0],delta:[null,null],series:0}
   await run('INSERT INTO arena VALUES(?,?,NULL,?,?,?,?,0,?)',game,key,m.id,category,status,now,JSON.stringify(data))
   if(status==='host'){emit('room',{code:game});return out(1100)}
   if(status==='queue'){
    const remaining=Math.max(0,now+searchMs-Date.now())
    emit('waiting',{duration:remaining})
    return out(Math.max(1,Math.min(850,remaining)))
   }
  }
 }
 if(!game){if(m.type==='leave')emit('home');return out()}
 for(let retry=0;retry<5;retry++){
  const row=await get('SELECT * FROM arena WHERE id=? AND (a=? OR b=?)',game,key,key)
  if(!row){game=null;emit('home');return out()}
  const {a,b,category,rev}=row
  const i=a===key?0:1,j=1-i
  let status=row.status,dirty=false,finish=false
  const d=JSON.parse(row.data)
  const {kind,people,scores,correct}=d
  if(status==='redirect'){game=d.target;continue}
  if(m.type==='leave'||m.type==='decline'){
   await run("UPDATE arena SET status='closed',rev=rev+1 WHERE id=?",game)
   game=null;emit(m.type==='leave'?'home':'gone');return out()
  }
  if(status==='closed'){
   game=null
   if(d.finished)emit('gone')
   else if(kind==='Friend'&&!b)emit('expired')
   else emit('end',{kind,aborted:true})
   return out()
  }
  if(status==='host'||status==='queue'){
   if(status==='host'&&now-row.changed>600000){game=null;emit('expired');return out()}
   if(status==='host')return out(1100)
   // A queue row keeps its original timestamp. Polls must never extend the search.
   const deadline=row.changed+searchMs
   if(now>=deadline){
    // Race a final real join or cancellation using the same revision. Only one wins.
    people[1]=computerOpponent()
    Object.assign(d,{kind:'Practice',fromSearch:true,deck:quiz(new Set(),people,category),since:now})
    await run("UPDATE arena SET status='play',rev=rev+1,data=?,changed=? WHERE id=? AND status='queue' AND b IS NULL AND rev=?",JSON.stringify(d),now,game,rev)
    continue
   }
   if(now-row.changed>1000){
    const other=await get("SELECT id,a,rev FROM arena WHERE id<? AND status='queue' AND category=? AND a<>? AND region<>? AND changed>? LIMIT 1",game,category,a,row.region,now-searchMs)
    if(other){
     const pair=await db.batch([
      sql(`UPDATE arena SET b=?,status='play',rev=rev+1,changed=?,data=json_set(data,'$.people[1]',json(?),'$.since',?) WHERE id=? AND rev=? AND EXISTS(SELECT 1 FROM arena WHERE id=? AND rev=?)`,a,now,JSON.stringify(people[0]),now,other.id,other.rev,game,rev),
      sql("UPDATE arena SET status='redirect',data=?,rev=rev+1 WHERE id=? AND rev=? AND changes()=1",JSON.stringify({target:other.id}),game,rev)])
     if(pair[0].meta.changes){game=other.id;continue}
    }
   }
   return out(Math.max(1,Math.min(850,deadline-Date.now())))
  }
  // Honor outstanding offers from tabs opened before this release.
  if(status==='practiceOffer'){
   if(m.type!=='acceptPractice'){emit('practiceOffer');return out()}
   people[1]=computerOpponent()
   Object.assign(d,{kind:'Practice',fromSearch:true})
   status='play'
  }
  // Resume matches already in the previous deployment's introduction phase.
  if(status==='intro')status='play'
  // Both language choices are known only after pairing. Commit one shared draw
  // under the arena revision before either player can see the first question.
  if(status==='play'&&!d.deck){
   d.deck=quiz(new Set(),people,category,kind==='Friend'||(kind==='Practice'&&!d.fromSearch))
   d.since=now
   await run('UPDATE arena SET status=?,rev=rev+1,data=?,changed=? WHERE id=? AND rev=?',status,JSON.stringify(d),now,game,rev)
   continue
  }
  if(status==='done'){
   // Only the two participants may read or post, and only on the result screen.
   if(b&&configured&&now-(d.ended||row.changed)<600000){
    const user=signedIn
    let warning=''
    if(user&&m.type==='chat'&&m.series===d.series){
     const messages=d.chat||=[]
     if(!validText(m.text,200))warning='Use 1–200 characters without angle brackets.'
     else if(messages.length>=60)warning='Chat limit reached.'
     else if(messages.some(x=>x.side===i&&now-x.time<1500))warning='Please wait before sending again.'
     else{
      messages.push({side:i,text:m.text.trim(),time:now})
      const saved=await run("UPDATE arena SET data=?,rev=rev+1 WHERE id=? AND rev=? AND status='done'",JSON.stringify(d),game,rev)
      if(!saved.meta.changes)continue
     }
    }
    emit('conversation',{series:d.series,signedIn:!!user,warning,messages:user?(d.chat||[]).map(x=>({mine:x.side===i,text:x.text})):[]})
   }else if(b&&configured)emit('conversation',{expired:true})

   if(m.type==='rematch'&&b&&d.wants!==i){
    if(d.wants===j){
     const privateGame=kind==='Friend'||d.privateGame===true
     Object.assign(d,{kind:'Rematch',privateGame,chat:[],ended:null,answers:[null,null],scores:[0,0],correct:[0,0],points:[0,0],delta:[null,null],n:0,series:d.series+1,since:now,wants:null,finished:false,deck:quiz(new Set(d.deck.map(q=>q.question)),people,category,privateGame)})
     status='play'
    }else d.wants=i
    const changed=await run('UPDATE arena SET status=?,rev=rev+1,data=?,changed=? WHERE id=? AND rev=?',status,JSON.stringify(d),now,game,rev)
    if(changed.meta.changes&&status==='play')return out(50)
    continue
   }
   const tag=game+d.series+'end'
   if(m.last!==tag){
    await profile();await board()
    const ads=await inventory(kind==='Cup'?d.day:day)
    emit('end',{tag,kind,fromSearch:!!d.fromSearch,score:scores[i],other:scores[j],correct:correct[i],delta:d.delta[i],replay:!!b,sponsor:kind==='Cup'?ads.cup:ads.result})
   }
   if(d.wants===i||d.wants===j)emit(d.wants===i?'requested':'offer')
   if(!b)game=null
   return out(b?1800:0)
  }
  if(now-row.changed>180000){game=null;emit('home');return out()}
  const q=d.deck[d.n]
  if(status==='reveal'&&now>=d.since+2350){
   dirty=true
   if(d.n===4){finish=true;status='done';d.finished=true;d.ended=now}
   else{status='play';d.n++;d.since=now;d.answers=[null,null];d.points=[0,0]}
  }else if(status==='play'){
   const elapsed=Math.max(0,now-d.since)
   function answer(side,choice,ms){
    d.answers[side]=choice
    d.points[side]=choice===q.key?100+Math.round(50*(1-ms/15000)):0
    dirty=true
   }
   if(m.type==='answer'&&m.number===d.n+1&&d.answers[i]===null&&[0,1,2,3].includes(m.choice)&&elapsed<15000)answer(i,m.choice,elapsed)
   if(kind==='Practice'&&d.answers[1]===null&&elapsed>=2000)answer(1,Math.random()<.55?q.key:Math.floor(Math.random()*4),2000)
   if(elapsed>=15000||(d.answers[0]!==null&&(kind==='Cup'||d.answers[1]!==null))){
    for(const k of [0,1]){scores[k]+=d.points[k];if(d.points[k])correct[k]++}
    status='reveal';d.since=now;dirty=true
   }
  }
  if(dirty){
   const batch=[]
   const guard='EXISTS(SELECT 1 FROM arena WHERE id=? AND rev=?)'
   if(finish&&kind==='Cup'){
    batch.push(sql('UPDATE entry SET score=?,correct=? WHERE day=? AND guest=? AND '+guard,scores[0],correct[0],d.day,a,game,rev),
     sql("UPDATE guest SET stats=json_set(stats,'$.cups',coalesce(json_extract(stats,'$.cups'),0)+1) WHERE id=? AND "+guard,a,game,rev))
   }else if(finish){
    const ranked=kind==='Live'&&!!b&&a!==b&&people[0].id!==people[1].id&&
     people.every(p=>Number.isInteger(p.id)&&!p.identity?.computer)
    if(ranked){
     const ratings=await rows('SELECT id,rating FROM ranking WHERE id IN (?,?)',people[0].id,people[1].id)
     const [x,y]=people.map(p=>ratings.find(r=>r.id===p.id)?.rating??1500)
     const diff=Math.round(32*((scores[0]===scores[1]?0.5:Number(scores[0]>scores[1]))-1/(1+10**((y-x)/400))))
     d.delta=[diff,-diff]
    }
    for(const k of b?[0,1]:[0]){
     const id=k?b:a,op=people[1-k],win=Number(scores[k]>scores[1-k])
     if(ranked)batch.push(sql(`INSERT INTO ranking SELECT ?,?,1,?,? WHERE ${guard} ON CONFLICT(id) DO UPDATE SET rating=rating+?,games=games+1,wins=wins+?,correct=correct+?`,people[k].id,1500+d.delta[k],win,correct[k],game,rev,d.delta[k],win,correct[k]))
     // Different devices may finish separate games simultaneously. Increment
     // from the current row inside D1's transaction, never a stale JS snapshot.
     const item={kind,region:people[k].id,opponent:op.id,rival:op.identity?.name||'Practice bot',score:scores[k],other:scores[1-k],correct:correct[k],played:now}
     batch.push(sql(`UPDATE guest SET stats=json_set(stats,
      '$.games',coalesce(stats->>'games',0)+1,
      '$.wins',coalesce(stats->>'wins',0)+?,
      '$.draws',coalesce(stats->>'draws',0)+?,
      '$.correct',coalesce(stats->>'correct',0)+?,
      '$.total',coalesce(stats->>'total',0)+?,
      '$.average',cast(round(1.0*(coalesce(stats->>'total',0)+?)/(coalesce(stats->>'games',0)+1)) as integer),
      '$.best',max(coalesce(stats->>'best',0),?),
      '$.perfect',coalesce(stats->>'perfect',0)+?,
      '$.streak',(coalesce(stats->>'streak',0)+1)*?,
      '$.longest',max(coalesce(stats->>'longest',0),(coalesce(stats->>'streak',0)+1)*?),
      '$.friends',coalesce(stats->>'friends',0)+?,
      '$.rankedWins',coalesce(stats->>'rankedWins',0)+?,
      '$.history',json((SELECT json_group_array(json(value)) FROM (
       SELECT ? AS value UNION ALL SELECT value FROM json_each(guest.stats,'$.history') WHERE key<7
      )))
     ) WHERE id=? AND `+guard,win,Number(scores[k]===scores[1-k]),correct[k],scores[k],scores[k],scores[k],
      Number(correct[k]===5),win,win,Number(kind==='Friend'),Number(ranked&&win),JSON.stringify(item),id,game,rev))

    }
   }
   batch.push(sql('UPDATE arena SET data=?,status=?,changed=?,rev=rev+1 WHERE id=? AND rev=?',JSON.stringify(d),status,now,game,rev))
   const res=await db.batch(batch)
   if(!res.at(-1).meta.changes||finish)continue
  }
  const tag=game+'-'+d.series+'-'+d.n
  if(m.last!==tag&&m.last!==tag+'r'){
   const question=d.deck[d.n],lang=people[i].lang ?? m.lang
   const local=(['hi','mr'].includes(lang)&&question[lang])||question
   const drawing=question.outline&&mapRegions.find(r=>r.name===question.outline)
   emit('round',{tag,kind,outline:drawing&&[drawing.box,drawing.d],capitalOf:question.capitalOf,identity:people[j].identity,opponent:people[j].id,question:local.question,options:local.options,score:scores[i],other:scores[j],number:d.n+1,duration:Math.max(1,15000-(now-d.since))})
  }
  if(status==='reveal'&&m.last!==tag+'r')emit('reveal',{tag:tag+'r',key:d.deck[d.n].key,choice:d.answers[i],score:scores[i],other:scores[j],points:d.points[i]})
  return out(status==='reveal'?Math.max(150,d.since+2350-now):b?700:Math.max(150,Math.min(d.since+(kind==='Practice'&&d.answers[1]===null?2000:15000)-now,15000)))
 }
 return out(300)
}
