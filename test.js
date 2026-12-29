const test=require('node:test'), assert=require('node:assert/strict')
const {server,dice,board}=require('./server')
const portrait=Buffer.alloc(64*64*3,94).toString('base64')
const normalRoll=dice.roll
dice.roll=()=>3
test('six seats, scenes, host locks, hidden hands, stale trades and victory',async t=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 t.after(()=>server.close())
 let room,version
 const keys=[]
 async function go(i,op,fields={},reject=false){
 const res=await fetch('http://127.0.0.1:'+server.address().port+'/game',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,portrait:op==='join'?portrait:undefined,name:'P'+i,room,key:keys[i],version,...fields})})
 let s=await res.json()
 assert.equal(res.ok,!reject,op+' '+s.error)
 if(!reject){room=s.room;version=s.version;keys[i]=s.key}
 return s
 }
 let s=await go(0,'create')
 for(let i=1;i<6;i++)await go(i,'join')
 await go(6,'join',{},true)
 await go(1,'start',{},true)
 for(let scene=0;scene<6;scene++){
 s=await go(0,'rules',{rules:{...s.rules,goal:8,stock:3,scene}})
 assert.equal((await go(3,'sync')).rules.scene,scene)
 }
 s=await go(0,'start')
 assert.equal(s.players[1].hand,undefined)
 await go(0,'rules',{rules:s.rules},true)
 await go(1,'roll',{},true)
 await go(0,'roll')
 await go(0,'offer',{a:0,b:1})
 let stale=version
 await go(0,'cancel')
 await go(0,'offer',{a:0,b:1,target:1,give:2,want:1})
 await go(2,'accept',{},true)
 await go(1,'pass')
 await go(0,'offer',{a:0,b:1,give:-1},true)
 await go(0,'offer',{a:0,b:1,give:9},true)
 await go(0,'offer',{a:1,b:0})
 await go(1,'accept',{version:stale},true)
 s=await go(1,'accept')
 assert.equal(s.players[1].hand[1]>=4,true)
 await go(2,'accept',{},true)
 for(let round=0;round<80;round++){
 s=await go(0,round?'roll':'sync')
 let h=s.players[0].hand
 for(let j=2;j<4;j++)while(h[j]>=3){
 s=await go(0,'bank',{a:j,b:h[1]<2*h[0]?1:0});h=s.players[0].hand
 }
 if(h[0]&&h[1]>=2)s=await go(0,'build',{id:s.tiles.findIndex(t=>t.owner<0&&t.k>=0)})
 if(s.winner>=0)break
 await go(0,'end')
 for(let i=1;i<6;i++){await go(i,'roll');await go(i,'end')}
 }
 assert.equal(s.winner,0)
 await go(0,'end',{},true)
})

test('browser script creates a lobby, switches scenes and renders the first turn',async()=>{
 const vm=require('node:vm'),{play}=require('./server')
 const elements={}
 const el=id=>elements[id]??={classList:{toggle(){}},style:{},getContext:()=>({})}
 const ctx={document:{getElementById:el,querySelector:el,body:el('body')},location:{hash:''},localStorage:{getItem(){},setItem(){}},history:{replaceState(){}},matchMedia:()=>({}),innerWidth:1200,innerHeight:900,addEventListener(){},setInterval(){},requestAnimationFrame(){},fetch:async(_,d)=>({json:()=>play(JSON.parse(d.body))})}
 vm.runInNewContext(require('fs').readFileSync('index.html','utf8').split('<script>')[1].split('</script>')[0],ctx)
 await ctx.act('create',{name:'Host'})
 const state=()=>vm.runInNewContext('s',ctx)
 assert.match(el('main').innerHTML,/Private lobby/)
 for(let scene=0;scene<6;scene++){
 await ctx.act('rules',{rules:{...state().rules,scene}})
 assert.equal(state().rules.scene,scene)
 assert.match(el('sea').style.background,/worlds.webp/)
 }
 play({room:state().room,op:'join',portrait,name:'Guest'})
 await ctx.act('sync')
 await ctx.act('start')
 await ctx.act('roll')
 assert.match(el('main').innerHTML,/End turn/)
 assert.equal(el('main').innerHTML.match(/class="tile"/g).length,19)
})

