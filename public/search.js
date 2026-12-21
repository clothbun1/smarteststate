// Only the server decides whether a live pairing or a practice round starts.
function showSearch(duration=5000){
 if($('matchProgress'))return
 $('modal').close()
 $('profile').disabled=true
 screen(`<div class="card searchCard">
 <div class="searchState">${shape(selected)}<span>${regions[selected].name}</span></div>
 <h2 id="searchTitle" role="status">${t('Finding an opponent…')}</h2>
 <div class="searchMeter">
  <progress id="matchProgress" max="5000" value="0" aria-labelledby="searchTitle"></progress>
  <span id="countdown"></span>
 </div>
 <p>If no player joins in 5 seconds, you’ll play an unranked match against the computer. State rankings won’t change.</p>
 <button id="cancel" class="secondary">Cancel search</button>
 </div>`)
 const until=performance.now()+duration
 const tick=()=>{
  const left=Math.max(0,until-performance.now())
  $('matchProgress').value=5000-left
  $('countdown').textContent=Math.ceil(left/1000)+'s'
  if(left===0){
   clearInterval(timer)
   $('searchTitle').textContent=t('Starting match…')
  }
 }
 timer=setInterval(tick,50)
 tick()
 $('cancel').onclick=()=>{
  $('cancel').disabled=true
  send('leave')
 }
}

function opponentLabel(m){
 if(!m.identity)return t('Practice bot')
 const {avatar,name,computer}=m.identity
 return avatars[avatar]+' '+name+' · '+(computer?t('Computer'):regions[m.opponent].name)
}
