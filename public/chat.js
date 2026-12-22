let signedIn=false,googleScript
async function authRequest(type,credential){
 const response=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({type,key:localStorage.guestKey,credential})})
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
  modal(t('Sign out'),'<p>End chat access on this device? Your guest profile will stay here.</p><button class="primary" id="logout">'+t('Sign out')+'</button>')
  $('logout').onclick=async()=>{
   try{
    await authRequest('logout')
    updateLogin({configured:true,signedIn:false})
    $('modal').close()
    if($('chat'))openChat()
   }catch{$('logout').textContent='Retry sign out'}
  }
  return
 }
 modal(t('Sign in to chat'),'<p>Chat with your opponent after a live or friend match. Your quiz nickname stays the same.</p><div id="authSlot" role="status">Loading Google…</div><p class="authNote">We save a hashed account ID for chat access. Your email and Google name stay private.</p><button id="policy">Privacy policy</button>')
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
    updateLogin({configured:true,signedIn:true})
    if(slot===$('authSlot'))$('modal').close()
    if($('chat'))openChat()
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
 if(m.signedIn!==signedIn){updateLogin({configured:true,signedIn:m.signedIn});openChat();return}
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
