import {createRemoteJWKSet,jwtVerify} from 'jose'

const googleKeys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
const cookieName='__Host-ssChat'
const lifetime=86400*7
async function chatAccount(req,db,guest){
 const token=req.headers.get('Cookie')?.match(/(?:^|; *)__Host-ssChat=([a-f0-9]{64})(?:;|$)/)?.[1]
 if(!token)return null
 return db.prepare('SELECT subject FROM chat_session WHERE token=? AND guest=? AND expires>?')
  .bind(await hash(token),guest,Date.now()).first()
}
async function authenticate(req,db,m,guest,clientId){
 const reply=(data,cookie)=>Response.json(data,{headers:cookie?{...headers,'Set-Cookie':cookie}:headers})
 const cookie=(token,seconds)=>cookieName+'='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+seconds
 if(m.type==='logout'){
  await db.prepare('DELETE FROM chat_session WHERE guest=?').bind(guest).run()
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
 const token=uid()+uid()
 await db.prepare('INSERT OR REPLACE INTO chat_session VALUES(?,?,?,?)')
  .bind(guest,await hash(token),await hash('google:'+claims.sub),Date.now()+lifetime*1000).run()
 return reply({signedIn:true},cookie(token,lifetime))
}
