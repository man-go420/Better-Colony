const test=require('node:test'), assert=require('node:assert/strict')
const {server}=require('./server')
test('six seats, scenes, host locks, hidden hands, stale trades and victory',async t=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 t.after(()=>server.close())
 let room,version
 const keys=[]
 async function go(i,op,fields={},reject=false){
 const res=await fetch('http://127.0.0.1:'+server.address().port+'/game',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,name:'P'+i,room,key:keys[i],version,...fields})})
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
 if(h[0]&&h[1]>=2)s=await go(0,'build',{id:s.tiles.findIndex(t=>t.owner<0)})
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
 play({room:state().room,op:'join',name:'Guest'})
 await ctx.act('sync')
 await ctx.act('start')
 await ctx.act('roll')
 assert.match(el('main').innerHTML,/End turn/)
 assert.equal(el('main').innerHTML.match(/class="tile"/g).length,37)
})

test('host secret and targeted multi-unit exchange',()=>{
 const {play}=require('./server')
 process.env.TABLE_HOST='test-only'
 try{
 assert.throws(()=>play({op:'create',name:'A'}))
 let a=play({op:'create',name:'A',hostKey:'test-only'}),room=a.room
 let b=play({op:'join',room,name:'B'})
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
