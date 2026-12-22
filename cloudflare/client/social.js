const avatars=['🐯','🦚','🐘','🦁','🐼','🦉','🦊','🐬']
let player
function checkInvite(){
 const code=location.hash.slice(1).match(/^join=([a-f0-9]{10})$/i)?.[1]
 if(!code||!player||!$('game').hidden)return
 history.replaceState(null,'','/')
 friends(code)
}
window.addEventListener('hashchange',checkInvite)
const percent=(n,d)=>d?Math.round(n*100/d)+'%':'—'
function showProfile(){
 if(!player)return
 const {avatar,name,games,wins,draws,correct,best,average,streak,longest,perfect,history}=player
 const stats=[['Games',games],['Win rate',percent(wins,games)],['Accuracy',percent(correct,games*5)],['Wins',wins],['Draws',draws],['Losses',games-wins-draws],['Win streak',streak],['Best streak',longest],['Perfect games',perfect],['Best score',best??'—'],['Avg. score',average??'—'],['Correct',correct]]
 modal('My profile',`
 <div class="identity"><div class="face">${avatars[avatar]}</div><div><strong>${name}</strong><div class="muted">${regions[selected]?.name||'No region selected'}</div></div><button id="edit">${icon('pencil')} Edit</button></div>
 <div class="between"><strong>All matches</strong><button id="shareStats">${icon('share-2')} Share stats</button></div>
 <div class="stats">${stats.map(([label,value])=>`<div><strong>${value}</strong>${label}</div>`).join('')}</div>
 <strong>Recent matches</strong>
 ${history.map(r=>`<div class="history"><span class="outcome ${r.score>r.other?'won':r.score<r.other?'lost':''}">${r.score>r.other?'W':r.score<r.other?'L':'D'}</span><div>${historyOpponent(r)} · ${new Date(r.played).toLocaleDateString('en-IN',{day:'numeric',month:'short'})} · ${r.correct}/5 correct</div></div><strong>${r.score} – ${r.other}</strong></div>`).join('')||'<p class="note">Play a match to see your results here.</p>'}
 <p class="note">${signedIn?'Synced with Google · Your stats, achievements and last 8 matches follow you across devices.':'Guest profile · Sign in with Google to save your progress across devices.'}</p>`)
 $('edit').onclick=editProfile
 $('shareStats').onclick=()=>shareDialog('Share stats',`My SmartestState record across all modes: ${wins} wins in ${games} games · ${percent(correct,games*5)} accuracy · Best streak: ${longest}. Can you beat me?`)
}
function editProfile(){
 let chosen=player.avatar
 modal('Edit profile',`<form id="editor"><label>Display name<input id="nickname" maxlength="20" minlength="2" required autocomplete="off"></label>
 <p class="note">Opponents see your name and avatar. Use a nickname without personal details.</p>
 <strong>Choose an avatar</strong><div class="faces">${avatars.map((a,i)=>`<button type="button" aria-pressed="${chosen===i}">${a}</button>`).join('')}</div>
 <div role="alert" id="validation"></div><button class="primary">Save profile</button></form>`)
 $('nickname').value=player.name
 const buttons=document.querySelectorAll('.faces button')
 buttons.forEach((b,i)=>b.onclick=()=>{
  chosen=i
  buttons.forEach((el,n)=>el.setAttribute('aria-pressed',n===i))
 })
 $('editor').onsubmit=e=>{
  e.preventDefault()
  send('edit',{name:$('nickname').value.trim(),avatar:chosen})
 }
}
function shareTools(text,url,linkOnly=false){
 const full=text+' '+url
 const encoded=encodeURIComponent(full)
 return `<div class="shareTools">
 <button id="copy">${icon('copy')} Copy ${linkOnly?'link':'text'}</button>
 ${navigator.share?'<button id="native">'+icon('share-2')+' Share</button>':''}
 <a href="https://wa.me/?text=${encoded}" target="_blank" rel="noopener noreferrer">WhatsApp</a>
 <a href="https://twitter.com/intent/tweet?text=${encoded}" target="_blank" rel="noopener noreferrer">Post on X</a></div><div id="copyStatus" role="status"></div>`
}
function wireSharing(text,url,linkOnly=false){
 const copy=linkOnly?url:text+' '+url
 $('copy').onclick=async()=>{
  const msg=$('copyStatus')
  try{await navigator.clipboard.writeText(copy);msg.textContent='Copied!'}
  catch{
   const input=document.createElement('textarea')
   input.value=copy;input.readOnly=true;msg.replaceChildren(input);input.select()
  }
 }
 if($('native'))$('native').onclick=async()=>{
  try{await navigator.share({title:'SmartestState',text,url})}
  catch(e){if(e.name!=='AbortError'&&$('copyStatus'))$('copyStatus').textContent='Use Copy to share manually.'}
 }
}
function shareDialog(title,text){
 const url=location.origin+'/'
 modal(title,'<p id="sharePreview"></p>'+shareTools(text,url))
 $('sharePreview').textContent=text
 wireSharing(text,url)
}
function friends(code=''){
 modal(code?'You’re invited!':'Play a friend',`
 <p>Challenge a friend to five questions. You can both play for the same region. State ratings stay unchanged.</p>
 ${code?'':'<button id="create" class="primary">'+icon('link')+' Create invite link</button>'}
 <form id="joinRoom"><label>Invite code<input required id="code" placeholder="10-character code" maxlength="10" pattern="[a-fA-F0-9]{10}" autocomplete="off"></label><button class="secondary">Join game</button></form>
 <p class="note">Playing for ${regions[selected]?.name||'a region you’ll select next'}. The host must keep the waiting screen open.</p>`)
 if($('create'))$('create').onclick=()=>{$('modal').close();start('host')}
 $('code').value=code.toUpperCase()
 $('joinRoom').onsubmit=e=>{
  e.preventDefault()
  const value=$('code').value.toUpperCase()
  $('modal').close()
  const join=()=>send('friend',{id:selected,code:value})
  if(selected===null)picker(join)
  else join()
 }
}
function room(code){
 const url=location.origin+'/#join='+code
 const text='Play a five-question quiz with me on SmartestState!'
 screen(`<div class="card"><div class="mint">${regions[selected].name}</div><h2>${t('Waiting for your friend…')}</h2>
 <p>Share this link or code with one friend. Stay here until they join. Your invitation expires in 10 minutes.</p>
 <strong class="roomCode">${code}</strong><div class="roomURL">${url}</div>
 ${shareTools(text,url,true)}<button id="cancel">Cancel invite</button></div>`)
 wireSharing(text,url,true)
 $('cancel').onclick=()=>send('leave')
}
function results(m){
 $('profile').disabled=false
 const region=regions[selected].name
 const practiceAgain=m.kind==='Practice'&&!m.fromSearch
 const title=m.aborted?'Match interrupted':m.score===m.other?'It’s a draw!':m.score>m.other?'You won!':'You lost'
 screen(`<div class="card"><div class="mint">${region} vs ${opponent}</div><h2>${t(title)}</h2>
 <p>${m.aborted?'A player left. No ratings changed.':m.score+' – '+m.other+' '+t('points')+' · '+m.correct+'/5 '+t('correct')+'<br>'+(m.delta===null?t(m.fromSearch?'Simulated match':m.kind)+' · '+(!['hi','mr'].includes(lang)?'No rating change':lang==='hi'?'रेटिंग नहीं बदली':'गुणांकन बदलले नाही'):region+' '+t('Rating')+' '+(m.delta>=0?'+':'')+m.delta)}</p>
 <div id="replay" aria-live="polite"></div>
 <button class="${m.replay?'secondary':'primary'}" id="again">${practiceAgain?'Play again':'Find live opponent'}</button>
 ${m.aborted?'':'<button id="shareResult">'+icon('share-2')+' Share result</button>'}
 <button id="back">See national rankings</button></div>`)
 if(m.replay)replay('ready')
 $('again').onclick=()=>start(practiceAgain?'practice':'join')
 $('back').onclick=()=>{send('decline');screen();document.querySelector('.rankings').scrollIntoView()}
 if($('shareResult'))$('shareResult').onclick=()=>shareDialog('Share result',`I scored ${m.score} points for ${region} on SmartestState! ${m.correct}/5 correct · ${m.fromSearch?'Simulated':m.kind} match · ${m.score}–${m.other}. Can you beat my score?`)
}
function replay(state){
 const box=$('replay')
 if(!box)return
 if(state==='gone'){box.textContent='Rematch unavailable';return}
 box.innerHTML=state==='requested'?'<p>Waiting for your opponent…</p><button id="no">Cancel request</button>':
  `<button class="primary" id="rematch">${icon('rotate-ccw')}${state==='offer'?'Accept rematch':'Rematch'}</button>${state==='offer'?'<button id="no">Decline</button>':''}<div class="muted">Unranked · Same opponent</div>`
 icons()
 localize(box)
 if($('rematch'))$('rematch').onclick=()=>send('rematch')
 if($('no'))$('no').onclick=()=>send('decline')
}
function socialMessage(m){
 switch(m.type){
 case 'profile':
  track(m)
  player=m
  if(signedIn&&selected!==m.region&&$('game').hidden){
   selected=regions[m.region]?m.region:null
   render()
  }
  $('profile').innerHTML='<span>'+avatars[m.avatar]+'</span><span>'+m.name+'</span>'
  if($('modal').open&&((m.saved&&$('editor'))||$('shareStats')))showProfile()
  checkInvite()
  break
 case 'invalid':if($('validation'))$('validation').textContent='Use 2–20 letters, numbers, spaces, underscores or hyphens.';break
 case 'room':room(m.code);break
 case 'self':modal('Same profile','<p>Join with a different player profile. The same account cannot play against itself.</p>');break
 case 'expired':screen();modal('Invite unavailable','<p>The invitation has expired, was already used or the host left. Create a new one to play.</p>');break
 case 'gone':case 'requested':case 'offer':replay(m.type)
 }
}
