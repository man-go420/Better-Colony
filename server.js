const http=require('node:http'), {randomBytes,randomInt}=require('node:crypto')
const uid=()=>randomBytes(20).toString('hex'),rooms=new Map()
const check=(ok,msg='Illegal move')=>{if(!ok)throw Error(msg)}
const near=(a,b)=>Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y),Math.abs(a.x+a.y-b.x-b.y))===1
function shuffle(xs){
 for(let i=xs.length-1;i>0;i--){
  const j=randomInt(i+1)
  ;[xs[i],xs[j]]=[xs[j],xs[i]]
 }
 return xs
}
function board(radius=2){
 const tiles=[]
 for(let x=-radius;x<=radius;x++)for(let y=-radius;y<=radius;y++)if(Math.abs(x+y)<=radius)
  tiles.push({x,y,k:-1,die:null,owner:-1,level:0})
 const desert=shuffle(tiles.filter(({x,y})=>Math.abs(x)<radius&&Math.abs(y)<radius&&Math.abs(x+y)<radius))[0]
 const land=tiles.filter(t=>t!==desert)
 const kinds=shuffle([0,1,2,3])
 const resources=shuffle(land.map((_,i)=>kinds[i%4]))
 const numbers=shuffle(Array(radius===2?1:2).fill([2,3,3,4,4,5,5,9,9,10,10,11,11,12]).flat())
 const red=shuffle(Array(radius===2?1:2).fill([6,6,8,8]).flat())
 const hot=[]
 // A single color class in a three-coloring of the hex grid is independent.
 const groups=[0,1,2].map(n=>land.filter(t=>(t.x-t.y+12)%3===n))
 for(const t of shuffle([...land]))if(hot.length<red.length&&!hot.some(u=>near(t,u)))hot.push(t)
 if(hot.length<red.length)hot.splice(0,hot.length,...shuffle(shuffle(groups)[0]).slice(0,red.length))
 for(const t of land){
  t.k=resources.pop()
  t.die=hot.includes(t)?red.pop():numbers.pop()
 }
 return tiles
}
const sum=arr=>arr.reduce((a,b)=>a+b,0)
const dice={roll:()=>randomInt(1,7)}

