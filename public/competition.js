const badges=[
 ['🎯','First match','games',1],['🏆','Live victory','rankedWins',1],
 ['💎','Perfect game','perfect',1],['🔥','Three straight wins','longest',3],
 ['🤝','Play a friend match','friends',1],['🧭','Try three categories','topics',3],
 ['🏅','Finish a Daily Cup','cups',1],['⚡','Play ten matches','games',10]
]
let unlocked=[]
function track(next){
 if(player)unlocked=badges.filter(([,,stat,target])=>next[stat]>=target&&player[stat]<target)
 const count=badges.filter(([,,stat,target])=>next[stat]>=target).length
 $('badgeCount').textContent=count+'/'+badges.length
}
function achievements(){
 if(!player)return
 modal(t('Achievements'),badges.map(([emoji,label,stat,target])=>{
  const value=Math.min(target,player[stat])
  return `<div class="history"><span class="medal ${value===target?'':'locked'}">${emoji}</span><div>${t(label)}<progress max="${target}" value="${value}"></progress></div><strong class="${value===target?'mint':''}">${value}/${target}</strong></div>`
 }).join(''))
}
function announce(){
 if(!unlocked.length)return
 const el=document.createElement('button')
 el.className='mint'
 el.textContent=t('Unlocked')+' · '+unlocked.map(([e,l])=>e+' '+t(l)).join(' · ')
 el.onclick=achievements
 document.querySelector('.card h2').after(el)
 unlocked=[]
}
function standings(m){
 const mine=m.rows.find(r=>r.mine)
 modal(t('Daily Cup'),`<div class="between"><button id="today" class="${!m.previous?'mint':''}">Today</button>${m.day} IST<button id="yesterday" class="${m.previous?'mint':''}">Yesterday</button></div><div id="cupSlot"></div>
 ${m.category?'<h3>'+topic(m.category)+'</h3>':''}
 ${m.previous?'':'<p class="note">'+t('One attempt per profile until midnight IST. Leaving uses your attempt. Everyone gets the same five questions. Highest score wins, then accuracy. Your name and region appear on the board.')+'</p>'}
 ${mine?'<p class="mint">'+t('Your rank')+' #'+mine.position+' · '+mine.score+' '+t('points')+'</p>':m.previous?'':m.used?'<p>Attempt used</p>':'<button class="primary" id="enterCup">Start tournament</button>'}
 <h3>Standings</h3>${m.rows.map(r=>`<div class="history"><span>#${r.position}</span><div class="${r.mine?'mint':''}">${avatars[r.avatar]} ${r.name}<div class="muted">${regions[r.region].name} · ${r.correct}/5</div></div><strong>${r.score}</strong></div>`).join('')||'<p>No scores yet</p>'}`)
 placement($('cupSlot'),m.sponsor,!m.previous)
 $('today').onclick=()=>send('standings')
 $('yesterday').onclick=()=>send('standings',{previous:true})
 if($('enterCup'))$('enterCup').onclick=()=>{
  $('modal').close()
  const enter=()=>send('cup',{id:selected,day:m.day})
  if(selected===null)picker(enter)
  else enter()
 }
}
function cupResult(m){
 $('profile').disabled=false
 screen(`<div class="card"><div class="matchtype">${t('Daily Cup')} · ${topic(m.category)}</div><h2>${t('Your score')} · ${m.score}</h2><p>${m.correct}/5 ${t('correct')}</p>
 <button class="primary" id="viewCup">Standings</button><button id="shareCup">Share result</button><button id="returnHome">Back home</button></div>`)
 if(m.sponsor)document.querySelector('.matchtype').textContent=cupName(m.sponsor)+' · '+topic(m.category)
 $('viewCup').onclick=()=>send('standings')
 $('returnHome').onclick=()=>screen()
 $('shareCup').onclick=()=>shareDialog(t('Share result'),`SmartestState · ${cupName(m.sponsor)} · ${topic(m.category)} · ${m.score} ${t('points')} · ${m.correct}/5 ${t('correct')}`)
 announce()
}
