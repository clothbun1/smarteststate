const {randomBytes}=require('node:crypto')

module.exports=function profiles(db){
 db.exec(`
 CREATE TABLE IF NOT EXISTS player(
   token TEXT PRIMARY KEY, name TEXT, avatar INTEGER
 );
 CREATE TABLE IF NOT EXISTS result(
   id INTEGER PRIMARY KEY, token TEXT, kind TEXT, region INTEGER, opponent INTEGER,
   rival TEXT, score INTEGER, other INTEGER, correct INTEGER, played INTEGER
 );
 CREATE INDEX IF NOT EXISTS history ON result(token,id);
 `)
 if(!db.prepare('PRAGMA table_info(result)').all().some(c=>c.name==='category'))
  db.exec("ALTER TABLE result ADD COLUMN category TEXT DEFAULT 'mixed'")
 const lookup=db.prepare('SELECT name,avatar FROM player WHERE token=?')
 const token=req=>req.headers.cookie?.match(/(?:^|;\s*)ss_guest=([a-f0-9]{48})(?:;|$)/)?.[1]
 function session(req,res){
  let key=token(req)
  if(!key||!lookup.get(key)){
   key=randomBytes(24).toString('hex')
   db.prepare('INSERT INTO player VALUES(?,?,?)').run(key,'Player '+randomBytes(2).toString('hex').toUpperCase(),Math.floor(Math.random()*8))
  }
  const secure=req.socket.encrypted||req.headers['x-forwarded-proto']==='https'
  res.setHeader('Set-Cookie','ss_guest='+key+'; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000'+(secure?'; Secure':''))
  res.setHeader('Cache-Control','private, no-store')
 }
 function edit(key,m){
  if(typeof m.name!=='string'||!/^([\p{L}\p{M}\p{N} _-]){2,20}$/u.test(m.name.trim())||!Number.isInteger(m.avatar)||m.avatar<0||m.avatar>7)return false
  db.prepare('UPDATE player SET name=?,avatar=? WHERE token=?').run(m.name.trim(),m.avatar,key)
  return true
 }
 function record(p,o,kind){
  db.prepare('INSERT INTO result(token,kind,region,opponent,rival,score,other,correct,played,category) VALUES(?,?,?,?,?,?,?,?,?,?)')
   .run(p.key,kind,p.id,o.id,o.identity?.name||'Practice bot',p.score,o.score,p.correct,Date.now(),p.category)
 }
 function summary(key){
  const stats=db.prepare(`SELECT count(*) games,total(score>other) wins,total(score=other) draws,
   total(correct) correct,max(score) best,round(avg(score)) average,total(correct=5) perfect
   FROM result WHERE token=?`).get(key)
  let streak=0,longest=0
  for(const r of db.prepare('SELECT score>other AS won FROM result WHERE token=? ORDER BY id').iterate(key)){
   streak=r.won?streak+1:0
   longest=Math.max(longest,streak)
  }
  const history=db.prepare('SELECT kind,category,region,opponent,rival,score,other,correct,played FROM result WHERE token=? ORDER BY id DESC LIMIT 8').all(key)
  const extra=db.prepare("SELECT count(DISTINCT category) topics,total(kind='Friend') friends,total(kind='Live' AND score>other) rankedWins FROM result WHERE token=?").get(key)
  const cups=db.prepare('SELECT count(*) n FROM entry WHERE token=? AND score IS NOT NULL').get(key).n
  return {...lookup.get(key),...stats,...extra,cups,streak,longest,history}
 }
 return {token,session,edit,record,summary,identity:key=>key&&lookup.get(key)}
}