function score(s){
 let lengths=s.players.map((p,i)=>{
 let edges=s.tiles.filter(t=>(t.owner===i||t.road===i)&&t.parent!=null)
 // Each claim attaches via one road, so the network is a tree.
 function walk(a,prev){
 let next=edges.flatMap(t=>t===a?[s.tiles[t.parent]]:s.tiles[t.parent]===a?[t]:[])
 return Math.max(0,...next.filter(t=>t!==prev).map(t=>1+walk(t,a)))
 }
 return Math.max(...s.tiles.filter(t=>t.owner===i||t.road===i).map(t=>walk(t)))
 })
 let best=Math.max(...lengths)
 s.players.forEach((p,i)=>{
 p.route=lengths[i]
 p.bonus=s.rules.route&&best>=4&&p.route===best&&lengths.filter(n=>n===best).length===1?2:0
 p.cities=s.tiles.filter(t=>t.owner===i&&t.level===2).length
 p.points=p.bonus+s.tiles.reduce((n,t)=>n+(t.owner===i?t.level+Number(!!t.light):0),0)
 })
 s.winner=s.players.findIndex(p=>p.points>=s.rules.goal)
}
function action(s,i,{op,rules,id,a,b,version,give=1,want=1,target=-1,drop}){
 const p=s.players[i],t=s.tiles[id],r=s.rules
 if(!s.started){
 check(i===0,'Host only')
 if(op==='rules'){
 check([8,10,12,15].includes(rules.goal)&&[1,2,3].includes(rules.stock)&&[2,3,4].includes(rules.rate))
 for(const k of ['route','trade','lights'])check(typeof rules[k]==='boolean')
 check(Number.isInteger(rules.scene)&&rules.scene>=0&&rules.scene<6)
 s.rules={scene:rules.scene,goal:rules.goal,stock:rules.stock,rate:rules.rate,route:rules.route,trade:rules.trade,lights:rules.lights}
 return
 }
 check(op==='start'&&s.players.length>=2,'Need at least two players')
 const size=s.players.length>4?3:2
 s.tiles=board(size)
 s.robber=s.tiles.findIndex(t=>t.k<0)
 s.started=true
 const ports=[[3,0],[0,3],[-3,3],[-3,0],[0,-3],[3,-3]]
 s.players.forEach((q,j)=>{
 q.hand=Array(4).fill(r.stock)
 let [x,y]=ports[Math.floor(j*6/s.players.length)].map(n=>n*size/3)
 Object.assign(s.tiles.find(u=>u.x===x&&u.y===y),{owner:j,level:1})
 })
 return score(s)
 }
 check(s.winner<0&&version===s.version,'Board changed. Try again.')
 if(s.pending){
  if(op==='discard'){
   const n=s.pending[i]
   check(n&&Array.isArray(drop)&&drop.length===4&&drop.every((v,j)=>Number.isSafeInteger(v)&&v>=0&&v<=p.hand[j])&&sum(drop)===n,'Choose exactly your required discard')
   drop.forEach((v,j)=>p.hand[j]-=v)
   s.pending[i]=0
   return
  }
  check(!s.pending.some(Boolean)&&op==='raid'&&i===s.turn,'Resolve the seven first')
  check(Number.isInteger(id)&&t&&id!==s.robber,'Move to a different tile')
  const victim=s.players[t.owner]
  if(victim&&victim!==p&&sum(victim.hand)){
   let n=randomInt(sum(victim.hand))
   const j=victim.hand.findIndex(v=>(n-=v)<0)
   victim.hand[j]--;p.hand[j]++
  }
  s.robber=id
  s.pending=null
  return
 }

 const receipt=(from,to,a,b,give,want)=>{
  if(to>=0){s.players[from].deals++;s.players[to].deals++}
  s.trades=[{from,to,a,b,give,want},...(s.trades||[])].slice(0,5)
 }
 if(op==='cancel'){
  check(i===s.turn&&s.offer,'No open offer')
  s.offer=null
  return
 }
 if(op==='accept'||op==='pass'){
  const o=s.offer
  check(o&&i!==s.turn&&(o.target===-1||o.target===i)&&!o.passed.includes(i),'Offer unavailable')
  if(op==='pass'){
   o.passed.push(i)
   if(o.target!==-1||o.passed.length===s.players.length-1)s.offer=null
   return
  }
  const q=s.players[s.turn]
  check(q.hand[o.a]>=o.give&&p.hand[o.b]>=o.want,'Insufficient supplies')
  q.hand[o.a]-=o.give
  p.hand[o.a]+=o.give
  q.hand[o.b]+=o.want
  p.hand[o.b]-=o.want
  receipt(s.turn,i,o.a,o.b,o.give,o.want)
  s.offer=null
  return
 }
 check(i===s.turn,'Wait for your turn')
 if(op==='roll'){
 check(!s.roll)
 s.throwId=randomInt(1,2147483647)
 s.dice=[dice.roll(),dice.roll()]
 s.roll=sum(s.dice)
 if(s.roll===7){
  s.pending=s.players.map(u=>sum(u.hand)>7?Math.floor(sum(u.hand)/2):0)
  return
 }
 for(let u of s.tiles)if(u!==s.tiles[s.robber]&&u.level&&u.die===s.roll)s.players[u.owner].hand[u.k]+=u.level
 p.hand[s.tide]++
 return
 }
 check(s.roll)
 if(op==='end'){
 s.turn=(s.turn+1)%s.players.length
 if(!s.turn)s.tide=(s.tide+1)%4
 s.roll=0;s.offer=null;s.moves=2
 return
 }
 if(op==='offer'||op==='bank'){
 check([a,b].every(n=>[0,1,2,3].includes(n))&&a!==b)
 if(op==='offer'){
  check(r.trade&&!s.offer,'Cancel the current offer first')
  check([give,want].every(n=>Number.isInteger(n)&&n>=1&&n<=9),'Choose 1–9 units')
  check(Number.isInteger(target)&&target>=-1&&target<s.players.length&&target!==i)
  check(p.hand[a]>=give,'Insufficient supplies')
  s.offer={a,b,give,want,target,passed:[]}
  return
 }
 check(p.hand[a]>=r.rate,'Insufficient supplies')
 receipt(s.turn,-1,a,b,r.rate,1)
 p.hand[a]-=r.rate;p.hand[b]++;s.offer=null;return
 }
 check(Number.isInteger(id)&&t&&s.moves)
 function pay(cost){
 check(cost.every((n,j)=>p.hand[j]>=n),'Insufficient supplies')
 cost.forEach((n,j)=>p.hand[j]-=n)
 }
 if(op==='road'){
  check(t.owner===-1&&t.k>=0&&t.road==null,'Road requires a free island')
  const parent=s.tiles.findIndex(u=>(u.owner===i||u.road===i)&&near(u,t))
  check(parent>=0,'Extend an existing route')
  pay([1,0,0,0])
  Object.assign(t,{parent,road:i})
 }else if(op==='build'){
 check(t.owner===-1&&t.k>=0,'Choose productive terrain')
 check(t.road==null||t.road===i,'Another captain has a road here')
 const parent=t.road===i?t.parent:s.tiles.findIndex(u=>(u.owner===i||u.road===i)&&near(u,t))
 if(parent<0)check(p.hand[1]>=2,'Overseas claim needs two grain')
 pay([t.road===i?0:1,parent<0?2:1,0,0]);Object.assign(t,{parent:parent<0?null:parent,owner:i,level:1})
 }else{
 check(t.owner===i)
 if(op==='city'){check(t.level===1);pay([0,0,2,1]);t.level=2}
 else {check(op==='light'&&r.lights&&!t.light);pay([1,0,1,2]);t.light=true}
 }
 s.offer=null;s.moves--;score(s)
}
// Accept only fixed-size RGB pixels. Never serve an uploaded file or its metadata.
function portraitPng(data){
 check(typeof data==='string'&&data.length===16384&&/^[a-zA-Z0-9+/]+$/.test(data),'A 64 x 64 pixel portrait is required')
 const {deflateSync,crc32}=require('node:zlib')
 const raw=Buffer.from(data,'base64'),rows=Buffer.alloc(64*193)
 for(let y=0;y<64;y++)raw.copy(rows,y*193+1,y*192,(y+1)*192)
 function word(n){const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
 function chunk(tag,b){
  const bytes=Buffer.concat([Buffer.from(tag),b])
  return Buffer.concat([word(b.length),bytes,word(crc32(bytes))])
 }
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([word(64),word(64),Buffer.from([8,2,0,0,0])])),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))])
}
function view(s,i,key){
 return {...s,i,key,players:s.players.map((p,j)=>i===j?p:{...p,hand:undefined})}
}
function play(d){
 let {room,key,name,op}=d
 if(op==='create'){
 if(process.env.TABLE_HOST)check(d.hostKey===process.env.TABLE_HOST,'Open the host link or use a friend invite')
 check(typeof name==='string'&&/^[a-zA-Z0-9 _-]{1,18}$/.test(name)&&name.trim(),'Enter a name')
 check(rooms.size<500)
 room=uid()
 rooms.set(room,{keys:[],state:{room,players:[],tiles:board(),turn:0,tide:0,moves:2,version:0,winner:-1,rules:{scene:0,goal:10,stock:2,rate:3,trade:true,route:true,lights:true}}})
 }
 let game=rooms.get(room)
 check(game,'Room unavailable')
 let {keys,state:s}=game,i=keys.indexOf(key)
 if(op==='create'||op==='join'){
 check(!s.started&&keys.length<6,'Room full or already playing')
 check(typeof name==='string'&&/^[a-zA-Z0-9 _-]{1,18}$/.test(name)&&name.trim()&&!s.players.some(p=>p.name===name),'Use a unique name with letters or numbers')
 const avatar=op==='join'||d.portrait!=null?uid():null
 if(avatar){
  game.art??=new Map()
  game.art.set(avatar,portraitPng(d.portrait))
 }
 key=uid();i=keys.push(key)-1;s.players.push({name,avatar,deals:0})
 }else{
 check(i>=0,'Invalid seat')
 if(op==='chat'){
  check(typeof d.message==='string'&&d.message.trim()&&d.message.length<=160,'Enter up to 160 characters')
  game.sent??={}
  check(Date.now()-(game.sent[i]||0)>750,'Please slow down')
  game.sent[i]=Date.now()
  s.chat=[...(s.chat||[]),{i,text:d.message.trim(),n:(s.chat?.at(-1)?.n||0)+1}].slice(-40)
 }else if(op!=='sync')action(s,i,d)
 }
 game.time=Date.now()
 if(op!=='sync'&&op!=='chat'){
  s.version++
  const items=['timber','grain','stone','pearls']
  const trade=s.trades?.[0]
  const event={create:'opened the table',join:'joined',start:'started the match',discard:'discarded supplies',raid:'moved the robber',roll:s.roll===7?'rolled 7 · no production':'rolled '+s.roll+' · tide grants '+items[s.tide],end:'ended their turn',road:'laid a road',build:'founded a settlement',city:'raised a city',light:'lit a beacon',offer:'proposed a trade',pass:'passed',cancel:'withdrew the offer',bank:'traded with the bank',accept:'accepted a trade'}[op]
  if(event){
   const detail=['bank','accept'].includes(op)?' · '+trade.give+' '+items[trade.a]+' ⇄ '+trade.want+' '+items[trade.b]:''
   s.events=[{i,text:event+detail},...(s.events||[])].slice(0,30)
  }
 }
 if(op!=='sync')for(const send of game.listeners||[])send()
 return view(s,i,key)
}
setInterval(()=>{for(let [k,v] of rooms)if(!v.time||Date.now()-v.time>86400000)rooms.delete(k)},60000).unref()
const server=http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 if(req.method==='GET'&&['/harbor.webp','/worlds.webp','/terrain.webp'].includes(req.url)){
 res.setHeader('Content-Type','image/webp')
 res.setHeader('Cache-Control','public,max-age=3600')
 return require('node:fs').createReadStream(__dirname+req.url).on('error',()=>res.end()).pipe(res)
 }
 if(req.method==='GET'&&/^\/portrait\/[a-f0-9]{40}$/.test(req.url)){
  for(const g of rooms.values()){
   const image=g.art?.get(req.url.slice(10))
   if(image){
    res.setHeader('Content-Type','image/png')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    return res.end(image)
   }
  }
  res.statusCode=404;return res.end()
 }
 if(req.method==='GET'&&req.url==='/'){
 res.setHeader('Content-Type','text/html;charset=utf-8')
 return res.end(require('node:fs').readFileSync(__dirname+'/index.html'))
 }
 res.setHeader('Content-Type','application/json')
 try{
 check(req.method==='POST'&&['/game','/live'].includes(req.url)&&req.headers['content-type']==='application/json')
 let body=''
 for await(const part of req){body+=part;check(body.length<19000)}
 const d=JSON.parse(body)
 if(req.url==='/live'){
  const game=rooms.get(d.room)
  const i=game?.keys.indexOf(d.key)
  check(i>=0,'Invalid seat')
  game.listeners??=new Set()
  check(game.listeners.size<40,'Too many open tabs')
  res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-store, no-transform','X-Accel-Buffering':'no'})
  function send(){
   if(res.writableLength>262144)return res.destroy()
   res.write(JSON.stringify(view(game.state,i,d.key))+'\n')
  }
  game.listeners.add(send)
  const timer=setInterval(()=>{if(!rooms.has(d.room))res.end();else res.write('\n')},15000)
  res.on('close',()=>{clearInterval(timer);game.listeners.delete(send)})
  send()
  return
 }
 res.end(JSON.stringify(play(d)))
 }catch(e){res.statusCode=400;res.end(JSON.stringify({error:e.message}))}
})
if(require.main===module)server.listen(process.env.PORT||3030,process.env.HOST||'127.0.0.1')
module.exports={server,play,dice,board}