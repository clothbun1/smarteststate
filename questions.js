// Answer first, shuffled independently for each new match.
const bank = `Which river flows through Varanasi?|Ganga|Yamuna|Narmada|Krishna
Which state is home to Kaziranga National Park?|Assam|Bihar|Sikkim|Manipur
What is the capital of Mizoram?|Aizawl|Kohima|Agartala|Shillong
The Sun Temple at Konark is in which state?|Odisha|Gujarat|Telangana|Kerala
Which city is known as the Pink City of India?|Jaipur|Udaipur|Jodhpur|Bhopal
Which sea lies west of India?|Arabian Sea|Red Sea|Black Sea|Andaman Sea
Where is the Gateway of India located?|Mumbai|Kolkata|Delhi|Chennai
Which state surrounds the Gir National Park?|Gujarat|Haryana|Goa|Punjab
Which river flows through Delhi?|Yamuna|Tapti|Godavari|Sutlej
What is the capital of Meghalaya?|Shillong|Gangtok|Itanagar|Imphal
Which city is home to the Charminar?|Hyderabad|Lucknow|Surat|Indore
Which mountain range separates much of Kerala from Tamil Nadu?|Western Ghats|Eastern Ghats|Aravalli|Vindhya
Which Indian state has the longest coastline?|Gujarat|Kerala|Goa|Maharashtra
In which state is Hampi located?|Karnataka|Odisha|Bihar|Rajasthan
The Rann of Kutch is best known for which landscape?|Salt marsh|Rainforest|Glacier|Coral reef
Which dance form originated in Kerala?|Kathakali|Bhangra|Garba|Bihu
Who wrote India’s national anthem?|Rabindranath Tagore|Bankim Chandra Chatterjee|Sarojini Naidu|Premchand
Which festival is traditionally associated with Kerala’s harvest?|Onam|Bihu|Lohri|Holi
The Ajanta Caves are in which state?|Maharashtra|Gujarat|Goa|Jharkhand
Who founded the Maurya Empire?|Chandragupta Maurya|Ashoka|Harsha|Bindusara
In which year did India become a republic?|1950|1947|1949|1952
Who was India’s first President?|Rajendra Prasad|Jawaharlal Nehru|S. Radhakrishnan|Zakir Husain
What did the Dandi March protest against?|Salt tax|Land tax|Tea tax|Income tax
Which ruler commissioned the Taj Mahal?|Shah Jahan|Akbar|Humayun|Babur
How many spokes are in the Ashoka Chakra?|24|20|26|28
Who chaired the Drafting Committee of the Indian Constitution?|B. R. Ambedkar|Mahatma Gandhi|Rajendra Prasad|Sardar Patel
What is the upper house of India’s Parliament called?|Rajya Sabha|Lok Sabha|Gram Sabha|Vidhan Sabha
Which instrument was Ravi Shankar famous for playing?|Sitar|Tabla|Flute|Violin
Which Indian city hosted the 2010 Commonwealth Games?|Delhi|Pune|Chennai|Mumbai
Which sport is associated with the Ranji Trophy?|Cricket|Tennis|Football|Hockey
In which event did Neeraj Chopra win Olympic gold in Tokyo?|Javelin throw|Discus throw|Shot put|Long jump
How many legal balls make up a standard cricket over?|6|5|7|8
How many squares are on a chessboard?|64|32|48|81
Which sport does P. V. Sindhu play?|Badminton|Tennis|Squash|Archery
Who captained India to the 1983 Cricket World Cup title?|Kapil Dev|Sunil Gavaskar|Ravi Shastri|Mohinder Amarnath
In kabaddi, how many players per team start on the court?|7|6|8|9
Which planet is closest to the Sun?|Mercury|Venus|Mars|Earth
Which organ produces insulin?|Pancreas|Liver|Heart|Kidney
What is the chemical symbol for gold?|Au|Ag|Fe|Cu
Which gas makes up most of Earth’s atmosphere?|Nitrogen|Oxygen|Hydrogen|Carbon dioxide
What is the SI unit of electric current?|Ampere|Volt|Watt|Ohm
What is the largest ocean on Earth?|Pacific|Atlantic|Indian|Arctic
Which vitamin does skin produce in sunlight?|Vitamin D|Vitamin A|Vitamin K|Vitamin B12
Which part of a plant mainly absorbs water from soil?|Roots|Leaves|Flowers|Fruit
Which is the smallest prime number?|2|1|0|3
Which planet has the Great Red Spot?|Jupiter|Mars|Venus|Neptune
What was India’s first satellite called?|Aryabhata|Rohini|Bhaskara|INSAT-1A
Which celestial body did Chandrayaan-3 land on?|Moon|Mars|Venus|Mercury
Which is the hardest naturally occurring mineral?|Diamond|Quartz|Topaz|Ruby
What is the main ingredient in traditional dhokla made from chana dal?|Split chickpeas|Peanuts|Millet|Potatoes`.split('\n').map(s=>s.split('|'))
function shuffle(items){
 for(let i=items.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1))
  ;[items[i],items[j]]=[items[j],items[i]]
 }
 return items
}
const translations=require('node:fs').readFileSync(__dirname+'/translations.txt','utf8').trim().split('\n').map(line=>line.split('|'))
const categories=['mixed','geography','history','sports','science','math']
const decks=bank.map((en,i)=>{
 const [hi,mr,...options]=translations[i]
 const localized=(question,n)=>[question,...en.slice(1).map((s,j)=>{
  const words=options[j]?.split('/')
  return words?.[n]||words?.[0]||s
 })]
 return {en,hi:localized(hi,0),mr:localized(mr,1),category:categories[i<15?1:i<28?2:i<36?3:i===49?2:4]}
})
function maths(){
 const a=10+Math.floor(Math.random()*80),b=2+Math.floor(Math.random()*10)
 const [q,v]=shuffle([[`${a} + ${b}`,a+b],[`${a} × ${b}`,a*b],[`${a*b} ÷ ${b}`,a],[`${a+b} − ${b}`,a]])[0]
 const en=[q+' = ?',String(v),...shuffle([-1,1,-2,2,5,-5,10]).slice(0,3).map(x=>String(v+x))]
 return {en,hi:en,mr:en}
}
const imported = require('./imported')
const topicNames = {geography:'Geography', history:'History & culture', sports:'Sports', science:'Science & technology'}
const reservoir = [...decks.map(q => ({...q, category: topicNames[q.category]})), ...imported]
// Keep provenance server-side. The same generic prompt can occur in both banks.
const liveReservoir = reservoir.filter(q=>q.source!=='cds')

