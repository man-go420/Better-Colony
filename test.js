'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{inflateSync}=require('node:zlib')
const {server,dice}=require('./server'),{renderCaptain,encodePortrait}=require('./captain')
const originalRoll=dice.roll,art=encodePortrait(renderCaptain({gender:'female',hairstyle:'long',eyewear:'aviator'}));let origin
async function request(path,body){const response=await fetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {response,data:await response.json()}}
async function table(count=3){
 const seats=[],state={room:null,version:0}
 async function go(i,op,fields={},error){
 const {response,data}=await request('/game',{room:state.room,key:seats[i]?.key,version:state.version,op,...fields})
 if(error){assert.equal(response.status,400,op+' should reject');assert.match(data.error,error);return data}
 assert.equal(response.status,200,op+': '+data.error);assert.equal(data.error,undefined);state.room=data.room;state.version=data.version
 if(op==='create'||op==='join')seats[i]={key:data.key};return data
 }
 for(let i=0;i<count;i++)await go(i,i?'join':'create',{name:'Captain '+i,portrait:art})
 return {go,seats,state,body:i=>({room:state.room,key:seats[i].key})}
}
async function setup(t){
 const values=[6,6,5,5,4,4,3,3];dice.roll=()=>values.shift()||3
 let s=await t.go(0,'start'),steps=0;const secondVertices={};assert.equal(s.first,0)
 while(s.phase.startsWith('setup')){
 const active=s.turn;s=await t.go(active,'sync')
 if(s.phase==='setupSettlement'){assert.ok(s.legal.settlements.length);const vertex=s.legal.settlements[0];if(s.players[active].settlements===1)secondVertices[active]=vertex;s=await t.go(active,'settlement',{vertex})}
 else{assert.ok(s.legal.roads.length);s=await t.go(active,'road',{edge:s.legal.roads[0]})}
 assert.ok(++steps<=t.seats.length*4)
 }
 assert.equal(steps,t.seats.length*4);assert.equal(s.phase,'roll')
 for(let i=0;i<t.seats.length;i++){
 const expected={timber:0,brick:0,fiber:0,grain:0,ore:0}
 for(const id of s.board.vertices[secondVertices[i]].tiles){const k=s.board.tiles[id].resource;if(k!=='barren')expected[k]++}
 assert.deepEqual((await t.go(i,'sync')).players[i].hand,expected,'starting cards come only from the second settlement')
 }
 for(const v of s.board.vertices.filter(v=>v.owner!==null))for(const id of v.edges){const edge=s.board.edges[id],other=edge.vertices.find(n=>n!==v.id);assert.equal(s.board.vertices[other].owner,null,'starting settlements respect the distance rule')}
 return s
}
async function openLive(body){
 const abort=new AbortController(),response=await fetch(origin+'/live',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:abort.signal})
 assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/ndjson/)
 const reader=response.body.getReader(),decoder=new TextDecoder();let buffer=''
 async function next(){const timeout=setTimeout(()=>abort.abort(),3000);try{for(;;){const end=buffer.indexOf('\n');if(end>=0){const line=buffer.slice(0,end);buffer=buffer.slice(end+1);if(line.trim())return JSON.parse(line);continue}const result=await reader.read();assert.equal(result.done,false);buffer+=decoder.decode(result.value,{stream:true})}}finally{clearTimeout(timeout)}}
 return {next,close:async()=>{abort.abort();await reader.cancel().catch(()=>{})}}
}
test('standard CATAN HTTP adapter',async suite=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='http://127.0.0.1:'+server.address().port
 suite.after(async()=>{dice.roll=originalRoll;server.closeAllConnections();await new Promise(resolve=>server.close(resolve))})
 await suite.test('private tables authenticate seats, enforce standard player counts, and lock host settings',async()=>{
 const t=await table(2);await t.go(0,'start',{},/3 to 6/);await t.go(1,'scene',{scene:2},/Host only/);assert.equal((await t.go(0,'scene',{scene:30})).scene,30);await t.go(0,'scene',{scene:31},/Unknown world/)
 let s=await t.go(0,'scene',{scene:4});assert.equal(s.scene,4);await t.go(0,'scene',{scene:3,version:s.version-1},/Board changed/)
 const invalid=await request('/game',{room:t.state.room,key:'wrong',op:'sync'});assert.equal(invalid.response.status,400);assert.match(invalid.data.error,/Invalid seat/)
 await t.go(2,'join',{name:'captain 0',portrait:art},/unique name/);await t.go(2,'join',{name:'Captain 2',portrait:art});await t.go(3,'join',{name:'Captain 3',portrait:art});await t.go(4,'join',{name:'Captain 4',portrait:art});await t.go(5,'join',{name:'Captain 5',portrait:art});await t.go(6,'join',{name:'Captain 6',portrait:art},/full/);await t.go(1,'start',{},/Host only/)
 s=await setup(t);assert.equal(s.players.length,6);assert.equal(s.scene,4);assert.ok(s.players.every(p=>p.settlements===2&&p.roads===2&&p.points===2))
 await t.go(0,'scene',{scene:1},/before the game/);await t.go(0,'start',{},/Host only/);await t.go(6,'join',{name:'Late captain',portrait:art},/already started/)
 assert.equal((await t.go(0,'sync')).phase,'roll')
 })
 await suite.test('portraits are required and served as exact metadata-free PNG pixels',async()=>{
 const invalid=await request('/game',{op:'create',name:'No portrait'});assert.equal(invalid.response.status,400);assert.match(invalid.data.error,/pixel captain/)
 const t=await table(),s=await t.go(0,'sync'),avatar=s.players[0].avatar;assert.match(avatar,/^[a-f0-9]{40}$/)
 const response=await fetch(origin+'/portrait/'+avatar),png=Buffer.from(await response.arrayBuffer())
 assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'image/png');assert.equal(response.headers.get('cross-origin-resource-policy'),'same-origin');assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
 const chunks=[],idat=[];let offset=8
 while(offset<png.length){const size=png.readUInt32BE(offset),type=png.toString('ascii',offset+4,offset+8),bytes=png.subarray(offset+8,offset+8+size);chunks.push(type);if(type==='IHDR'){assert.equal(bytes.readUInt32BE(0),64);assert.equal(bytes.readUInt32BE(4),64);assert.equal(bytes[9],2)}if(type==='IDAT')idat.push(bytes);offset+=12+size}
 assert.deepEqual(chunks,['IHDR','IDAT','IEND']);const rows=inflateSync(Buffer.concat(idat)),rgb=Buffer.from(art,'base64');assert.equal(rows.length,64*193)
 for(let y=0;y<64;y++){assert.equal(rows[y*193],0);assert.deepEqual(rows.subarray(y*193+1,(y+1)*193),rgb.subarray(y*192,(y+1)*192))}
 assert.equal((await fetch(origin+'/portrait/'+'f'.repeat(40))).status,404)
 })
 await suite.test('snake setup, hidden hands, exact production, and turn changes have no tide bonus',async()=>{
 const t=await table(3),s=await setup(t);assert.equal(s.board.tiles.length,19);assert.equal(s.board.vertices.length,54);assert.equal(s.board.edges.length,72);assert.equal(s.board.ports.length,3);assert.equal(s.deck,undefined);assert.equal(s.setupOrder,undefined);assert.equal(s.developmentRemaining,25)
 const before=[]
 for(let i=0;i<3;i++){const v=await t.go(i,'sync');before.push(v.players[i].hand);assert.ok(v.players[i].devCards);for(let j=0;j<3;j++)if(i!==j){assert.equal(v.players[j].hand,undefined);assert.equal(v.players[j].devCards,undefined);assert.ok(Number.isInteger(v.players[j].resourceCount))}assert.equal(v.key,t.seats[i].key);assert.equal(v.i,i);if(i!==s.turn)assert.deepEqual(v.legal,{settlements:[],roads:[],cities:[]})}
 const total=s.board.tiles.find(tile=>tile.number&&tile.id!==s.board.robber&&tile.vertices.some(v=>s.board.vertices[v].owner!==null)).number
 const face1=Math.max(1,total-6),face2=total-face1;let rolls=[face1,face2];dice.roll=()=>rolls.shift()
 await t.go(1,'roll',{},/Wait for your turn/);const rolled=await t.go(0,'roll');assert.deepEqual(rolled.dice,[face1,face2]);assert.equal(rolled.phase,'action')
 for(let i=0;i<3;i++){const expected={...before[i]};for(const tile of s.board.tiles.filter(tile=>tile.number===total&&tile.id!==s.board.robber))for(const vertex of tile.vertices.map(id=>s.board.vertices[id]))if(vertex.owner===i)expected[tile.resource]+=vertex.building==='city'?2:1;assert.deepEqual((await t.go(i,'sync')).players[i].hand,expected,'only matching adjacent hexes produce cards')}
 await t.go(0,'roll',{},/Roll once/);const ended=await t.go(0,'end');assert.equal(ended.turn,1);assert.equal(ended.phase,'roll');assert.equal(ended.dice,null);await t.go(0,'end',{},/Wait for your turn/)
 const heldBefore=[];for(let i=0;i<3;i++)heldBefore.push((await t.go(i,'sync')).players[i].hand)
 dice.roll=()=>iDice++%2?4:3;let iDice=0
 let seven=await t.go(1,'roll');assert.deepEqual(seven.dice,[3,4])
 const discardCount=Object.values(seven.discards).reduce((a,b)=>a+b,0)
 for(const [seat,n] of Object.entries(seven.discards)){const hand=(await t.go(Number(seat),'sync')).players[seat].hand,drop={};let left=n;for(const [k,count] of Object.entries(hand)){drop[k]=Math.min(count,left);left-=drop[k]}seven=await t.go(Number(seat),'discard',{resources:drop})}
 assert.equal(seven.phase,'robber');const tile=seven.board.tiles.find(tile=>tile.id!==seven.board.robber),victim=tile.vertices.map(id=>seven.board.vertices[id].owner).find(i=>i!==null&&i!==1&&seven.players[i].resourceCount>0)
 const moved=await t.go(1,'robber',{tile:tile.id,victim});assert.equal(moved.phase,'action');assert.equal(moved.board.robber,tile.id)
 const totalBefore=heldBefore.reduce((n,h)=>n+Object.values(h).reduce((a,b)=>a+b,0),0)
 assert.equal(moved.players.reduce((n,p)=>n+p.resourceCount,0),totalBefore-discardCount,'a seven produces no cards, and robbery only transfers one')
 dice.roll=originalRoll
 })
 await suite.test('live snapshots, chat, stale actions, and reconnect preserve the private seat',async()=>{
 const t=await table(3);await setup(t);const live=await openLive(t.body(1))
 try{const initial=await live.next();assert.equal(initial.i,1);assert.equal(initial.key,t.seats[1].key);assert.ok(initial.players[1].hand);assert.equal(initial.players[0].hand,undefined)
 const changed=await t.go(0,'chat',{message:'Ready to trade!'}),update=await live.next();assert.equal(update.version,changed.version);assert.equal(update.chat.at(-1).text,'Ready to trade!');assert.equal(update.chat.at(-1).i,0)
 await t.go(0,'chat',{message:'Too fast'},/slow down/);await t.go(2,'chat',{message:'x'.repeat(161)},/160/);await t.go(0,'roll',{version:initial.version},/Board changed/)
 }finally{await live.close()}
 const reconnect=await openLive(t.body(1));try{const state=await reconnect.next();assert.equal(state.i,1);assert.equal(state.key,t.seats[1].key);assert.equal(state.chat.at(-1).text,'Ready to trade!');const sync=await t.go(1,'sync');assert.deepEqual(state.players[1].hand,sync.players[1].hand);assert.deepEqual(state.board,sync.board)}finally{await reconnect.close()}
 const invalid=await request('/live',{room:t.state.room,key:'wrong'});assert.equal(invalid.response.status,400);assert.match(invalid.data.error,/Invalid seat/)
 })
 await suite.test('live lobby seats follow guests through departure, transfer and removal',async()=>{
  const t=await table(4)
  await t.go(3,'chat',{message:'Still here'})
  const live=await openLive(t.body(3))
  try{
   assert.equal((await live.next()).i,3)
   await request('/game',{...t.body(1),op:'leave'})
   const moved=await live.next()
   assert.equal(moved.i,2)
   assert.equal(moved.players[moved.i].name,'Captain 3')
   assert.equal(moved.chat.at(-1).i,2)
   await t.go(0,'transferHost',{target:2})
   const host=await live.next()
   assert.equal(host.i,0)
   assert.equal(host.key,t.seats[3].key)
   assert.equal(host.chat.at(-1).i,0)
   await t.go(3,'transferHost',{target:1})
   assert.equal((await live.next()).i,1)
   await t.go(0,'kick',{target:1})
   assert.equal((await live.next()).disbanded,true)
   const remaining=await t.go(2,'sync')
   assert.deepEqual(remaining.players.map(p=>p.name),['Captain 0','Captain 2'])
  }finally{await live.close()}
 })
 await suite.test('leaving during a match preserves all board seats for reconnection',async()=>{
  const t=await table(3)
  await setup(t)
  const before=await t.go(1,'sync')
  const left=await request('/game',{...t.body(1),op:'leave'})
  assert.equal(left.data.resumable,true)
  const after=await t.go(1,'sync')
  assert.equal(after.i,1)
  assert.deepEqual(after.board,before.board)
  assert.equal((await t.go(2,'sync')).players[2].name,'Captain 2')
 })
 await suite.test('game assets and request boundaries are served correctly',async()=>{
 for(const [path,type] of [['/','text/html'],['/captain.js','text/javascript'],['/harbor.webp','image/webp'],['/worlds.webp','image/webp'],['/terrain.webp','image/webp']]){const response=await fetch(origin+path);assert.equal(response.status,200,path);assert.ok(response.headers.get('content-type').startsWith(type));assert.equal(response.headers.get('x-content-type-options'),'nosniff');assert.ok((await response.arrayBuffer()).byteLength>0)}
 if(fs.existsSync('terrain-catan.png')){const response=await fetch(origin+'/terrain-catan.png');assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'image/png')}
 assert.equal((await fetch(origin+'/server.js')).status,400);const malformed=await fetch(origin+'/game',{method:'POST',headers:{'Content-Type':'application/json'},body:'{'});assert.equal(malformed.status,400)
 const oversize=await request('/game',{op:'create',name:'Large',portrait:'x'.repeat(25000)});assert.equal(oversize.response.status,400);assert.match(oversize.data.error,/too large/)
 })
})


test('host can choose a Better Colony environment and opt in to Supply Relay',async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='http://127.0.0.1:'+server.address().port
 try{
 const t=await table(3);await t.go(0,'start',{environment:'constructor'},/Unknown environment/);await t.go(0,'start',{supplyRelay:'false'},/Invalid Supply Relay/);await t.go(1,'start',{environment:'space',supplyRelay:true},/Host only/);
 const s=await t.go(0,'start',{environment:'space',supplyRelay:true});assert.equal(s.environment,'space');assert.equal(s.supplyRelayEnabled,true);assert.equal(s.relayLabel,'Spaceport Bounties');assert.ok(Number.isInteger(s.litRelayPlayer));
 const guest=await t.go(1,'sync');assert.equal(guest.environment,s.environment);assert.equal(guest.litRelayPlayer,s.litRelayPlayer);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
})