test('host secret and targeted multi-unit exchange',()=>{
 const {play}=require('./server')
 process.env.TABLE_HOST='test-only'
 try{
 assert.throws(()=>play({op:'create',name:'A'}))
 let a=play({op:'create',name:'A',hostKey:'test-only'}),room=a.room
 let b=play({op:'join',portrait,room,name:'B'})
 let s=play({op:'start',room,key:a.key})
 s=play({op:'roll',room,key:a.key,version:s.version})
 const before=s.players[0].hand.slice()
 const guest=play({op:'sync',room,key:b.key}).players[1].hand.slice()
 s=play({op:'offer',room,key:a.key,a:0,b:1,give:2,want:1,target:1,version:s.version})
 s=play({op:'accept',room,key:b.key,version:s.version})
 assert.deepEqual(s.players[1].hand.slice(0,2),[guest[0]+2,guest[1]-1])
 assert.deepEqual(play({op:'sync',room,key:a.key}).players[0].hand.slice(0,2),[before[0]-2,before[1]+1])
 assert.equal(s.trades.length,1)
 }finally{delete process.env.TABLE_HOST}
})
test('random maps have a desert, balanced resources and separated hot numbers',()=>{
 for(const r of [2,3]){
 const layouts=new Set()
 for(let j=0;j<100;j++){
 const tiles=board(r)
 layouts.add(JSON.stringify(tiles))
 assert.equal(tiles.length,r===2?19:37)
 assert.equal(tiles.filter(t=>t.k===-1&&t.die===null).length,1)
 const hot=tiles.filter(t=>[6,8].includes(t.die))
 assert.equal(hot.length,4*(r-1))
 for(const a of hot)for(const b of hot)if(a!==b)assert.ok(Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y),Math.abs(a.x+a.y-b.x-b.y))>1)
 for(const n of [2,3,4,5,6,8,9,10,11,12])assert.ok(tiles.some(t=>t.die===n))
 for(let k=0;k<4;k++)assert.ok(tiles.filter(t=>t.k===k).length>=Math.floor((tiles.length-1)/4))
 }
 assert.equal(layouts.size,100)
 }
})
test('every two-die total including mandatory seven resolution',()=>{
 const {play}=require('./server')
 for(let x=1;x<=6;x++)for(let y=1;y<=6;y++){
 let seq=[x,y]
 dice.roll=()=>seq.shift()
 const a=play({op:'create',name:'A'}),room=a.room
 const b=play({op:'join',portrait,name:'B',room})
 let s=play({op:'start',room,key:a.key})
 function send(who,op,extra={}){s=play({room,key:who.key,op,version:s.version,...extra})}
 send(a,'roll')
 assert.deepEqual(s.dice,[x,y])
 assert.equal(s.roll,x+y)
 if(x+y===7){
 assert.deepEqual(s.players[0].hand,[2,2,2,2])
 assert.throws(()=>send(a,'end'))
 assert.throws(()=>send(a,'discard',{drop:[0,0,0,1]}))
 send(a,'discard',{drop:[1,1,1,1]})
 send(b,'discard',{drop:[1,1,1,1]})
 assert.throws(()=>send(a,'raid',{id:s.robber}))
 const id=s.tiles.findIndex(t=>t.owner===1)
 send(a,'raid',{id})
 assert.equal(s.robber,id)
 assert.equal(s.players[0].hand.reduce((a,b)=>a+b),5)
 }else{
 const h=[3,2,2,2]
 for(const u of s.tiles)if(u.owner===0&&u.die===x+y)h[u.k]++
 assert.deepEqual(s.players[0].hand,h)
 }
 send(a,'end')
 }
 dice.roll=()=>3
})
test('remote seat receives live road, house, city, shared dice and chat without polling',{timeout:6000},async t=>{
 const {play}=require('./server')
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const url='http://127.0.0.1:'+server.address().port
 const a=play({op:'create',name:'A'}),room=a.room
 const b=play({op:'join',portrait,room,name:'B'})
 const post=(path,body)=>fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 const res=await post('/live',{room,key:b.key})
 const reader=res.body.pipeThrough(new TextDecoderStream()).getReader()
 t.after(()=>{reader.cancel();server.closeAllConnections();server.close()})
 let buf=''
 async function read(){
 while(!buf.includes('\n'))buf+=(await reader.read()).value
 const line=buf.slice(0,buf.indexOf('\n'));buf=buf.slice(line.length+1)
 return JSON.parse(line)
 }
 let s=await read()
 async function send(op,fields={},key=a.key){
 const reply=await (await post('/game',{room,key,op,version:s.version,...fields})).json()
 assert.ok(!reply.error,reply.error)
 s=await read()
 assert.equal(s.i,1);assert.equal(s.key,b.key);assert.equal(s.players[0].hand,undefined)
 assert.deepEqual(s.tiles,reply.tiles)
 assert.deepEqual(s.dice,reply.dice)
 assert.equal(s.throwId,reply.throwId)
 }
 await send('start');await send('roll')
 let id=s.tiles.findIndex(u=>u.x===1&&u.y===1)
 await send('road',{id});assert.equal(s.tiles[id].road,0)
 await send('build',{id});assert.equal(s.tiles[id].level,1)
 await send('end');await send('roll',{},b.key);await send('end',{},b.key)
 await send('roll');await send('city',{id});assert.equal(s.tiles[id].level,2)
 await send('chat',{message:'Hello'});assert.equal(s.chat[0].text,'Hello')
 dice.roll=normalRoll
})