function formatRound(q) {
 const order = q.fixed ? [1,2,3,4] : shuffle([1,2,3,4])
 const format = row => ({question: row[0], options: order.map(i => row[i])})
 const round = {...format(q.en), key: order.indexOf((q.answer ?? 0) + 1)}
 if(q.hi && q.mr) Object.assign(round, {hi: format(q.hi), mr: format(q.mr)})
 return round
}

// Partial Fisher–Yates shuffle. Generate indices only until the five slots
// fill. On a small or exhausted pool, reuse that order for the fallback passes.
function* randomOrder(source) {
 const swaps = new Map()
 for(let i=source.length-1; i>=0; i--) {
  const j = Math.floor(Math.random()*(i+1))
  const picked = swaps.get(j) ?? j
  swaps.set(j, swaps.get(i) ?? i)
  yield source[picked]
 }
}

// Prefer fresh prompts and varied topics. Never repeat a prompt within one match.
function draw(source, recent) {
 const pool = []
 const chosen = [], prompts = new Set(), topics = new Set()
 for(const allowRecent of [false,true]) {
  for(const allowSameTopic of [false,true]) {
   const first = !allowRecent && !allowSameTopic
   for(const item of first ? randomOrder(source) : pool) {
    if(first) pool.push(item)
    const prompt = item.en[0]
    if(prompts.has(prompt) || (!allowRecent && recent.has(prompt))) continue
    if(!allowSameTopic && topics.has(item.category)) continue
    prompts.add(prompt)
    topics.add(item.category)
    chosen.push(item)
    if(chosen.length === 5) return chosen
   }
  }
 }
 return chosen
}

