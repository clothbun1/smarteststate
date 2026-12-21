const quiz=require('./questions')
const dayKey=(now=Date.now())=>new Date(now+19800000).toISOString().slice(0,10)
module.exports=function cup(db){
 db.exec(`CREATE TABLE IF NOT EXISTS tournament(day TEXT PRIMARY KEY, category TEXT, deck TEXT);
 CREATE TABLE IF NOT EXISTS entry(day TEXT,token TEXT,region INTEGER,score INTEGER,correct INTEGER, PRIMARY KEY(day,token));
 CREATE INDEX IF NOT EXISTS entrants ON entry(token);`)
 function today(){
  const day=dayKey()
  let row=db.prepare('SELECT * FROM tournament WHERE day=?').get(day)
  if(!row){
   const category=quiz.categories[Math.floor(Date.parse(day)/86400000)%quiz.categories.length]
   row={day,category,deck:JSON.stringify(quiz(new Set(),category))}
   db.prepare('INSERT INTO tournament VALUES(?,?,?)').run(day,category,row.deck)
  }
  return row
 }
 function enter(p,day){
  const event=today()
  if(day!==event.day||!db.prepare('INSERT OR IGNORE INTO entry(day,token,region) VALUES(?,?,?)').run(day,p.key,p.id).changes)return null
  p.category=event.category
  p.day=day
  return JSON.parse(event.deck)
 }
 function finish(p){
  db.prepare('UPDATE entry SET score=?,correct=? WHERE day=? AND token=?').run(p.score,p.correct,p.day,p.key)
 }
 function standings(key,previous){
  const current=today()
  const day=previous?dayKey(Date.now()-86400000):current.day
  const category=db.prepare('SELECT category FROM tournament WHERE day=?').get(day)?.category
  const rows=db.prepare(`WITH ranked AS (
   SELECT rank() OVER(ORDER BY score DESC,correct DESC) AS position,name,avatar,region,score,correct,entry.token=? AS mine
   FROM entry JOIN player USING(token) WHERE day=? AND score IS NOT NULL)
   SELECT * FROM ranked WHERE position<=20 OR mine ORDER BY position`).all(key,day)
  const used=!!db.prepare('SELECT 1 FROM entry WHERE day=? AND token=?').get(day,key)
  return {day,category,rows,used,previous}
 }
 return {enter,finish,standings}
}
module.exports.dayKey=dayKey
