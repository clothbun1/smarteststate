const partnerLabels={
 partner:['Quiz partner','क्विज़ साझेदार','प्रश्नमंजुषा भागीदार'],
 banner:['Advertisement','विज्ञापन','जाहिरात'],
 result:['Results ad','परिणाम विज्ञापन','निकाल जाहिरात'],
 cup:['Cup sponsor','कप प्रायोजक','चषक प्रायोजक'],
 demo:['Demo','डेमो','नमुना'],
 enquire:['Advertise with us','विज्ञापन दें','जाहिरात द्या'],
 about:['Reach quiz players on the homepage, after a match, or with a branded Daily Cup. Request availability and pricing.','होमपेज, मैच के बाद या दैनिक कप में विज्ञापन दें। कीमत और उपलब्धता पूछें।','मुख्यपृष्ठावर, सामन्यानंतर किंवा दैनिक चषकात जाहिरात द्या. किंमत आणि उपलब्धता विचारा.'],
 company:['Company or brand','कंपनी या ब्रांड','कंपनी किंवा ब्रँड'],
 email:['Work email','ईमेल','ईमेल'],
 dates:['Campaign goals and preferred dates','उद्देश्य और तारीखें','उद्दिष्टे आणि तारखा'],
 placement:['Placement','विज्ञापन का स्थान','जाहिरातीचे स्थान'],
 consent:['Save these details so SmartestState can contact me about this enquiry.','इस पूछताछ के लिए मेरी जानकारी सहेजें और मुझसे संपर्क करें।','या चौकशीसाठी माझी माहिती जतन करा व माझ्याशी संपर्क साधा.'],
 submit:['Submit enquiry','पूछताछ भेजें','चौकशी पाठवा'],
 saved:['Enquiry saved for the site owner. No payment has been taken.','पूछताछ दर्ज हो गई। कोई भुगतान नहीं लिया गया।','चौकशी नोंदवली. कोणतेही पैसे घेतलेले नाहीत.'],
 invalid:['Check your details and try again.','जानकारी जाँचें और फिर कोशिश करें।','माहिती तपासा आणि पुन्हा प्रयत्न करा.'],
 limit:['Please try again later.','बाद में कोशिश करें।','नंतर पुन्हा प्रयत्न करा.']
}
const labelFor=k=>partnerLabels[k][lang==='hi'?1:lang==='mr'?2:0]
const observed=new Map()
function refreshView(el){
 const state=observed.get(el)
 if(!state)return
 clearTimeout(state.timer)
 if(!el.isConnected){viewObserver.unobserve(el);observed.delete(el);return}
 if(!state.visible||document.hidden||($('modal').open&&!el.closest('dialog')))return
 state.timer=setTimeout(()=>{
  if(el.isConnected&&socket?.readyState===1&&!document.hidden&&el.getBoundingClientRect().height){
   send('measure',{campaign:state.ad.id,slot:state.ad.slot,metric:'views'})
   observed.delete(el)
   viewObserver.unobserve(el)
  }
 },1000)
}
const viewObserver=new IntersectionObserver(entries=>{
 for(const entry of entries){
  const state=observed.get(entry.target)
  if(!state)continue
  state.visible=entry.intersectionRatio>=.5&&entry.isIntersecting
  refreshView(entry.target)
 }
},{threshold:[0,.5]})
function reevaluate(){
 for(const el of observed.keys()){
  if(!el.isConnected)viewObserver.unobserve(el)
  refreshView(el)
 }
}
document.addEventListener('visibilitychange',reevaluate)
new MutationObserver(reevaluate).observe(document.getElementById('modal'),{attributes:true,attributeFilter:['open']})
function placement(container,ad,track=true){
 const old=container.querySelector('.promotion')
 if(old){viewObserver.unobserve(old);observed.delete(old);old.remove()}
 if(!ad)return
 const el=document.createElement('div')
 el.className='promotion '+ad.slot
 const mark=document.createElement('span')
 mark.className='brandTile'
 mark.textContent=ad.brand.slice(0,1).toUpperCase()
 const copy=document.createElement('div')
 const tag=document.createElement('div')
 tag.className='sponsorLabel'
 tag.textContent=(ad.demo?labelFor('demo')+' · ':'')+labelFor(ad.slot)+(ad.slot==='partner'?'':' · '+ad.brand)
 const title=document.createElement('strong')
 title.textContent=ad.slot==='partner'?ad.brand:ad.headline
 copy.append(tag,title)
 const action=document.createElement(ad.demo?'button':'a')
 action.className='adLink'
 if(ad.demo)action.onclick=()=>partnerForm(ad.slot)
 else{
  action.href=ad.url
  action.rel='sponsored noopener noreferrer'
  action.target='_blank'
  action.onclick=()=>{
   if(track&&socket?.readyState===1)send('measure',{campaign:ad.id,slot:ad.slot,metric:'clicks'})
  }
 }
 action.textContent=ad.slot==='partner'?'↗':ad.cta+' ↗'
 action.setAttribute('aria-label',ad.cta+' · '+ad.brand)
 el.append(mark,copy,action)
 container.append(el)
 if(!ad.demo&&track){
  observed.set(el,{ad,visible:false})
  viewObserver.observe(el)
 }
}
function campaignsHome(m){
 $('partnerSlot').querySelector('.contactSponsor')?.remove()
 placement($('partnerSlot'),m.partner)
 if(!m.partner){
  const contact=document.createElement('button')
  contact.className='contactSponsor'
  contact.textContent=labelFor('enquire')+' ↗'
  contact.onclick=()=>partnerForm()
  $('partnerSlot').append(contact)
 }
 placement($('bannerSlot'),m.banner)
 $('cup').title=m.cup?.headline||t('Daily Cup')
}
function partnerForm(slot='banner'){
 modal(labelFor('enquire'),`<p>${labelFor('about')}</p>
 <form id="partnerForm">
 <label>${labelFor('company')}<input name="company" required maxlength="60" autocomplete="organization"></label>
 <label>${labelFor('email')}<input type="email" name="email" required maxlength="120" autocomplete="email"></label>
 <label>${labelFor('placement')}<select name="slot">${['partner','banner','result','cup'].map(s=>'<option value="'+s+'">'+labelFor(s)+'</option>').join('')}</select></label>
 <label>${labelFor('dates')}<textarea required maxlength="250" name="brief"></textarea></label>
 <label class="agree"><input name="consent" type="checkbox" required>${labelFor('consent')}</label>
 <button class="primary">${labelFor('submit')}</button><p role="status" id="leadStatus"></p></form>`)
 const form=$('partnerForm')
 form.elements.slot.value=slot
 form.onsubmit=e=>{
  e.preventDefault()
  if(socket?.readyState!==1){$('leadStatus').textContent=labelFor('limit');return}
  const values=Object.fromEntries(new FormData(form))
  values.brief=values.brief.replace(/\s+/g,' ').trim()
  send('enquire',{...values,consent:form.elements.consent.checked})
  form.querySelector('button').disabled=true
 }
}
function leadResponse(status){
 if(!$('partnerForm')?.querySelector('button'))return
 if(status==='saved'){
  $('partnerForm').replaceChildren($('leadStatus'))
 }else $('partnerForm').querySelector('button').disabled=false
 $('leadStatus').textContent=labelFor(status)
}
function resultAd(m){
 if(m.aborted||!m.sponsor)return
 placement($('game'),m.sponsor)
}
function cupName(ad){
 return ad?(ad.demo?labelFor('demo')+' · ':'')+ad.headline:t('Daily Cup')
}
setInterval(()=>{if(!document.hidden&&socket?.readyState===1&&$('game').hidden)send('campaigns')},60000)
