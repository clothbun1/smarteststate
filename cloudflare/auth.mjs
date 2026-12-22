import {createRemoteJWKSet,jwtVerify} from 'jose'

const googleKeys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
const cookieName='__Host-ssChat'
const lifetime=86400*7
async function sessionAccount(req,db,guest){
 const token=req.headers.get('Cookie')?.match(/(?:^|; *)__Host-ssChat=([a-f0-9]{64})(?:;|$)/)?.[1]
 if(!token)return null
 return db.prepare('SELECT subject FROM chat_session WHERE token=? AND guest=? AND expires>?')
  .bind(await hash(token),guest,Date.now()).first()
}
// Account keys are outside the space of browser guest hashes. Never let a
// browser key alone address a signed-in profile, even on its original device.
const accountKey=subject=>'google:'+subject
async function linkProfile(db,guest,subject,region){
 const key=accountKey(subject)
 const sql=(q,...args)=>db.prepare(q).bind(...args)
 const exists=await sql('SELECT 1 AS present FROM guest WHERE id=?',key).first()
 if(!exists){
  // Existing chat users may first return on a new device. Prefer their
  // previously authenticated profile over that new browser's guest record.
  const previous=await sql(`SELECT g.id FROM chat_session s JOIN guest g ON g.id=s.guest
   WHERE s.subject=? AND s.expires>? ORDER BY s.expires LIMIT 1`,subject,Date.now()).first()
  const source=previous?.id||guest
  const initialRegion=source===guest&&Number.isInteger(region)&&region>=0&&region<36?region:null
  // D1 batches commit atomically. A simultaneous second login can never
  // replace or add the same stats to an account twice.
  const absent='NOT EXISTS(SELECT 1 FROM guest WHERE id=?)'
  await db.batch([
   sql('UPDATE entry SET guest=? WHERE guest=? AND '+absent,key,source,key),
   sql('UPDATE arena SET a=?,rev=rev+1 WHERE a=? AND '+absent,key,source,key),
   sql('UPDATE arena SET b=?,rev=rev+1 WHERE b=? AND '+absent,key,source,key),
   sql(`UPDATE guest SET id=?,stats=json_set(stats,'$.region',coalesce(json_extract(stats,'$.region'),?,json_extract(stats,'$.history[0].region'))) WHERE id=? AND `+absent,key,initialRegion,source,key),
   sql('INSERT OR IGNORE INTO guest(id,name,avatar,seen) VALUES(?,?,?,?)',key,'Player '+uid().slice(0,4).toUpperCase(),Math.floor(Math.random()*8),Date.now())
  ])
 }
}
async function authenticate(req,db,m,guest,clientId){
 const reply=(data,cookie)=>Response.json(data,{headers:cookie?{...headers,'Set-Cookie':cookie}:headers})
 const cookie=(token,seconds)=>cookieName+'='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+seconds
 if(m.type==='logout'){
  const current=await sessionAccount(req,db,guest)
  if(current)await db.prepare('DELETE FROM chat_session WHERE guest=? AND subject=?').bind(guest,current.subject).run()
  return reply({signedIn:false},cookie('',0))
 }
 if(!clientId)return reply({configured:false})
 if(m.type==='challenge'){
  const nonce=uid()
  await db.batch([
   db.prepare('DELETE FROM chat_session WHERE expires<=?').bind(Date.now()),
   db.prepare('DELETE FROM chat_nonce WHERE expires<=?').bind(Date.now()),
   db.prepare('INSERT OR REPLACE INTO chat_nonce VALUES(?,?,?)').bind(guest,nonce,Date.now()+300000)
  ])
  return reply({clientId,nonce})
 }
 if(typeof m.credential!=='string')return reply({signedIn:false})
 let claims
 try{
  const verified=await jwtVerify(m.credential,googleKeys,{
   algorithms:['RS256'],issuer:['https://accounts.google.com','accounts.google.com'],
   audience:clientId,requiredClaims:['sub','exp','iat','nonce'],maxTokenAge:'5m',clockTolerance:10
  })
  claims=verified.payload
 }catch{return reply({signedIn:false})}
 if(typeof claims.nonce!=='string'||typeof claims.sub!=='string'||!claims.sub)return reply({signedIn:false})
 const used=await db.prepare('DELETE FROM chat_nonce WHERE guest=? AND nonce=? AND expires>?')
  .bind(guest,claims.nonce,Date.now()).run()
 if(!used.meta.changes)return reply({signedIn:false})
 const subject=await hash('google:'+claims.sub)
 await linkProfile(db,guest,subject,m.region)
 // An existing account can also sign in from a guest result screen for chat.
 if(typeof m.game==='string'&&/^[A-F0-9]{10,32}$/.test(m.game)){
  const key=accountKey(subject)
  await db.prepare(`UPDATE arena SET a=CASE WHEN a=? THEN ? ELSE a END,
   b=CASE WHEN b=? THEN ? ELSE b END,rev=rev+1
   WHERE id=? AND status='done' AND (a=? OR b=?) AND a<>? AND b<>?`)
   .bind(guest,key,guest,key,m.game,guest,guest,key,key).run()
 }
 const token=uid()+uid()
 await db.prepare('INSERT OR REPLACE INTO chat_session VALUES(?,?,?,?)')
  .bind(guest,await hash(token),subject,Date.now()+lifetime*1000).run()
 return reply({signedIn:true},cookie(token,lifetime))
}
