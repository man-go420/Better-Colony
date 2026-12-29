const http=require('node:http'), {randomBytes,randomInt}=require('node:crypto')
const uid=()=>randomBytes(20).toString('hex'),rooms=new Map()
const check=(ok,msg='Illegal move')=>{if(!ok)throw Error(msg)}
const near=(a,b)=>Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y),Math.abs(a.x+a.y-b.x-b.y))===1
function board(){
 let tiles=[]
 for(let x=-3;x<=3;x++)for(let y=-3;y<=3;y++)if(Math.abs(x+y)<=3)
 tiles.push({x,y,k:randomInt(4),die:randomInt(1,7),owner:-1,level:0})
 return tiles
}
function score(s){
 let lengths=s.players.map((p,i)=>{
 let edges=s.tiles.filter(t=>t.owner===i&&t.parent!=null)
 // Each claim attaches via one road, so the network is a tree.
 function walk(a,prev){
 let next=edges.flatMap(t=>t===a?[s.tiles[t.parent]]:s.tiles[t.parent]===a?[t]:[])
 return Math.max(0,...next.filter(t=>t!==prev).map(t=>1+walk(t,a)))
 }
 return Math.max(...s.tiles.filter(t=>t.owner===i).map(t=>walk(t)))
 })
 let best=Math.max(...lengths)
 s.players.forEach((p,i)=>{
 p.route=lengths[i]
 p.bonus=s.rules.route&&best>=4&&p.route===best&&lengths.filter(n=>n===best).length===1?2:0
 p.points=p.bonus+s.tiles.reduce((n,t)=>n+(t.owner===i?t.level+Number(!!t.light):0),0)
 })
 s.winner=s.players.findIndex(p=>p.points>=s.rules.goal)
}
function action(s,i,{op,rules,id,a,b,version,give=1,want=1,target=-1}){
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
 s.started=true
 const ports=[[3,0],[0,3],[-3,3],[-3,0],[0,-3],[3,-3]]
 s.players.forEach((q,j)=>{
 q.hand=Array(4).fill(r.stock)
 let [x,y]=ports[Math.floor(j*6/s.players.length)]
 Object.assign(s.tiles.find(u=>u.x===x&&u.y===y),{owner:j,level:1})
 })
 return score(s)
 }
 check(s.winner<0&&version===s.version,'Board changed. Try again.')
 const receipt=(from,to,a,b,give,want)=>{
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
 s.roll=randomInt(1,7)
 for(let u of s.tiles)if(u.level&&u.die===s.roll)s.players[u.owner].hand[u.k]+=u.level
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
 if(op==='build'){
 check(t.owner===-1)
 const parent=s.tiles.findIndex(u=>u.owner===i&&near(u,t))
 if(parent<0)check(p.hand[1]>=2,'Overseas claim needs two grain')
 pay([1,parent<0?2:1,0,0]);Object.assign(t,{parent:parent<0?null:parent,owner:i,level:1})
 }else{
 check(t.owner===i)
 if(op==='city'){check(t.level===1);pay([0,0,2,1]);t.level=2}
 else {check(op==='light'&&r.lights&&!t.light);pay([1,0,1,2]);t.light=true}
 }
 s.offer=null;s.moves--;score(s)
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
 key=uid();i=keys.push(key)-1;s.players.push({name})
 }else{
 check(i>=0,'Invalid seat')
 if(op!=='sync')action(s,i,d)
 }
 game.time=Date.now()
 if(op!=='sync')s.version++
 return {...s,i,key,players:s.players.map((p,j)=>i===j?p:{...p,hand:undefined})}
}
setInterval(()=>{for(let [k,v] of rooms)if(!v.time||Date.now()-v.time>86400000)rooms.delete(k)},60000).unref()
const server=http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 if(req.method==='GET'&&['/harbor.webp','/worlds.webp'].includes(req.url)){
 res.setHeader('Content-Type','image/webp')
 res.setHeader('Cache-Control','public,max-age=3600')
 return require('node:fs').createReadStream(__dirname+req.url).on('error',()=>res.end()).pipe(res)
 }
 if(req.method==='GET'&&req.url==='/'){
 res.setHeader('Content-Type','text/html;charset=utf-8')
 return res.end(require('node:fs').readFileSync(__dirname+'/index.html'))
 }
 res.setHeader('Content-Type','application/json')
 try{
 check(req.method==='POST'&&req.url==='/game'&&req.headers['content-type']==='application/json')
 let body=''
 for await(const part of req){body+=part;check(body.length<4096)}
 res.end(JSON.stringify(play(JSON.parse(body))))
 }catch(e){res.statusCode=400;res.end(JSON.stringify({error:e.message}))}
})
if(require.main===module)server.listen(process.env.PORT||3030,process.env.HOST||'127.0.0.1')
module.exports={server,play}
