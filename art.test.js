const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const {createGame,view}=require('./catan-engine')
const html=fs.readFileSync(require.resolve('./index.html'),'utf8')
function browser(){
 const nodes={};const node=id=>nodes[id]||(nodes[id]={value:'',style:{},textContent:'',innerHTML:'',hidden:false,insertAdjacentHTML(){},getContext(){return{}},focus(){},getBoundingClientRect(){return {width:800,height:600,left:0,top:0}}})
 const context={performance,document:{querySelectorAll(){return []},getElementById:node,querySelector:q=>node(q),body:{classList:{toggle(){},remove(){},add(){}}},activeElement:null},window:{setupCaptain(container,callback){callback('test-pixel-portrait')}},location:{hash:''},localStorage:{getItem(){return null}},matchMedia(){return{matches:true}},setInterval(){},setTimeout(){},clearTimeout(){},requestAnimationFrame(){},addEventListener(){},innerWidth:1000,innerHeight:800,Image:class{naturalWidth=1000;set src(v){this.url=v;if(v.includes("world_"))this.onload()}get src(){return this.url}},console}
 vm.createContext(context);vm.runInContext(html.slice(html.indexOf('<script>')+8,html.lastIndexOf('</script>')),context)
 return {context,nodes,render(snapshot,extra=''){context.snapshot=snapshot;vm.runInContext('s=snapshot;'+extra+';render()',context);return nodes.main.innerHTML}}
}
function snapshot(count=3,seat=0){return {...view(createGame(Array.from({length:count},(_,i)=>'Captain '+i)),seat),room:'test-room',key:'test-key',i:seat,version:1,started:true,scene:0,chat:[],events:[]}}
function inlineHandlers(markup){return [...markup.matchAll(/\s(?:onclick|onchange|onkeydown|onsubmit)="([^"]*)"/g)].map(m=>m[1].replaceAll('&quot;','"').replaceAll('&amp;','&').replaceAll('&lt;','<').replaceAll('&gt;','>'))}
test('terrain, world and lobby choices use the matching art',()=>{
 const b=browser(),v=snapshot(),art=vm.runInContext('artwork',b.context)
 for(const [id,path] of Object.entries(art.terrain)){
  v.environment=id
  assert.ok(b.render(v).includes('href="'+path+'"'))
 }
 for(const [id,path] of Object.entries(art.world)){
  v.scene=Number(id)
  b.render(v)
  assert.ok(b.nodes.sea.style.background.includes(path))
 }
 v.started=false
 for(const [id,path] of Object.entries(art.style)){v.boardStyle=id;assert.ok(b.render(v).includes(path))}
 for(const [id,path] of Object.entries(art.dice)){v.players[0].diceColor=id;assert.ok(b.render(v).includes(path))}
})
test('blackjack art preserves ranks and hidden cards',()=>{
 const b=browser(),v=snapshot()
 v.bj={player:0,dealerCards:[{r:'A',s:'♠'},{r:'?',s:'?'}],playerHands:[[{r:'10',s:'♥'}]],handIdx:0,status:'playing'}
 const out=b.render(v)
 assert.match(out,/cards-sheet.png/)
 assert.match(out,/Face down/)
 assert.match(out,/10♥/)
 assert.match(out,/blackjack-vfx-sheet.png/)
 assert.doesNotMatch(out,/harbor-pier.png/)
})
test('optional rules, casino controls and paired teams render their sprites',()=>{
 const b=browser(),v=snapshot(4)
 v.started=false
 assert.match(b.render(v),/rule-tokens-sheet.png/)
 v.started=true
 v.turn=0
 v.phase='action'
 v.options={highLow:true,diceDuel:true,pairedAlliances:true}
 v.players.forEach((p,i)=>p.team=i<2?'crimson':'teal')
 const out=b.render(v,'desk=true;casinoOpen=true')
 assert.ok(out.includes('casino-icons-sheet.png'))
 assert.ok(out.includes('team-frames-sheet.png'))
 for(const h of inlineHandlers(out))new Function('event',h)
})
