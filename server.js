const http=require('node:http'),fs=require('node:fs'),path=require('node:path')
const {DatabaseSync}=require('node:sqlite')
const {WebSocketServer}=require('ws')
const quiz=require('./questions')
const {searchMs,computerOpponent}=require('./matchmaking')
const regions=require('./public/regions.json')
const db=new DatabaseSync(process.env.DB_FILE||'scores.sqlite')
db.exec('CREATE TABLE IF NOT EXISTS region(id INTEGER PRIMARY KEY, rating INTEGER DEFAULT 1500, games INTEGER DEFAULT 0, wins INTEGER DEFAULT 0, correct INTEGER DEFAULT 0)')
regions.forEach((_,i)=>db.prepare('INSERT OR IGNORE INTO region(id) VALUES(?)').run(i))
db.exec('PRAGMA busy_timeout=3000')
const campaigns=require('./campaigns')(db,process.env.SPONSOR_DEMO==='1')
const cup=require('./cup')(db)
const profiles=require('./profiles')(db)
const {randomBytes}=require('node:crypto')
const board=()=>db.prepare('SELECT * FROM region ORDER BY (games>0) DESC, rating DESC,wins DESC,id').all()
const server=http.createServer((req,res)=>{
 const url=req.url.split('?')[0]
 const file=url==='/'?'index.html':url.slice(1)
 const type={html:'text/html',js:'text/javascript',css:'text/css',json:'application/json',svg:'image/svg+xml',woff2:'font/woff2',txt:'text/plain'}[path.extname(file).slice(1)]
 if(!type||! /^(icons\/)?[\w.-]+$/.test(file)){res.writeHead(404);return res.end()}
 fs.readFile(path.join(__dirname,'public',file),(err,data)=>{
  if(!err&&file==='index.html')profiles.session(req,res)
  res.writeHead(err?404:200,{'Content-Type':type,'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'"})
  res.end(data)
 })
})
const sockets=new WebSocketServer({server,path:'/live',maxPayload:4096,verifyClient:({req,origin})=>{
 try{return new URL(origin).host===req.headers.host&&!!profiles.identity(profiles.token(req))}
 catch{return false}
}})
const queue=new Set()
function send(p,type,data={}){
 if(p.readyState===1)p.send(JSON.stringify({type,...data}))
}
function broadcast(){
 const data={board:board(),online:sockets.clients.size}
 for(const p of sockets.clients)send(p,'board',data)
}
const duration=Number(process.env.ROUND_MS)||15000
const pause=Number(process.env.REVEAL_MS)||2200
const rooms=new Map()
function updateProfile(key){
 const profile=profiles.summary(key)
 for(const c of sockets.clients)if(c.key===key)send(c,'profile',profile)
}
function detach(p){
 queue.delete(p)
 clearTimeout(p.searchTimeout)
 if(p.room){
  rooms.delete(p.room)
  clearTimeout(p.expiry)
  p.room=null
 }
 if(p.rival){
  const o=p.rival
  p.rival=o.rival=null
  p.wants=o.wants=false
  send(o,'gone')
 }
}
function host(p){
 let code
 do{code=randomBytes(5).toString('hex').toUpperCase()}while(rooms.has(code))
 rooms.set(code,p)
 p.room=code
 p.expiry=setTimeout(()=>{detach(p);send(p,'expired')},600000)
 send(p,'room',{code})
}
function match(a,b,kind=b?'Live':'Practice',deck,fromSearch=false){
 const solo=kind==='Cup'
 const privateGame=kind==='Friend'||(kind==='Practice'&&!fromSearch)||(kind==='Rematch'&&a.privateGame===true)
 a.privateGame=privateGame
 if(b){b.category=a.category;b.privateGame=privateGame}
 const ranked=kind==='Live'&&!!b&&a.key!==b.key&&a.id!==b.id
 for(const p of [a,b].filter(Boolean))p.identity=profiles.identity(p.key)
 const players=[a,b||{...(fromSearch?computerOpponent():{id:null}),recent:[]}]
 const questions=deck||quiz(new Set(players.flatMap(p=>p.recent)),players,a.category,privateGame)
 let index=0,timer,botTimer,start,phase
 const both=fn=>players.forEach((p,i)=>fn(p,players[1-i],i))
 function finish(leaver){
  clearTimeout(timer);clearTimeout(botTimer);phase='done'
  const complete=index===5
  const counted=ranked&&complete
  if(complete)db.exec('BEGIN')
  if(counted){
   const current=board()
   const [x,y]=players.map(p=>current.find(r=>r.id===p.id).rating)
   const result=a.score===b.score ? 0.5 : Number(a.score>b.score)
   const delta=Math.round(32*(result-1/(1+10**((y-x)/400))))
   both((p,o,i)=>{
    p.delta=i?-delta:delta
    db.prepare('UPDATE region SET rating=rating+?, games=games+1, wins=wins+?, correct=correct+? WHERE id=?').run(p.delta,Number(p.score>o.score),p.correct,p.id)
   })
  }
  if(complete){
   if(solo){cup.finish(a);campaigns.participation(a,true)}
   else both((p,o)=>{if(p.key)profiles.record(p,o,kind)})
   db.exec('COMMIT')
   if(counted)broadcast()
   both(p=>{if(p.key)updateProfile(p.key)})
  }
  both((p,o)=>{
   p.game=null
   const replay=!!(complete&&b&&!leaver)
   if(replay)p.rival=o
   send(p,'end',{sponsor:solo?p.sponsor:campaigns.active('result'),kind,fromSearch,replay,score:p.score,other:o.score,correct:p.correct,delta:p.delta,aborted:!complete})
  })
 }
 function next(){
  if(index===5)return finish()
  phase='answer';start=Date.now()
  const {question,options}=questions[index]
  both((p,o)=>{
   p.choice=null
   p.recent=[...p.recent.slice(-14),question]
   const localized=questions[index][p.lang]||{question,options}
   const {outline,capitalOf}=questions[index]
   const drawing=outline&&regions.find(r=>r.name===outline)
   send(p,'round',{kind,outline:drawing&&[drawing.box,drawing.d],capitalOf,identity:o.identity,...localized,number:index+1,duration,opponent:o.id,score:p.score,other:o.score})
  })
  timer=setTimeout(reveal,duration)
  if(!b&&!solo)botTimer=setTimeout(()=>answer(players[1],Math.random()<.55?questions[index].key:Math.floor(Math.random()*4)),duration*(.18+Math.random()*.6))
 }
 function answer(p,choice){
  if(phase!=='answer'||p.choice!==null||Date.now()-start>=duration)return
  p.choice=choice
  p.points=choice===questions[index].key?100+Math.round(50*(1-(Date.now()-start)/duration)):0
  if(solo||players.every(x=>x.choice!==null))reveal()
 }
 function reveal(){
  phase='reveal';clearTimeout(timer);clearTimeout(botTimer)
  const key=questions[index++].key
  both(p=>{if(p.choice===key){p.correct++;p.score+=p.points}})
  both((p,o)=>send(p,'reveal',{key,choice:p.choice,score:p.score,other:o.score,points:p.choice===key?p.points:0}))
  timer=setTimeout(next,pause)
 }
 both(p=>Object.assign(p,{game:{answer:(choice,n)=>{if(n===index+1)answer(p,choice)},leave:()=>finish(p)},score:0,correct:0,delta:null}))
 next()
}
sockets.on('connection',(p,req)=>{
 p.key=profiles.token(req)
 send(p,'profile',profiles.summary(p.key))
 send(p,'campaigns',campaigns.inventory())
 p.recent=[];p.alive=true
 p.on('pong',()=>p.alive=true)
 p.on('error',()=>p.terminate())
 broadcast()
 p.on('close',()=>{detach(p);p.game?.leave();broadcast()})
 p.on('message',raw=>{
  let m
  try{m=JSON.parse(raw)}catch{return}
  if(!m)return
  if(m.type==='measure')return campaigns.measure(p.key,m)
  if(m.type==='campaigns')return send(p,'campaigns',campaigns.inventory())
  if(m.type==='enquire'){
   if(p.nextLead>Date.now())return send(p,'enquiry',{status:'limit'})
   p.nextLead=Date.now()+10000
   return send(p,'enquiry',{status:campaigns.enquire(m)})
  }
  if(m.type==='leave'){detach(p);p.game?.leave();return send(p,'home')}
  if(p.game){
   if(m.type==='answer'&&[0,1,2,3].includes(m.choice))p.game.answer(m.choice,m.number)
   return
  }
  if(m.type==='standings'){
   const data=cup.standings(p.key,m.previous===true)
   return send(p,'standings',{...data,sponsor:campaigns.active('cup',data.day)})
  }
  if(m.type==='edit'){
   if(profiles.edit(p.key,m))updateProfile(p.key)
   else send(p,'invalid')
   return
  }
  if(m.type==='rematch'){
   const o=p.rival
   if(!o||o.readyState!==1)return send(p,'gone')
   if(p.wants)return
   p.wants=true
   if(!o.wants){send(o,'offer');return send(p,'requested')}
   p.rival=o.rival=null
   p.wants=o.wants=false
   return match(p,o,'Rematch')
  }
  if(m.type==='decline'){detach(p);return send(p,'gone')}
  if(!Number.isInteger(m.id)||!regions[m.id])return
  if(!['host','friend','practice','join','cup'].includes(m.type))return
  detach(p)
  p.id=m.id
  p.lang=['hi','mr'].includes(m.lang)?m.lang:'en'
  p.category=quiz.topics.includes(m.topic)?m.topic:'mixed'
  if(m.type==='cup'){
   const deck=cup.enter(p,m.day)
   if(!deck)return send(p,'standings',cup.standings(p.key,false))
   p.sponsor=campaigns.active('cup',p.day)
   campaigns.participation(p,false)
   return match(p,null,'Cup',deck)
  }
  if(m.type==='host')return host(p)
  if(m.type==='friend'){
   const o=rooms.get(m.code)
   if(!o||o.readyState!==1)return send(p,'expired')
   if(o.key===p.key)return send(p,'self')
   detach(o)
   return match(o,p,'Friend')
  }
  if(m.type==='practice')return match(p)
  const waiting=[...queue].filter(o=>o.category===p.category&&o.searchUntil>Date.now()&&o.key!==p.key&&o.id!==p.id&&o.readyState===1)
  const rival=waiting[Math.floor(Math.random()*waiting.length)]
  if(rival){detach(rival);return match(rival,p)}
  queue.add(p)
  p.searchUntil=Date.now()+searchMs
  p.searchTimeout=setTimeout(()=>{
   if(queue.delete(p)&&p.readyState===1)match(p,null,'Practice',null,true)
  },searchMs)
  send(p,'waiting',{duration:searchMs})
 })
})
setInterval(()=>{for(const p of sockets.clients){if(!p.alive)p.terminate();else{p.alive=false;p.ping()}}},20000).unref()
server.listen(Number(process.env.PORT)||3000,process.env.HOST||'127.0.0.1',()=>console.log('Quiz listening on',server.address()))
