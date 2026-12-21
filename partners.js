// Local operator console. No management routes or enquiry data are exposed to visitors.
const {DatabaseSync}=require('node:sqlite')
const db=new DatabaseSync(process.env.DB_FILE||'scores.sqlite')
db.exec('PRAGMA busy_timeout=3000')
const campaigns=require('./campaigns')(db)
const [cmd,arg,value]=process.argv.slice(2)
const id=Number(arg)
function update(query,...values){
 if(!Number.isSafeInteger(id)||!db.prepare(query).run(...values,id).changes)throw Error('No matching ID')
 console.log('Updated',id)
}
try{
 switch(cmd){
 case 'book':{
  const c=JSON.parse(require('node:fs').readFileSync(arg,'utf8'))
  console.log('Booked campaign',campaigns.book(c))
  break
 }
 case 'pause':case 'resume':update('UPDATE campaign SET paused=? WHERE id=?',Number(cmd==='pause'));break
 case 'received':
  if(!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value)))throw Error('Expected cumulative INR received')
  update('UPDATE campaign SET paid=? WHERE id=?',Number(value));break
 case 'report':{
  const rows=db.prepare(`SELECT c.id,slot,brand,start,end,paused,fee,paid,fee-paid balance,total(views) views,total(clicks) clicks,
    round(100.0*total(clicks)/nullif(total(views),0),2) click_pct,total(starts) starts,total(finishes) finishes
    FROM campaign c LEFT JOIN delivery d ON c.id=d.campaign GROUP BY c.id ORDER BY c.id DESC`).all()
  console.table(rows)
  if(arg)console.table(db.prepare('SELECT * FROM delivery WHERE campaign=? ORDER BY day').all(id))
  break
 }
 case 'leads':console.table(db.prepare('SELECT * FROM enquiry ORDER BY id DESC').all());break
 case 'status':
  if(!['new','contacted','booked','closed'].includes(value))throw Error('Invalid status')
  update('UPDATE enquiry SET status=? WHERE id=?',value);break
 case 'forget':update('DELETE FROM enquiry WHERE id=?');break
 default:console.log('book FILE | pause ID | resume ID | received ID INR | report [ID] | leads | status ID new|contacted|booked|closed | forget ID')
 }
}catch(e){console.error(e.message);process.exitCode=1}
finally{db.close()}
