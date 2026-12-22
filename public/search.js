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
 <p>We’ll search for a player from another region for up to 5 seconds.</p>
 <button id="cancel" class="secondary">Cancel search</button>
 </div>`)
 const until=performance.now()+duration
 const tick=()=>{
  const left=Math.max(0,until-performance.now())
  $('matchProgress').value=5000-left
  $('countdown').textContent=Math.ceil(left/1000)+'s'
  if(left===0){
   clearInterval(timer)
   $('searchTitle').textContent=t('Checking for a match…')
  }
 }
 timer=setInterval(tick,50)
 tick()
 $('cancel').onclick=()=>{
  $('cancel').disabled=true
  send('leave')
 }
}

function showPracticeOffer(){
 screen(`<div class="card searchCard" id="practiceOffer">
 <div class="searchState">${shape(selected)}<span>${regions[selected].name}</span></div>
 <h2 role="status" tabindex="-1">${t('No live opponent found')}</h2>
 <p>Play five questions against a computer opponent with a fictional name and state. Practice won’t affect state rankings.</p>
 <div class="practiceActions">
 <button id="acceptPractice" class="primary">Play against computer</button>
 <button id="retrySearch" class="secondary">Search again</button>
 <button id="returnHome">Back to home</button>
 </div>
 </div>`)
 const panel=$('practiceOffer')
 panel.querySelector('h2').focus({preventScroll:true})
 function choose(action){
  panel.querySelectorAll('button').forEach(button=>button.disabled=true)
  if(action==='join')start('join')
  else send(action)
 }
 $('acceptPractice').onclick=()=>choose('acceptPractice')
 $('retrySearch').onclick=()=>choose('join')
 $('returnHome').onclick=()=>choose('leave')
}

// Cosmetic only. Use the same fictional state in every round, results and
// history, even when the viewer has since changed their own region.
const stateIds=[1,2,3,4,6,9,10,11,12,14,15,16,19,20,21,22,23,24,25,27,28,29,30,31,32,33,34,35]
function simulatedLabel(name,home){
 const choices=stateIds.filter(id=>id!==home)
 const seed=Array.from(name).reduce((value,c)=>(31*value+c.charCodeAt(0))>>>0,0)
 return name+' · '+regions[choices[seed%choices.length]].name
}

function opponentLabel(m){
 if(!m.identity)return t('Practice bot')
 const {avatar,name,computer}=m.identity
 if(computer)return simulatedLabel(name,selected)
 return avatars[avatar]+' '+name+' · '+regions[m.opponent].name
}

function historyOpponent(row){
 const simulated=row.kind==='Practice' && row.opponent===null && row.rival!=='Practice bot'
 const label=simulated?simulatedLabel(row.rival,row.region):row.rival
 return label+'<div class="muted">'+t(simulated?'Simulated match':row.kind)
}
