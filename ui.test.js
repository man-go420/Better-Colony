const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const {createGame,view}=require('./catan-engine')
const html=fs.readFileSync(require.resolve('./index.html'),'utf8')
function browser(){
 const nodes={};const node=id=>nodes[id]||(nodes[id]={value:'',style:{},textContent:'',innerHTML:'',hidden:false,insertAdjacentHTML(){},getContext(){return{}},focus(){},getBoundingClientRect(){return {width:800,height:600,left:0,top:0}}})
 const context={performance,document:{querySelectorAll(){return []},getElementById:node,querySelector:q=>node(q),body:{classList:{toggle(){},remove(){},add(){}}},activeElement:null},window:{setupCaptain(container,callback){callback('test-pixel-portrait')}},location:{hash:''},localStorage:{getItem(){return null}},matchMedia(){return{matches:true}},setInterval(){},setTimeout(){},clearTimeout(){},requestAnimationFrame(){},addEventListener(){},innerWidth:1000,innerHeight:800,Image:class{},console}
 vm.createContext(context);vm.runInContext(html.slice(html.indexOf('<script>')+8,html.lastIndexOf('</script>')),context)
 return {context,nodes,render(snapshot,extra=''){context.snapshot=snapshot;vm.runInContext('s=snapshot;'+extra+';render()',context);return nodes.main.innerHTML}}
}
function snapshot(count=3,seat=0){return {...view(createGame(Array.from({length:count},(_,i)=>'Captain '+i)),seat),room:'test-room',key:'test-key',i:seat,version:1,started:true,scene:0,chat:[],events:[]}}
function inlineHandlers(markup){return [...markup.matchAll(/\s(?:onclick|onchange|onkeydown|onsubmit)="([^"]*)"/g)].map(m=>m[1].replaceAll('&quot;','"').replaceAll('&amp;','&').replaceAll('&lt;','<').replaceAll('&gt;','>'))}
test('standard board and every gameplay phase render with valid inline actions',()=>{
 const b=browser(),s=snapshot()
 for(const phase of ['setupSettlement','setupRoad','roll','action','discard','robber','freeRoads','finished']){
 s.phase=phase;s.discards={0:2};s.players[0].devCards=[{type:'invention',boughtTurn:0}]
 const output=b.render(s,"desk=true;cardsOpen=true;selected={kind:'tile',id:0}")
 assert.match(output,/Better Colony board/);assert.match(output,/Timber/);assert.match(output,/Fiber/);assert.match(output,/Rock/)
 assert.doesNotMatch(output,/Tide ·|builds remaining|Beacon/)
 for(const handler of inlineHandlers(output))assert.doesNotThrow(()=>new Function('event',handler),handler)
 }
})
test('expanded six seat lobby, player colors and partner trade restrictions render',()=>{
 const b=browser(),base=snapshot();base.players=Array.from({length:6},(_,i)=>({...base.players[0],name:'Captain '+i}));base.started=false
 let out=b.render(base);assert.match(out,/3–6 players/);assert.match(out,/Captain 5/);assert.doesNotMatch(out,/--c:undefined/)
 base.started=true;base.phase='action';base.paired=true;base.partnerTurn=true;base.mainPlayer=3;base.turn=0
 out=b.render(base,'desk=true');assert.match(out,/Partner action · Bank trades only/);assert.match(out,/Player trades resume/);assert.doesNotMatch(out,/Offer \/ counteroffer/);assert.match(out,/style="display:none"><summary>Offer to players/)
 base.i=1;out=b.render(base,'desk=false');assert.doesNotMatch(out,/Offer \/ counteroffer/)
})
test('SVG viewport encloses every intersection with room for coastline ports',()=>{
 const b=browser(),s=snapshot(),output=b.render(s)
 const box=output.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number)
 for(const v of s.board.vertices){const x=350+v.x*34,y=310+v.y*19.63;assert.ok(x>=box[0]+55&&x<=box[0]+box[2]-55);assert.ok(y>=box[1]+55&&y<=box[1]+box[3]-55)}
})
test('point betting can be reopened without covering the board and a partner knight prompts robbery',()=>{
 const b=browser(),g=snapshot()
 Object.assign(g,{phase:'action',turn:0,partnerTurn:true,crapsPoint:6})
 g.options.crapsPassLine=true
 let html=b.render(g)
 assert.match(html,/Bet on 6/)
 assert.doesNotMatch(html,/Place 1-card Bet/)
 html=b.render(g,'pointOpen=true')
 assert.match(html,/Place 1-card Bet/)
 for(const handler of inlineHandlers(html))assert.doesNotThrow(()=>new Function('event',handler),handler)
 g.phase='robber'
 html=b.render(g,'pointOpen=false')
 assert.match(html,/Move the robber/)
 assert.doesNotMatch(html,/Bank trades only/)
})
test('tab-specific seats and explicit resume keep invitations separate from reconnects',()=>{
 const b=browser(),stored=new Map([['seat:room','host']]),tab=new Map()
 const storage=m=>({getItem:k=>m.get(k),removeItem:k=>m.delete(k)})
 b.context.sessionStorage=storage(tab);b.context.localStorage=storage(stored)
 assert.equal(b.context.savedSeat('room'),undefined)
 tab.set('seat:room','guest')
 assert.equal(b.context.savedSeat('room'),'guest')
 vm.runInContext("s={room:'room',key:'guest'};forgetSeat()",b.context)
 assert.equal(tab.size,0)
 assert.equal(stored.get('seat:room'),'host')
})

test('only hosts can manage bots, and bot controls submit valid actions',()=>{
 const b=browser(),s={...snapshot(),started:false,maxPlayers:4,rules:{},rawRules:{}}
 Object.assign(s.players[1],{isBot:true,difficulty:'expert',ready:true})
 const host=b.render(s)
 for(const label of ['+ Add Bot','Fill with Bots','removeBot','setBotDifficulty','value="expert" selected'])assert.ok(host.includes(label),label)
 for(const handler of inlineHandlers(host))assert.doesNotThrow(()=>new Function('event',handler),handler)
 const guest=b.render({...s,i:2})
 assert.match(guest,/EXPERT/)
 assert.doesNotMatch(guest,/addBot|fillBots|removeBot|setBotDifficulty/)
})
