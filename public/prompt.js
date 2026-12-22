// Only break a sequence of markers, never an isolated initial, date or decimal.
function splitPrompt(text){
 const plain={stem:text,items:[],instruction:''}
 if(text.startsWith('Match each letter to a number.'))return plain
 const patterns=[
  ['I.','II.','III.','IV.','V.','VI.','VII.','VIII.','IX.','X.'],
  ['1.','2.','3.','4.','5.','6.','7.','8.','9.','10.'],
  ['(i)','(ii)','(iii)','(iv)','(v)','(vi)'],
  ['(1)','(2)','(3)','(4)','(5)','(6)'],
  ['Statement I:','Statement II:'],
  ['Assertion (A)','Reason (R)']
 ]
 for(const markers of patterns){
  const hits=[]
  for(const marker of markers){
   const pos=text.indexOf(marker,hits.at(-1)?.end||0)
   if(pos<0 || (pos && !/\s/.test(text[pos-1])) || !/\s/.test(text[pos+marker.length]))break
   hits.push({marker,pos,end:pos+marker.length})
  }
  if(hits.length<2)continue
  const items=hits.map((hit,i)=>({
   marker:hit.marker, body:text.slice(hit.end,hits[i+1]?.pos).trim()
  }))
  const last=items.at(-1)
  const boundary=last.body.search(/\s+(?=(?:Select|Choose|Find|Identify) the (?:correct|incorrect|right|appropriate|answer)|Which (?:of|one of|among|statements?)\b|Codes?\s*[:.]?$)/)
  const instruction=boundary<0?'':last.body.slice(boundary).trim()
  if(instruction)last.body=last.body.slice(0,boundary)
  if(items.some(item=>!item.body))continue
  return {stem:text.slice(0,hits[0].pos).trim(),items,instruction}
 }
 return plain
}

function renderPrompt(root,text){
 const {stem,items,instruction}=splitPrompt(text)
 const element=(tag,value)=>{
  const node=document.createElement(tag)
  if(value)node.textContent=value
  return node
 }
 root.replaceChildren()
 root.classList.toggle('long',text.length>120)
 root.classList.toggle('structured',items.length>0)
 const heading=element('h2',stem||t('Question'))
 if(!stem)heading.className='promptHidden'
 root.append(heading)
 if(!items.length)return
 const list=element('ol')
 list.setAttribute('role','list')
 if(items[0].marker.length>5)list.className='namedStatements'
 for(const item of items){
  const row=element('li')
  row.append(element('b',item.marker),element('span',item.body))
  list.append(row)
 }
 root.append(list)
 if(instruction)root.append(element('p',instruction))
}
