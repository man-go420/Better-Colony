'use strict'
const http=require('node:http'),fs=require('node:fs'),path=require('node:path')
const {randomBytes}=require('node:crypto')
const engine=require('./catan-engine')
const rooms=new Map(),uid=()=>randomBytes(20).toString('hex')
const check=(ok,message='Illegal request')=>{if(!ok)throw Error(message)}
function portraitPng(data){
 check(typeof data==='string'&&data.length===16384&&/^[a-zA-Z0-9+/]+$/.test(data),'Choose a pixel captain')
 const {deflateSync,crc32}=require('node:zlib'),raw=Buffer.from(data,'base64'),rows=Buffer.alloc(64*193)
 for(let y=0;y<64;y++)raw.copy(rows,y*193+1,y*192,(y+1)*192)
 const word=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
 const chunk=(tag,b)=>{const bytes=Buffer.concat([Buffer.from(tag),b]);return Buffer.concat([word(b.length),bytes,word(crc32(bytes))])}
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([word(64),word(64),Buffer.from([8,2,0,0,0])])),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))])
}
function snapshot(game,i,key){
 const state=game.state?engine.view(game.state,i):{players:game.players,turn:0,winner:null}
 if(game.state)state.players=state.players.map((p,j)=>({...p,avatar:game.players[j].avatar,deals:p.trades||0}))
 return {...state,room:game.room,key,i,version:game.version,started:!!game.state,scene:game.scene,chat:game.chat,events:[...(game.state?.log||[]).slice(-25).reverse(),...game.events].slice(0,30)}
}
function play(d){
 check(d&&typeof d==='object'&&!Array.isArray(d),'Invalid request')
 let {room,key,name,op}=d,game=rooms.get(room),i=game?.keys.indexOf(key)
 if(op==='create'||op==='join'){
 check(typeof name==='string'&&/^[a-zA-Z0-9 _-]{1,18}$/.test(name)&&name.trim(),'Choose a name using letters and numbers')
 name=name.trim();const png=portraitPng(d.portrait)
 if(op==='create'){
 if(process.env.TABLE_HOST)check(d.hostKey===process.env.TABLE_HOST,'Open the private host link')
 check(rooms.size<500,'Too many tables')
 game={room:uid(),keys:[],players:[],art:new Map(),scene:0,version:0,chat:[],events:[],time:Date.now()}
 }else check(game&&!game.state&&game.players.length<6,'Room full, unavailable or already started')
 check(!game.players.some(p=>p.name.toLowerCase()===name.toLowerCase()),'Choose a unique name')
 const avatar=uid();game.art.set(avatar,png);key=uid();i=game.keys.push(key)-1;game.players.push({name,avatar})
 if(op==='create')rooms.set(game.room,game)
 game.events.unshift(name+(op==='create'?' opened the table':' joined'))
 }else{
 check(game,'Room unavailable');check(i>=0,'Invalid seat')
 if(op==='sync'){game.time=Date.now();return snapshot(game,i,key)}
 if(op==='chat'){
 check(typeof d.message==='string'&&d.message.trim()&&d.message.length<=160,'Enter up to 160 characters')
 game.sent??={};check(Date.now()-(game.sent[i]||0)>750,'Please slow down');game.sent[i]=Date.now()
 game.chat.push({i,text:d.message.trim(),n:(game.chat.at(-1)?.n||0)+1});game.chat=game.chat.slice(-40)
 }else{
 check(d.version===game.version,'Board changed. Try again.')
 if(op==='scene'){check(i===0&&!game.state,'Host only, before the game');check(Number.isInteger(d.scene)&&d.scene>=0&&d.scene<6,'Unknown world');game.scene=d.scene}
 else if(op==='start'){check(i===0&&!game.state,'Host only');check(d.environment===undefined||Object.hasOwn(engine.MAP_ENVIRONMENTS,d.environment),'Unknown environment');check(d.supplyRelay===undefined||typeof d.supplyRelay==='boolean','Invalid Supply Relay setting');game.state=engine.createGame(game.players.map(p=>p.name),{environment:d.environment,supplyRelay:d.supplyRelay})}
 else {check(game.state,'Start the game first');engine.act(game.state,i,d)}
 }
 }
 game.version++;game.time=Date.now()
 for(const send of game.listeners||[])send()
 return snapshot(game,i,key)
}
setInterval(()=>{for(const [key,g] of rooms)if(Date.now()-g.time>86400000)rooms.delete(key)},60000).unref()
const assets={'/captain.js':'text/javascript;charset=utf-8','/harbor.webp':'image/webp','/worlds.webp':'image/webp','/terrain.webp':'image/webp','/terrain-catan.png':'image/png'}
const server=http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff')
 if(req.method==='GET'&&(req.url==='/'||assets[req.url])){
 const file=path.join(__dirname,req.url==='/'?'index.html':req.url.slice(1))
 if(!fs.existsSync(file)){res.statusCode=404;return res.end('Not found')}
 res.setHeader('Content-Type',req.url==='/'?'text/html;charset=utf-8':assets[req.url]);return fs.createReadStream(file).pipe(res)
 }
 if(req.method==='GET'&&/^\/portrait\/[a-f0-9]{40}$/.test(req.url)){
 for(const g of rooms.values()){const image=g.art.get(req.url.slice(10));if(image){res.setHeader('Content-Type','image/png');res.setHeader('Cross-Origin-Resource-Policy','same-origin');return res.end(image)}}
 res.statusCode=404;return res.end()
 }
 res.setHeader('Content-Type','application/json')
 try{
 check(req.method==='POST'&&['/game','/live'].includes(req.url)&&req.headers['content-type']==='application/json','Unknown endpoint')
 let body='';for await(const part of req){body+=part;check(body.length<24000,'Request too large')}
 const d=JSON.parse(body)
 if(req.url==='/live'){
 const game=rooms.get(d.room),i=game?.keys.indexOf(d.key);check(game&&i>=0,'Invalid seat')
 game.listeners??=new Set();check(game.listeners.size<30,'Too many open tabs')
 res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-store, no-transform','X-Accel-Buffering':'no'})
 const send=()=>{if(res.writableLength>262144)return res.destroy();res.write(JSON.stringify(snapshot(game,i,d.key))+'\n')}
 game.listeners.add(send);const timer=setInterval(()=>{if(!rooms.has(d.room))res.end();else res.write('\n')},15000)
 res.on('close',()=>{clearInterval(timer);game.listeners.delete(send)});send();return
 }
 res.end(JSON.stringify(play(d)))
 }catch(e){res.statusCode=400;res.end(JSON.stringify({error:e.message}))}
})
if(require.main===module)server.listen(process.env.PORT||3030,process.env.HOST||'127.0.0.1')
module.exports={server,play,dice:engine.dice}
