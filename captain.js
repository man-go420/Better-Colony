(function(root,factory){
 const api=factory()
 if(typeof module==='object'&&module.exports)module.exports=api
 else {root.setupCaptain=api.setupCaptain;root.TideboundCaptain=api}
})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict'
 const choices={
  gender:[['male','Male'],['female','Female']],
  hairstyle:[['short','Short crop'],['swept','Side swept'],['curls','Curly'],['bob','Bob'],['long','Long hair'],['bald','Bald']],
  skin:[['porcelain','Porcelain','#f4d3ba'],['peach','Peach','#e6b38c'],['tan','Golden tan','#c78e60'],['brown','Warm brown','#a36743'],['deep','Deep brown','#75472f'],['ebony','Ebony','#4b3028']],
  hair:[['black','Midnight','#292731'],['brown','Chestnut','#70432c'],['blond','Golden','#d9b251'],['red','Copper','#b74f36'],['silver','Silver','#c6cfd4'],['purple','Plum','#79528c']],
  shirt:[['teal','Sea teal','#329e9b'],['blue','Ocean blue','#4d7dca'],['red','Coral red','#ca6255'],['gold','Sun gold','#d9a347'],['purple','Violet','#9366b0'],['cream','Sailcloth','#dfd5b8']],
  eyewear:[['none','None'],['square','Square glasses'],['round','Round glasses'],['gold','Gold wire glasses'],['shades','Classic sunglasses'],['aviator','Aviator sunglasses']]
 }
 const defaults={gender:'male',hairstyle:'swept',skin:'peach',hair:'brown',shirt:'teal',eyewear:'none'}
 function normalize(options={}){return Object.fromEntries(Object.entries(choices).map(([k,vs])=>[k,vs.some(v=>v[0]===options[k])?options[k]:defaults[k]]))}
 const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16))
 const shade=(c,n)=>c.map(x=>Math.max(0,Math.min(255,x+n)))
 function renderCaptain(options){
  const o=normalize(options),pixels=new Uint8ClampedArray(64*64*4)
  const color=k=>rgb(choices[k].find(v=>v[0]===o[k])[2])
  const skin=color('skin'),hair=color('hair'),shirt=color('shirt'),ink=rgb('#192936'),light=shade(skin,17),shadow=shade(skin,-30)
  // Draw on a 32-pixel grid. Every source pixel becomes a crisp 2x2 block.
  function rect(x,y,w,h,c){for(let py=Math.max(0,y*2);py<Math.min(64,(y+h)*2);py++)for(let px=Math.max(0,x*2);px<Math.min(64,(x+w)*2);px++){const i=(py*64+px)*4;pixels[i]=c[0];pixels[i+1]=c[1];pixels[i+2]=c[2];pixels[i+3]=255}}
  rect(0,0,32,32,rgb('#102d3b'));rect(2,2,28,28,rgb('#1d4b5b'));rect(4,4,24,24,rgb('#285c69'))
  rect(5,5,2,1,rgb('#5f8b8e'));rect(6,4,1,3,rgb('#5f8b8e'));rect(25,9,1,1,rgb('#8caaa0'));rect(26,24,1,1,rgb('#8caaa0'))
  const long=o.hairstyle==='long'||o.hairstyle==='bob',female=o.gender==='female'
  if(long){rect(8,7,16,o.hairstyle==='long'?22:16,ink);rect(9,6,14,22,hair);if(o.hairstyle==='bob')rect(8,9,16,14,hair)}
  // Jacket, shoulders, open collar and neck.
  rect(female?7:5,27,female?18:22,5,ink);rect(female?9:7,25,female?14:18,5,ink)
  rect(female?8:6,28,female?16:20,4,shirt);rect(female?10:8,26,female?12:16,4,shirt)
  rect(female?8:6,30,3,2,shade(shirt,-27));rect(female?21:23,30,3,2,shade(shirt,-27))
  rect(13,21,6,6,ink);rect(14,21,4,6,shadow);rect(14,24,4,3,skin)
  rect(12,26,2,2,shade(shirt,32));rect(18,26,2,2,shade(shirt,32));rect(14,27,4,1,ink);rect(15,28,2,4,shade(shirt,-24))
  // Face and ears.
  rect(10,8,12,14,ink);rect(11,7,10,16,ink);rect(12,22,8,2,ink)
  rect(11,9,10,12,skin);rect(12,8,8,15,skin);rect(13,22,6,1,skin)
  rect(9,14,2,5,shadow);rect(21,14,2,5,shadow);rect(10,14,1,3,skin);rect(21,14,1,3,skin)
  rect(11,17,1,4,shadow);rect(12,21,2,1,shadow);rect(12,10,1,5,light);rect(13,9,5,1,light)
  rect(15,17,2,2,shadow);rect(16,17,1,1,light)
  rect(12,14,3,1,shade(hair,-12));rect(18,14,3,1,shade(hair,-12));rect(13,15,1,2,ink);rect(19,15,1,2,ink)
  if(female){rect(12,15,1,1,ink);rect(20,15,1,1,ink)}
  rect(14,20,4,1,shade(skin,-60));rect(15,21,2,1,shade(skin,9))
  // Distinct hair silhouettes remain independent of the character option.
  if(o.hairstyle!=='bald'){
   rect(11,6,10,2,ink);rect(9,8,14,3,ink);rect(10,8,12,3,hair);rect(12,7,8,2,hair)
   if(o.hairstyle==='short'){rect(10,10,2,4,hair);rect(20,10,2,3,hair);rect(12,8,7,1,shade(hair,20))}
   if(o.hairstyle==='swept'){rect(9,10,3,5,hair);rect(11,10,7,2,hair);rect(12,12,3,1,hair);rect(11,8,8,1,shade(hair,24));rect(21,11,1,3,hair)}
   if(o.hairstyle==='curls'){for(const [x,y] of [[9,8],[12,6],[16,6],[20,7],[22,10],[9,12]]){rect(x,y,3,3,ink);rect(x,y,2,2,shade(hair,15))}}
   if(long){rect(9,10,3,o.hairstyle==='long'?17:11,hair);rect(21,10,2,o.hairstyle==='long'?17:11,hair);rect(10,10,1,10,shade(hair,19));rect(12,9,7,2,hair);rect(12,10,3,2,hair);rect(22,17,1,4,shade(hair,-22))}
  }
  const glass=o.eyewear
  if(glass!=='none'){
   const frame=glass==='gold'?rgb('#efc76b'):ink,lens=glass==='shades'||glass==='aviator'?rgb('#162d45'):rgb('#83bfca')
   const round=glass==='round'||glass==='gold'||glass==='aviator'
   rect(10,15,12,1,frame);rect(11,14,5,4,frame);rect(17,14,5,4,frame)
   rect(12,15,3,2,lens);rect(18,15,3,2,lens)
   if(round){rect(12,18,3,1,frame);rect(18,18,3,1,frame);rect(11,14,1,1,skin);rect(21,14,1,1,skin)}
   if(glass==='aviator'){rect(12,18,2,1,lens);rect(18,18,2,1,lens)}
   if(glass==='shades'||glass==='aviator'){rect(12,15,1,1,rgb('#66849a'));rect(18,15,1,1,rgb('#66849a'))}
   else {rect(13,15,1,2,ink);rect(19,15,1,2,ink)}
  }
  return pixels
 }
 function encodePortrait(pixels){
  const bytes=new Uint8Array(64*64*3)
  for(let i=0,j=0;i<pixels.length;i+=4){bytes[j++]=pixels[i];bytes[j++]=pixels[i+1];bytes[j++]=pixels[i+2]}
  if(typeof Buffer!=='undefined')return Buffer.from(bytes).toString('base64')
  let binary='';for(const b of bytes)binary+=String.fromCharCode(b);return btoa(binary)
 }
 function setupCaptain(container,onChange=()=>{}){
  if(typeof container==='string')container=document.querySelector(container)
  if(!container)throw Error('A captain editor container is required')
  const doc=container.ownerDocument
  if(!doc.getElementById('captain-editor-style')){
   const style=doc.createElement('style');style.id='captain-editor-style';style.textContent='.captain-editor{padding:16px 0;color:#edf2df}.captain-editor .captain-preview{display:flex;align-items:center;gap:18px;margin-bottom:14px}.captain-editor canvas{position:static!important;width:128px!important;height:128px!important;image-rendering:pixelated;border:3px solid #d8b46d;border-radius:12px;box-shadow:0 5px 0 #061a25;flex:none}.captain-editor p{font-size:13px;margin:5px 0;color:#bcd1d7}.captain-editor .captain-fields{display:grid;grid-template-columns:1fr 1fr;gap:10px}.captain-editor label{display:flex;flex-direction:column;align-items:stretch;gap:4px;margin:0;font-size:12px;color:#bcd1d7}.captain-editor select{width:100%;min-width:0;background:#153c4c;color:#fff2d9;padding:9px;border:1px solid #ffffff30;border-radius:7px}.captain-editor .captain-swatches{grid-column:1/-1}.captain-editor fieldset{border:0;padding:0;margin:0 0 10px}.captain-editor legend{font-size:12px;color:#bcd1d7;margin-bottom:5px}.captain-editor .captain-swatches button{width:30px;height:30px;min-height:0;padding:0;margin:0 6px 4px 0;border:2px solid #b0c5c54a;border-radius:7px;cursor:pointer;box-shadow:inset 0 -5px #0002}.captain-editor .captain-swatches button[aria-pressed=true]{outline:2px solid #ffda89;outline-offset:2px}.captain-editor :focus-visible{outline:3px solid #ffda89;outline-offset:2px}';doc.head.appendChild(style)
  }
  let options={...defaults},portrait=''
  const section=doc.createElement('section');section.className='captain-editor';section.setAttribute('aria-label','Customize your pixel captain')
  section.innerHTML='<div class="captain-preview"><canvas width="64" height="64" role="img" aria-label="Your pixel captain preview"></canvas><div><b>Your pixel captain</b><p>Make yourself at home on the islands.</p><p class="captain-description" aria-live="polite"></p></div></div><div class="captain-fields"></div>'
  const fields=section.querySelector('.captain-fields'),controls={}
  for(const [key,label] of [['gender','Character'],['hairstyle','Hair style'],['eyewear','Glasses & sunglasses']]){
   const wrap=doc.createElement('label');wrap.append(doc.createTextNode(label));const select=doc.createElement('select');select.setAttribute('aria-label',label)
   for(const [value,name] of choices[key]){const option=doc.createElement('option');option.value=value;option.textContent=name;select.appendChild(option)}
   select.value=options[key];select.onchange=()=>{options[key]=select.value;paint()};controls[key]=select;wrap.appendChild(select);fields.appendChild(wrap)
  }
  const swatches=doc.createElement('div');swatches.className='captain-swatches'
  for(const [key,label] of [['skin','Skin tone'],['hair','Hair color'],['shirt','Shirt color']]){
   const set=doc.createElement('fieldset'),legend=doc.createElement('legend');legend.textContent=label;set.appendChild(legend);controls[key]=[]
   for(const [value,name,color] of choices[key]){const button=doc.createElement('button');button.type='button';button.style.background=color;button.title=name;button.setAttribute('aria-label',label+': '+name);button.dataset.value=value;button.onclick=()=>{options[key]=value;paint()};controls[key].push(button);set.appendChild(button)}
   swatches.appendChild(set)
  }
  fields.appendChild(swatches);container.replaceChildren(section)
  function paint(){
   const pixels=renderCaptain(options),ctx=section.querySelector('canvas').getContext('2d'),image=ctx.createImageData(64,64);image.data.set(pixels);ctx.putImageData(image,0,0)
   portrait=encodePortrait(pixels)
   for(const k of ['gender','hairstyle','eyewear'])controls[k].value=options[k]
   for(const k of ['skin','hair','shirt'])for(const button of controls[k])button.setAttribute('aria-pressed',String(button.dataset.value===options[k]))
   section.querySelector('.captain-description').textContent=choices.hairstyle.find(v=>v[0]===options.hairstyle)[1]+' · '+choices.eyewear.find(v=>v[0]===options.eyewear)[1]
   onChange(portrait,{...options})
  }
  paint()
  return {getPortrait:()=>portrait,getOptions:()=>({...options}),setOptions:next=>{options=normalize({...options,...next});paint()},destroy:()=>section.remove()}
 }
 return {setupCaptain,renderCaptain,encodePortrait,normalize,choices,defaults}
})
