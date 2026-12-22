const topicList=[
 ['mixed','Random','dices'],['capitals','Capitals','landmark'],['shapes','State Shapes','map'],
 ['math','Math','calculator'],['cricket','Cricket','cricket'],['history','History','scroll-text'],
 ['polity','Polity','scale'],['economic','Economic','indian-rupee'],['science','Science & Tech','flask-conical']
]
let selectedTopic='mixed'
function setupTopics(){
 const strip=$('topics')
 for(const [id,title,symbol] of topicList){
  const button=document.createElement('button')
  button.dataset.topic=id
  button.innerHTML=icon(symbol)
  button.append(t(title))
  button.setAttribute('aria-pressed',String(id===selectedTopic))
  button.onclick=()=>{
   selectedTopic=id
   for(const el of strip.children)el.setAttribute('aria-pressed',String(el===button))
   button.scrollIntoView({block:'nearest',inline:'nearest',behavior:'smooth'})
  }
  strip.append(button)
 }
 const check=()=>{
  $('prevTopic').hidden=strip.scrollLeft<2
  $('nextTopic').hidden=strip.scrollWidth-strip.clientWidth-strip.scrollLeft<2
 }
 for(const [key,dir] of [['prevTopic',-1],['nextTopic',1]]){
  $(key).onclick=()=>strip.scrollBy({left:dir*strip.clientWidth*.75,behavior:'smooth'})
 }
 strip.onscroll=check
 new ResizeObserver(check).observe(strip)
 icons()
}
function displayQuestion(m){
 const root=$('prompt')
 if(m.outline){
  renderPrompt(root,t(m.question))
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  const path=document.createElementNS(svg.namespaceURI,'path')
  svg.setAttribute('viewBox',m.outline[0])
  svg.setAttribute('aria-label',t('State Shapes'))
  svg.setAttribute('role','img')
  path.setAttribute('d',m.outline[1])
  svg.append(path)
  root.append(svg)
 }else if(m.capitalOf&&lang!=='en'&&m.question.startsWith('What is the capital')){
  renderPrompt(root,t('Capital of {state}?').replace('{state}',m.capitalOf))
 }else renderPrompt(root,m.question)
}
