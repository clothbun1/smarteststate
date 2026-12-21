const {dayKey}=require('./cup')
const {createHash}=require('node:crypto')
const placements=['partner','banner','result','cup']
const preview={
 partner:['Orbit Learning','Quiz partner','Partner with us'],
 banner:['PageTrail','Give your brand a place on quiz night.','Explore placements'],
 result:['PageTrail','Reach players after the final answer.','Advertise here'],
 cup:['Orbit Learning','Orbit Challenge Cup','Sponsor a cup']
}
function validDay(day){
 return typeof day==='string'&&/^\d{4}-\d\d-\d\d$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().startsWith(day)
}
function clean(value,max){
 return typeof value==='string'&&value.trim().length>0&&value.length<=max&&!/[\x00-\x1f\x7f]/.test(value)
}
function campaigns(db,demo=false){
 db.exec(`
 CREATE TABLE IF NOT EXISTS campaign(
 id INTEGER PRIMARY KEY,slot TEXT,brand TEXT,headline TEXT,cta TEXT,url TEXT,
 start TEXT,end TEXT,fee INTEGER,paid INTEGER DEFAULT 0,paused INTEGER DEFAULT 0);
 CREATE INDEX IF NOT EXISTS dates ON campaign(slot,start,end);
 CREATE TABLE IF NOT EXISTS delivery(
 campaign INTEGER,day TEXT,views INTEGER DEFAULT 0,clicks INTEGER DEFAULT 0,starts INTEGER DEFAULT 0,finishes INTEGER DEFAULT 0,
 PRIMARY KEY(campaign,day));
 CREATE TABLE IF NOT EXISTS seen_ad(day TEXT, campaign INTEGER, viewer TEXT, metric TEXT,PRIMARY KEY(day,campaign,viewer,metric));
 CREATE TABLE IF NOT EXISTS enquiry(id INTEGER PRIMARY KEY,day TEXT,company TEXT,email TEXT,slot TEXT,brief TEXT,status TEXT DEFAULT 'new');
 `)
 const find=db.prepare('SELECT id,slot,brand,headline,cta,url FROM campaign WHERE slot=? AND paused=0 AND start<=? AND end>=?')
 function active(slot,day=dayKey()){
  if(!placements.includes(slot))return null
  const real=find.get(slot,day,day)
  if(real)return real
  if(!demo)return null
  const [brand,headline,cta]=preview[slot]
  return {slot,brand,headline,cta,demo:true}
 }
 function inventory(){
  return Object.fromEntries(placements.map(s=>[s,active(s)]))
 }
 function book(c){
  const {slot,brand,headline,cta,url,start,end,fee}=c
  if(!placements.includes(slot)||!clean(brand,40)||!clean(headline,84)||!clean(cta,28)||!clean(url,500))throw Error('Invalid placement or creative fields')
  const dest=new URL(url)
  if(dest.protocol!=='https:'||!dest.hostname||dest.username||dest.password)throw Error('Provide a public HTTPS destination without credentials')
  if(!validDay(start)||!validDay(end)||start>end||start<dayKey())throw Error('Use current or future dates in YYYY-MM-DD order (IST)')
  if(!Number.isSafeInteger(fee)||fee<0)throw Error('Fee must be a nonnegative whole number of INR')
  db.exec('BEGIN IMMEDIATE')
  try{
   if(db.prepare('SELECT 1 FROM campaign WHERE slot=? AND start<=? AND end>=?').get(slot,end,start))throw Error('Placement already reserved for these dates')
   const id=db.prepare('INSERT INTO campaign(slot,brand,headline,cta,url,start,end,fee) VALUES(?,?,?,?,?,?,?,?)').run(slot,brand.trim(),headline.trim(),cta.trim(),dest.href,start,end,fee).lastInsertRowid
   db.exec('COMMIT')
   return id
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 const inc=Object.fromEntries(['views','clicks','starts','finishes'].map(field=>[field,db.prepare(`INSERT INTO delivery(campaign,day,${field}) VALUES(?,?,1) ON CONFLICT(campaign,day) DO UPDATE SET ${field}=${field}+1`)]))
 function measure(key,m){
  if(!['views','clicks'].includes(m.metric)||!Number.isSafeInteger(m.campaign))return
  const day=dayKey()
  if(active(m.slot,day)?.id!==m.campaign)return
  const viewer=createHash('sha256').update(day+':'+m.campaign+':'+key).digest('hex')
  db.prepare('DELETE FROM seen_ad WHERE day<?').run(day)
  const first=db.prepare('INSERT OR IGNORE INTO seen_ad VALUES(?,?,?,?)').run(day,m.campaign,viewer,m.metric)
  if(first.changes)inc[m.metric].run(m.campaign,day)
 }
 function participation(p,completed){
  if(p.sponsor?.id)inc[completed?'finishes':'starts'].run(p.sponsor.id,p.day)
 }
 function enquire(m){
  const {company,email,slot,brief}=m
  if(!placements.includes(slot)||!clean(company,60)||!clean(email,120)||!/^\S+@[^@\s]+\.[^@\s]+$/.test(email)||!clean(brief,250)||m.consent!==true)return 'invalid'
  const day=dayKey()
  if(db.prepare('SELECT count(*) n FROM enquiry WHERE day=? AND lower(email)=lower(?)').get(day,email).n>=3)return 'limit'
  db.prepare('INSERT INTO enquiry(day,company,email,slot,brief) VALUES(?,?,?,?,?)').run(day,company.trim(),email,slot,brief.trim())
  return 'saved'
 }
 return {active,inventory,book,measure,participation,enquire}
}
module.exports=campaigns
