let signedIn=false,googleScript,activeRoom=null
const sessionEvent='smartestStateAccountChange'
window.addEventListener('storage',event=>{
 if(event.key===sessionEvent)location.reload()
})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
function reloadAccount(){
 localStorage.setItem(sessionEvent,crypto.randomUUID())
 location.reload()
}
async function authRequest(type,credential){
 const response=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({type,key:localStorage.guestKey,credential,region:selected,game:activeRoom})})
 if(!response.ok)throw Error('Unable to reach sign-in')
 return response.json()
}
function updateLogin(m){
 signedIn=m.signedIn
 const button=$('signIn')
 button.hidden=!m.configured
 button.textContent=t(signedIn?'Sign out':'Sign in')
 button.onclick=signInDialog
}
function loadIdentity(){
 if(!googleScript)googleScript=new Promise((resolve,reject)=>{
  const script=document.createElement('script')
  script.src='https://accounts.google.com/gsi/client'
  script.onload=resolve
  script.onerror=()=>{googleScript=null;script.remove();reject(Error('Google unavailable'))}
  document.head.append(script)
 })
 return googleScript
}
async function signInDialog(){
 const error=()=>{if($('authSlot'))$('authSlot').textContent='Sign-in unavailable. Close and try again.'}
 if(signedIn){
  modal(t('Sign out'),'<p>Sign out on this device? Your saved profile and match history will stay in your Google-linked account.</p><button class="primary" id="logout">'+t('Sign out')+'</button>')
  $('logout').onclick=async()=>{
   try{
    await authRequest('logout')
    reloadAccount()
   }catch{$('logout').textContent='Retry sign out'}
  }
  return
 }
 modal(t('Sign in'),'<p>Save your profile, stats, achievements and recent matches across devices. Chat after a live or friend match.</p><p>Your first sign-in saves this guest profile. If you already have an account, we load it and keep this device’s guest progress separate.</p><div id="authSlot" role="status">Loading Google…</div><p class="authNote">We save a hashed Google ID to find your profile. Your email and Google name stay private.</p><button id="policy">Privacy policy</button>')
 $('policy').onclick=()=>$('privacy').click()
 const slot=$('authSlot')
 try{
  const [config]=await Promise.all([authRequest('challenge'),loadIdentity()])
  if(slot!==$('authSlot'))return
  if(!config.clientId)return error()
  google.accounts.id.initialize({client_id:config.clientId,nonce:config.nonce,auto_select:false,callback:async({credential})=>{
   try{
    const result=await authRequest('login',credential)
    if(!result.signedIn)return error()
    if(!$('chat'))return reloadAccount()
    localStorage.setItem(sessionEvent,crypto.randomUUID())
    updateLogin({configured:true,signedIn:true})
    if(slot===$('authSlot'))$('modal').close()
    openChat()
    send('sync')
   }catch{error()}
  }})
  slot.replaceChildren()
  google.accounts.id.renderButton(slot,{theme:'filled_black',size:'large',shape:'pill',text:'continue_with'})
 }catch{error()}
}
function openChat(){
 $('chat')?.remove()
 if($('signIn').hidden||!$('replay'))return
 const panel=document.createElement('section')
 panel.id='chat'
 $('replay').before(panel)
 if(!signedIn){
  panel.innerHTML='<button class="secondary">'+t('Sign in to chat')+'</button>'
  panel.firstChild.onclick=signInDialog
  return
 }
 panel.innerHTML='<div class="between"><strong>Match chat</strong><button id="mute">Mute</button></div><div role="log" id="messages"></div><form><input maxlength="200" required aria-label="Message" placeholder="Message opponent"><button disabled>Send</button></form><small role="status"></small>'
 $('mute').onclick=()=>{panel.hidden=true;panel.replaceChildren()}
 panel.querySelector('form').onsubmit=e=>{
  e.preventDefault()
  const input=panel.querySelector('input')
  if(!input.value.trim()||!panel.dataset.series)return
  send('chat',{text:input.value,series:Number(panel.dataset.series)})
  input.value=''
 }
}
function showMessages(m){
 const panel=$('chat')
 if(!panel||panel.hidden)return
 if(m.expired){panel.textContent='Chat closed';return}
 if(m.signedIn!==signedIn)return location.reload()
 if(!signedIn||!$('messages'))return
 panel.dataset.series=String(m.series)
 panel.querySelector('form button').disabled=false
 if(m.warning||m.messages.length!==$('messages').childElementCount)panel.querySelector('small').textContent=m.warning
 const log=$('messages')
 for(const item of m.messages.slice(log.childElementCount)){
  const line=document.createElement('div')
  line.textContent=(item.mine?t('You'):'Opponent')+' · '+item.text
  line.dir='auto'
  log.append(line)
  log.scrollTop=log.scrollHeight
 }
}