test('both animated dice finish with the requested face toward the viewer',()=>{
 const vm=require('node:vm')
 const html=require('fs').readFileSync('index.html','utf8')
 const js=html.slice(html.indexOf('function throwDice'),html.indexOf('function rule('))
 for(let a=1;a<=6;a++)for(let b=1;b<=6;b++){
 const cubes=[]
 function el(){return {style:{},children:[],innerHTML:'',append(...xs){this.children.push(...xs)},animate(frames){if(this.children.length===6)cubes.push([this,frames.at(-1).transform]);return {}}}}
 const ctx={moving:true,document:{createElement:el,body:{appendChild(){}}},$:id=>id==='map'?{getBoundingClientRect:()=>({width:900,height:600,left:0,top:0})}:null}
 vm.runInNewContext(js,ctx)
 ctx.throwDice([a,b],a*100+b)
 assert.equal(cubes.length,2)
 cubes.forEach(([cube,end],j)=>{
 const wanted=[a,b][j],face=cube.children[wanted-1]
 assert.equal(face.innerHTML.match(/<i /g).length,wanted)
 for(const axis of ['X','Y']){
 const angle=str=>+str.split('rotate'+axis+'(')[1].split('deg')[0]
 assert.ok(Math.abs(angle(end)+angle(face.style.cssText))<10)
 }
 })
 }
})
test('guest portraits required, stripped to pixels and served as PNG',async t=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 t.after(()=>server.close())
 const url='http://127.0.0.1:'+server.address().port
 const post=async d=>(await fetch(url+'/game',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)})).json()
 const host=await post({op:'create',name:'Host'})
 const guest={op:'join',room:host.room,name:'Captain'}
 for(const bad of [undefined,'invalid','!'.repeat(16384)])assert.match((await post({...guest,portrait:bad})).error,/portrait/)
 const joined=await post({...guest,portrait})
 assert.equal(joined.players.length,2)
 assert.ok(!JSON.stringify(joined).includes(portrait))
 const ref=joined.players[1].avatar
 const res=await fetch(url+'/portrait/'+ref)
 assert.equal(res.headers.get('content-type'),'image/png')
 const bytes=Buffer.from(await res.arrayBuffer())
 assert.equal(bytes.readUInt32BE(16),64);assert.equal(bytes.readUInt32BE(20),64)
 const rgb=require('node:zlib').inflateSync(bytes.subarray(41,41+bytes.readUInt32BE(33)))
 assert.equal(rgb.length,193*64)
 assert.equal(rgb[1],94)
 const again=await post({op:'sync',room:host.room,key:joined.key})
 assert.equal(again.players[1].avatar,ref)
})
test('local portrait filter uses no external prompts and returns opaque pixel art',()=>{
 const html=require('fs').readFileSync('index.html','utf8')
 assert.doesNotMatch(html,/gemini\.google|chatgpt\.com|copyArt|polishPrompt/)
 const convert=new Function(html.slice(html.indexOf('function pixelate'),html.indexOf('function setupPortrait'))+';return pixelate')()
 const data=Uint8ClampedArray.from({length:16384},(_,i)=>i%256)
 const out=convert(data)
 assert.equal(out.length,data.length)
 assert.notDeepEqual(out,data)
 assert.ok(out.every((v,i)=>i%4!==3||v===255))
})
test('rankings tie fairly and keep original player seats',()=>{
 const html=require('fs').readFileSync('index.html','utf8')
 const rank=new Function(html.slice(html.indexOf('function ranking'),html.indexOf('function leaderboard'))+';return ranking')()
 for(const field of ['points','route','cities','deals']){
 const players=[2,4,1,4].map(value=>({[field]:value}))
 assert.deepEqual(rank(players,field).map(r=>[r.rank,r.seat]),[[1,1],[1,3],[3,0],[4,2]])
 assert.equal(players[0][field],2)
 }
})
test('both traders score, bank swaps do not, and totals outlast recent receipts',()=>{
 const {play,dice}=require('./server')
 const saved=dice.roll
 try{
 dice.roll=()=>3
 const host=play({op:'create',name:'H'}),room=host.room
 const guest=play({op:'join',name:'G',room,portrait})
 let s=play({op:'start',key:host.key,room})
 function go(op,fields={},key=host.key){s=play({op,room,key,version:s.version,...fields})}
 go('roll')
 for(let i=0;i<6;i++){go('offer',{a:i%2,b:1-i%2});go('accept',{},guest.key)}
 go('bank',{a:0,b:1})
 assert.deepEqual(s.players.map(p=>p.deals),[6,6])
 assert.equal(s.trades.length,5)
 assert.equal(s.players[0].cities,0)
 go('city',{id:s.tiles.findIndex(t=>t.owner===0)})
 assert.equal(s.players[0].cities,1)
 }finally{dice.roll=saved}
})
test('host can optionally preview and submit a portrait',()=>{
 const {play}=require('./server')
 assert.equal(play({op:'create',name:'Host'}).players[0].avatar,null)
 assert.match(play({op:'create',name:'Host',portrait}).players[0].avatar,/^[a-f0-9]{40}$/)
})
