const $=id=>document.getElementById(id)
const icon=name=>'<b data-icon="'+name+'"></b>'
function icons(){
 document.querySelectorAll('[data-icon]').forEach(el=>el.style.setProperty('--icon','url(/icons/'+el.dataset.icon+'.svg)'))
}
let regions,board=[],socket,timer,mode,opponent,selected=localStorage.region?Number(localStorage.region):null
const palette=['#7fd2ff','#b09aff','#ffb469','#62dfbc','#ff8a99','#8caeff']
function shape(id){
 const {d,box}=regions[id]
 return '<svg aria-hidden="true" viewBox="'+(box.endsWith(' 0')?'0 0 24 24':box)+'" fill="'+palette[id%6]+'">'+(box.endsWith(' 0')?'<circle cx="12" cy="12" r="4"/>':'<path d="'+d+'"/>')+'</svg>'
}
function drawMap(){
 const pins=[[176,123,t('Delhi'),1],[93,332,t('Mumbai'),-1],[389,268,t('Kolkata'),1],[186,465,t('Bengaluru'),1]]
 $('map').innerHTML=`
 <defs>
 <pattern id="dots" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="2.25" fill="#48eabe"/></pattern>
 <pattern id="sky" width="46" height="46" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.1" fill="#78b9cb" opacity=".22"/></pattern>
 <radialGradient id="halo"><stop stop-color="#4fffc5" stop-opacity=".7"/><stop offset="1" stop-color="#4fffc5" stop-opacity="0"/></radialGradient>
 </defs>
 <rect x="-60" y="-64" width="680" height="650" fill="url(#sky)"/>
 ${regions.map((r,i)=>'<path d="'+r.d+'" fill="#123936" stroke="#398879" stroke-width="1"/><path d="'+r.d+'" fill="url(#dots)" opacity="'+(.48+i%6*.09)+'"/>').join('')}
 <path d="M93 332 Q32 145 176 123 Q359 58 389 268 Q378 452 186 465 Q98 464 93 332 M176 123 Q310 320 186 465" fill="none" stroke="#a0ffda" stroke-width="2" stroke-dasharray="7 7"/>
 ${pins.map(([x,y,name,dir])=>`<g transform="translate(${x} ${y})">
 <circle r="44" fill="url(#halo)"/><circle r="18" fill="#113c37" fill-opacity=".65" stroke="#52f6c1" stroke-width="1.5"/><circle r="8" fill="#e3ffef" stroke="#52f6c1" stroke-width="4"/>
 <g transform="translate(${dir*(name.length*6+39)} -10)"><rect x="${-name.length*6-15}" y="-21" width="${name.length*12+30}" height="42" rx="11" fill="#112331" stroke="#386459" stroke-width="1.5"/><text fill="#effffc" text-anchor="middle" y="7" font-size="19" font-weight="700">${name}</text></g></g>`).join('')}
 `
}
function render(){
 $('selection').textContent=regions[selected]?.name||t('Select your state')
 const q=$('query').value.toLowerCase().trim()
 let rank=0,lastRating
 $('rows').innerHTML=board.map(r=>{
  const name=regions[r.id].name
  if(r.games&&r.rating!==lastRating){rank++;lastRating=r.rating}
  if(!regions[r.id].search.includes(q))return ''
  return `<div class="row ${r.id===selected?'mine':''}"><span>${r.games?rank:'—'}</span><span class="region">${shape(r.id)}${name}</span><span>${r.games}</span><span>${r.wins}</span><span>${r.games?Math.round(r.correct*20/r.games)+'%':'—'}</span><strong>${r.rating.toLocaleString('en-IN')}</strong></div>`
 }).join('')||'<p style="padding:20px;margin:0">'+(board.length?'No matching regions':'Waiting for rankings…')+'</p>'
}
function modal(title,html){
 $('modalTitle').textContent=title
 $('content').innerHTML=html
 icons()
 localize($('modal'))
 $('modal').showModal()
}
$('close').onclick=()=>$('modal').close()
$('help').onclick=()=>modal('How to play',`
<p><strong>1 · Pick your team</strong><br>Choose one of India’s 28 states or 8 union territories. Play live searches for someone representing another region for up to five seconds. If nobody joins, you can search again or choose unranked computer practice.</p>
<p><strong>2 · Race the clock</strong><br>Both players get the same five questions. Each round lasts 15 seconds. A correct answer earns 100 points plus up to 50 for speed. A miss scores zero.</p>
<p><strong>3 · Climb the rankings</strong><br>Highest score wins. Each completed live match updates both regions’ Elo ratings based on the result and opponent strength. A draw can also change ratings. Equal ratings share a rank.</p>
<p>Practice against a bot anytime. Friend games, rematches and practice count toward personal stats only. Unfinished games don’t count.</p>`)
$('credits').onclick=()=>modal('Credits','<p>Map adapted from <a href="https://github.com/covid19india/covid19india-react/blob/master/public/maps/india.json">COVID19India</a>. Illustrative only.</p><p><a href="/icons/license.txt">Lucide icons</a> · <a href="/font-license.txt">Plus Jakarta Sans</a></p>')
function picker(after){
 modal('Choose your state or UT','<label class="search">'+icon('search')+'<input type="search" id="find" aria-label="Find a region" placeholder="Search all 36 regions"></label><div id="list"></div>')
 const update=()=>{
  $('list').innerHTML=regions.map(({name,search},i)=>search.includes($('find').value.trim().toLowerCase())?`<button data-id="${i}"><span class="region">${shape(i)}${name}</span>${selected===i?icon('check'):''}</button>`:'').join('')||'<p>No matching regions</p>'
  icons()
 }
 $('find').oninput=update
 $('list').onclick=e=>{
  const btn=e.target.closest('button')
  if(!btn)return
  selected=Number(btn.dataset.id)
  localStorage.region=selected
  $('modal').close()
  render()
  after?.()
 }
 update()
 $('find').focus()
}
function screen(html){
 clearInterval(timer)
 $('advertise').hidden=!!html
 $('game').hidden=!html
 $('home').hidden=!!html
 $('language').disabled=!!html
 $('game').innerHTML=html||''
 localize($('game'))
 icons()
 window.scrollTo(0,0)
}
function send(type,data={}){
 if(socket?.readyState!==1){modal('Reconnecting','<p>Please try again when you’re back online.</p>');return}
 socket.send(JSON.stringify({type,lang,...data}))
}
function start(type){
 if(selected===null)return picker(()=>start(type))
 if(type==='join'&&socket?.readyState===1)showSearch()
 send(type,{id:selected})
}
function round(m){
 $('modal').close()
 $('profile').disabled=true
 mode=m.kind

 opponent=opponentLabel(m)
 const header=mode==='Live'||m.identity?.computer?'':`<div class="matchtype">${t(mode==='Cup'?'Daily Cup':mode)} · ${t('Unranked')}</div>`
 screen(`${header}<div class="score"><div class="mint">${regions[selected].name} · ${t("You")}<strong id="me">${m.score}</strong></div>VS<div>${opponent}<strong id="them">${m.other}</strong></div></div>
 <div class="card"><div class="between"><span>${lang==='en'?'Question '+m.number+' of 5':t('Question')+' '+m.number+'/5'}</span><span id="time"></span></div><div class="timer"><div id="bar"></div></div>
 <h2 id="prompt"></h2><div class="answers"></div>
 <div id="feedback" aria-live="polite"></div></div><button id="leave">Leave match</button>`)
 $('prompt').textContent=m.question.replace(/ (?=(?:[1-9]\. [A-Z]|Statement II:|Select the correct answer))/g,'\n')
 $('prompt').classList.toggle('long',m.question.length>120)
 const answers=document.querySelector('.answers')
 answers.classList.toggle('long',m.options.some(x=>x.length>50))
 m.options.forEach((option,index)=>{
  const button=document.createElement('button')
  button.className='choice'
  const label=document.createElement('span')
  label.textContent='ABCD'[index]
  button.append(label,document.createTextNode(option))
  answers.append(button)
 })
 if(mode==='Cup'){
  document.querySelector('.score').classList.add('solo')
  document.querySelector('.score').innerHTML='<div class="mint">'+t('Your score')+'<strong id="me">'+m.score+'</strong></div>'
 }
 const end=performance.now()+m.duration
 function tick(){
  const left=Math.max(0,end-performance.now())
  $('time').textContent=Math.ceil(left/1000)+'s'
  $('bar').style.width=100*left/m.duration+'%'
 }
 tick();timer=setInterval(tick,80)
 const buttons=document.querySelectorAll('.choice')
 buttons.forEach((b,choice)=>b.onclick=()=>{
  buttons.forEach(el=>el.disabled=true)
  b.classList.add('selected')
  $('feedback').textContent=mode==='Cup'?'…':t('Answer locked · Waiting for opponent')
  send('answer',{choice,number:m.number})
 })
 $('leave').onclick=()=>{if(confirm(t(mode==='Cup'?'Leave and lose today’s attempt?':'Leave this match? An unfinished game won’t count.')))send('leave')}
}
function handle(m){
 switch(m.type){
 case 'campaigns':campaignsHome(m);break
 case 'enquiry':leadResponse(m.status);break
 case 'board':
  board=m.board
  $('online').textContent=m.online+(lang==='en'?' online':' ऑनलाइन')
  $('online').parentNode.classList.remove('offline')
  $('live').hidden=false
  render();break
 case 'home':$('profile').disabled=false;screen();break
 case 'waiting':showSearch(m.duration);break
 case 'practiceOffer':showPracticeOffer();break
 case 'round':round(m);break
 case 'reveal':
  clearInterval(timer)
  $('me').textContent=m.score;if($('them'))$('them').textContent=m.other
  document.querySelectorAll('.choice').forEach((b,i)=>{
   b.disabled=true
   if(i===m.key)b.classList.add('good')
   else if(i===m.choice)b.classList.add('bad')
  })
  $('feedback').textContent=m.points?t('Correct!')+' +'+m.points+' '+t('points'):t(m.choice===null?'Time’s up!':'Incorrect · 0 points')
  break
 case 'standings':standings(m);break
 case 'end':if(m.kind==='Cup')cupResult(m);else{results(m);announce()}resultAd(m);break
 default:socialMessage(m)
 }
}
function connect(){
 const key=localStorage.guestKey||crypto.randomUUID().replaceAll('-','')
 localStorage.guestKey=key
 let game=null,last='',poll,chain=Promise.resolve(),failures=0,offered=''
 function schedule(ms){
  clearTimeout(poll)
  if(ms&&game)poll=setTimeout(()=>enqueue({type:'poll'}),ms)
 }
 async function call(m){
  if(m.type==='poll'&&!game)return
  const sent=performance.now()
  const response=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...m,lang,key,game,last}),signal:AbortSignal.timeout(12000)})
  if(!response.ok)throw Error('Service unavailable')
  const data=await response.json()
  failures=0
  socket.readyState=1
  if(data.game!==game){game=data.game;last='';offered=''}
  for(const e of data.events){
   if(e.tag)last=e.tag
   if(e.type==='limit'){if($('matchProgress'))handle({type:'home'});modal('Please wait','<p>Try again in one minute.</p>');continue}
   if(e.type==='offer'||e.type==='requested'){
    if(offered===e.type)continue
    offered=e.type
   }
   if(e.type==='round')offered=''
   handle(e)
  }
  if(data.delay||!game){
   // Queue deadlines are server-relative. Account for time spent in transit.
   const delay=$('matchProgress')&&data.delay?Math.max(20,data.delay-(performance.now()-sent)/2):data.delay
   schedule(delay)
  }
 }
 function enqueue(m){
  chain=chain.then(()=>call(m)).catch(()=>{
   failures++
   $('online').textContent='Reconnecting'
   $('online').parentNode.classList.add('offline')
   if(m.type==='enquire')leadResponse('limit')
   if(m.type==='join'&&$('matchProgress')){
    game=null;last='';handle({type:'home'})
    modal('Connection lost','<p>Please try again when you’re back online.</p>')
   }
   if(failures>=4){
    game=null;last='';screen();$('profile').disabled=false
    if(failures===4)modal('Connection lost','<p>Trying to reconnect. Please refresh if this persists.</p>')
   }
   setTimeout(()=>enqueue({type:game?'poll':'init'}),Math.min(15000,failures*1500))
  })
 }
 socket={readyState:0,send:raw=>enqueue(JSON.parse(raw))}
 enqueue({type:'init'})
 setInterval(()=>{if(!game&&!document.hidden)enqueue({type:'refresh'})},25000)
 window.addEventListener('pagehide',()=>{
  if(game)fetch('/api',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'leave',key,game})}).catch(()=>{})
 })
}
$('privacy').onclick=()=>modal('Privacy & fair play',`<p>This is a public quiz. Choose a nickname without personal details. Players see your nickname, avatar and selected region. Daily Cup scores and rankings are public.</p>
<p>A guest key, language and region are stored in this browser. The server stores a guest identifier, profile, results, game choices and tournament entries. Clearing site data removes your access to the profile. It does not erase server records.</p>
<p>Campaign views and clicks are counted by guest and day. Sponsor enquiries store the contact details you provide for follow-up. Opening a sponsor link takes you to another site.</p>
<p>Play without bots or outside assistance. State selections are self-reported. Rankings are for entertainment.</p>`)
icons()
fetch('/regions.json').then(r=>r.json()).then(data=>{
 initLanguage()
 $('advertise').textContent=labelFor('enquire')
 $('advertise').onclick=()=>partnerForm()
 $('cup').onclick=()=>send('standings')
 $('badges').onclick=achievements
 regions=regionLabels(data)
 if(!regions[selected])selected=null
 drawMap();render()
 $('query').oninput=render
 $('select').onclick=()=>picker()
 $('join').onclick=()=>start('join')
 $('friends').onclick=()=>friends()
 $('profile').onclick=showProfile
 $('practice').onclick=()=>start('practice')
 connect()
})