// Public topic keys are distinct from the source bank's internal taxonomy.
const stateCapitals = {
 'Arunachal Pradesh':'Itanagar', Assam:'Dispur', Bihar:'Patna', Chhattisgarh:'Raipur',
 Goa:'Panaji', Gujarat:'Gandhinagar', Haryana:'Chandigarh', Jharkhand:'Ranchi',
 Karnataka:'Bengaluru', Kerala:'Thiruvananthapuram', 'Madhya Pradesh':'Bhopal',
 Maharashtra:'Mumbai', Manipur:'Imphal', Meghalaya:'Shillong', Mizoram:'Aizawl',
 Nagaland:'Kohima', Odisha:'Bhubaneswar', Punjab:'Chandigarh', Rajasthan:'Jaipur',
 Sikkim:'Gangtok', 'Tamil Nadu':'Chennai', Telangana:'Hyderabad', Tripura:'Agartala',
 'Uttar Pradesh':'Lucknow', 'West Bengal':'Kolkata'
}
const stateNames=[...Object.keys(stateCapitals),'Andhra Pradesh','Himachal Pradesh','Uttarakhand']
function pictureDeck(shapes){
 const choices=shapes?stateNames:[...new Set(Object.values(stateCapitals))]
 return (shapes?stateNames:Object.keys(stateCapitals)).map(state=>{
  const answer=shapes?state:stateCapitals[state]
  const prompt=shapes?'Identify the state: '+state:'What is the capital of '+state+'?'
  const existing=!shapes&&decks.find(q=>q.en[0]===prompt)
  return existing?{...existing,state}:{state,shapes,en:[prompt,answer,...shuffle(choices.filter(x=>x!==answer)).slice(0,3)]}
 })
}
const topicFilters={
 history:q=>q.category==='History & culture',
 polity:q=>q.category==='Polity & governance',
 economic:q=>q.category==='Economy',
 science:q=>['Biology','Physics','Chemistry','Science & technology'].includes(q.category),
 cricket:q=>/\bcricket(?:ers?)?\b/i.test(q.en[0])&&!/^Match each|Only one Indian|should be hit|Jeev Milkha/i.test(q.en[0])
}
const topics=['mixed','capitals','shapes','math',...Object.keys(topicFilters)]
// Never reuse a private game's cached category for a Play live draw.
const topicCaches=new Map([[liveReservoir,new Map()],[reservoir,new Map()]])
function topicQuiz(topic,recent,pool){
 if(topic==='math'){
  const rounds=[]
  while(rounds.length<5){
   const q=maths()
   if(!recent.has(q.en[0])&&!rounds.some(x=>x.en[0]===q.en[0]))rounds.push(q)
  }
  return rounds.map(formatRound)
 }
 if(topic==='shapes'||topic==='capitals'){
  return draw(pictureDeck(topic==='shapes'),recent).map(q=>{
   const round=formatRound(q)
   if(q.shapes){
    round.outline=q.state
    round.question='Which state has this outline?'
   }else round.capitalOf=q.state
   return round
  })
 }
 const topicPools=topicCaches.get(pool)
 if(!topicPools.has(topic))topicPools.set(topic,pool.filter(topicFilters[topic]))
 return draw(topicPools.get(topic),recent).map(formatRound)
}

function quiz(recent, players = [],topic='mixed',privateGame=false) {
 const pool=privateGame?reservoir:liveReservoir
 if(topic!=='mixed'&&topics.includes(topic))return topicQuiz(topic,recent,pool)
 const translated = players.some(p => p.lang === 'hi' || p.lang === 'mr')
 return draw(translated ? decks : pool, recent).map(formatRound)
}

// Daily Cup decks must be playable in every language with the same answer positions.
function cupDeck(category) {
 const pool = decks.filter(q => category === 'mixed' || q.category === category)
 const rounds = draw(pool, new Set())
 while(rounds.length < 5) {
  const q = maths()
  if(!rounds.some(x => x.en[0] === q.en[0])) rounds.push(q)
 }
 return rounds.map(formatRound)
}
module.exports=Object.assign(quiz,{categories,topics,decks,reservoir,liveReservoir,cupDeck,formatRound})
