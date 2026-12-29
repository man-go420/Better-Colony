const test=require('node:test'),assert=require('node:assert/strict')
const E=require('./catan-engine')
function game(n=3){return E.createGame(Array.from({length:n},(_,i)=>'P'+i))}
function setup(g){while(g.phase.startsWith('setup')){const l=E.legal(g,g.turn);E.act(g,g.turn,g.phase==='setupSettlement'?{op:'settlement',vertex:l.settlements[0]}:{op:'road',edge:l.roads[0]})}return g}
function rich(g,i=g.turn){for(const k of E.resources){g.bank[k]+=g.players[i].hand[k]-8;g.players[i].hand[k]=8}}
function roll(g,n){const old=E.dice.roll;let j=0;E.dice.roll=()=>[Math.max(1,n-6),Math.min(6,n-1)][j++%2];try{E.act(g,g.turn,{op:'roll'})}finally{E.dice.roll=old}}
function conservation(g){for(const k of E.resources)assert.equal(g.bank[k]+g.players.reduce((s,p)=>s+p.hand[k],0),g.paired?24:19)}
function checkHarbors(g,n){
 const ports=g.board.ports
 assert.equal(ports.length,n)
 assert.equal(new Set(ports.map(p=>p.resource)).size,n)
 assert.equal(new Set(ports.map(p=>p.edge)).size,n)
 for(const p of ports){
  assert.equal(g.board.edges[p.edge].tiles.length,1)
  assert.deepEqual(p.vertices,g.board.edges[p.edge].vertices)
 }
}
test('standard setup, snake order, second-settlement resources and private views',()=>{
 for(const n of [3,4]){
 const g=game(n),first=g.first,order=[]
 while(g.phase.startsWith('setup')){const i=g.turn,l=E.legal(g,i);if(g.phase==='setupSettlement')order.push(i);E.act(g,i,g.phase==='setupSettlement'?{op:'settlement',vertex:l.settlements[0]}:{op:'road',edge:l.roads[0]})}
 const expected=Array.from({length:n},(_,j)=>(first+j)%n);assert.deepEqual(order,[...expected,...expected.slice().reverse()]);assert.equal(g.turn,first);assert.equal(g.phase,'roll')
 for(const p of g.players){assert.equal(p.settlements,2);assert.equal(p.roads,2);assert.equal(p.points,2)}
 conservation(g);const v=E.view(g,0);assert.ok(v.players[0].hand);assert.equal(v.players[1].hand,undefined);assert.equal(v.players[1].devCards,undefined);assert.equal(v.deck,undefined);assert.equal(v.developmentRemaining,25)
 checkHarbors(g,n)
 }
 assert.throws(()=>E.createGame(['A','B']),/3 to 6/)
})
test('illegal commands are atomic; distance rule and blocked roads',()=>{
 const g=game(),i=g.turn,v=E.legal(g,i).settlements[0];E.act(g,i,{op:'settlement',vertex:v});const copy=structuredClone(g)
 assert.throws(()=>E.act(g,i,{op:'road',edge:999}));assert.deepEqual(g,copy)
 E.act(g,i,{op:'road',edge:E.legal(g,i).roads[0]});const next=E.legal(g,g.turn).settlements
 for(const id of g.board.vertices[v].edges)assert.ok(!next.includes(g.board.edges[id].vertices.find(n=>n!==v)))
 assert.throws(()=>E.act(g,i,{op:'roll'}),/Wait/)
})
test('normal production, city doubling, robber blocking and finite supply',()=>{
 const g=setup(game()),t=g.board.tiles.find(t=>t.resource!=='barren');for(const v of g.board.vertices){v.owner=null;v.building=null}
 const a=g.board.vertices[t.vertices[0]],b=g.board.vertices[t.vertices[2]];Object.assign(a,{owner:0,building:'settlement'});Object.assign(b,{owner:1,building:'city'});g.players.forEach(p=>p.hand=Object.fromEntries(E.resources.map(k=>[k,0])));g.bank=Object.fromEntries(E.resources.map(k=>[k,19]));g.board.tiles.forEach(x=>{if(x!==t&&x.resource!=='barren')x.number=2});t.number=6
 roll(g,6);assert.equal(g.players[0].hand[t.resource],1);assert.equal(g.players[1].hand[t.resource],2);conservation(g)
 g.phase='roll';g.board.robber=t.id;roll(g,6);assert.equal(g.players[0].hand[t.resource],1)
 g.phase='roll';g.board.robber=g.board.tiles.find(x=>x.resource==='barren').id;g.bank[t.resource]=2;roll(g,6);assert.equal(g.players[0].hand[t.resource],1);assert.equal(g.players[1].hand[t.resource],2)
 g.board.vertices[a.id].owner=null;g.phase='roll';roll(g,6);assert.equal(g.players[1].hand[t.resource],4);assert.equal(g.bank[t.resource],0)
})
test('seven requires exact discards before robber steals one random card',()=>{
 const g=setup(game()),i=g.turn,j=(i+1)%3;rich(g,i);rich(g,j);roll(g,7);assert.equal(g.phase,'discard');assert.equal(g.discards[i],20)
 const prior=structuredClone(g);assert.throws(()=>E.act(g,i,{op:'discard',resources:{timber:1}}));assert.deepEqual(g,prior)
 for(const key of Object.keys(g.discards)){const p=+key;E.act(g,p,{op:'discard',resources:{timber:8,brick:8,fiber:4}})}
 assert.equal(g.phase,'robber');const tile=g.board.tiles.find(t=>t.id!==g.board.robber&&t.vertices.some(v=>g.board.vertices[v].owner===j));const before=g.players[j].hand.grain+g.players[j].hand.ore+g.players[j].hand.fiber
 E.act(g,i,{op:'robber',tile:tile.id,victim:j});assert.equal(g.phase,'action');assert.equal(g.players[j].hand.grain+g.players[j].hand.ore+g.players[j].hand.fiber,before-1);conservation(g)
})
test('unlimited legal builds, costs, city piece return and road limit',()=>{
 const g=setup(game()),i=g.turn;rich(g);g.phase='action';const before={...g.players[i].hand},v=g.board.vertices.find(v=>v.owner===i)
 E.act(g,i,{op:'city',vertex:v.id});assert.equal(g.players[i].cities,1);assert.equal(g.players[i].settlements,1);assert.equal(g.players[i].hand.ore,before.ore-3);assert.equal(g.players[i].hand.grain,before.grain-2)
 for(let n=0;n<3;n++){const edge=E.legal(g,i).roads[0];assert.notEqual(edge,undefined);E.act(g,i,{op:'road',edge})}
 assert.equal(g.players[i].roads,5);conservation(g)
 g.players[i].roads=15;assert.deepEqual(E.legal(g,i).roads,[])
})
test('bank trades use ports, finite supply, no gifts or matching resources',()=>{
 const g=setup(game()),i=g.turn,j=(i+1)%3;rich(g);rich(g,j);g.phase='action';g.board.ports.forEach(p=>p.vertices.forEach(v=>{if(g.board.vertices[v].owner===i)g.board.vertices[v].owner=null}))
 let before=g.players[i].hand.timber;E.act(g,i,{op:'bank',give:'timber',want:'ore'});assert.equal(g.players[i].hand.timber,before-4)
 const [generic,specific]=g.board.ports;generic.resource=null;specific.resource='timber';g.board.vertices[generic.vertices[0]].owner=i;assert.equal(E.view(g,i).rates.timber,3)
 g.board.vertices[specific.vertices[0]].owner=i;assert.equal(E.view(g,i).rates.timber,2)
 assert.throws(()=>E.act(g,i,{op:'offer',give:{timber:1},want:{timber:2}}));assert.throws(()=>E.act(g,i,{op:'offer',give:{timber:1},want:{}}))
 E.act(g,i,{op:'offer',give:{ore:1},want:{fiber:2},target:j});assert.throws(()=>E.act(g,(j+1)%3,{op:'accept'}));E.act(g,j,{op:'accept'});assert.equal(g.players[j].trades,1);assert.equal(g.players[i].trades,1);conservation(g)
})
test('development deck, timing, monopoly, invention, free roads and knight',()=>{
 const g=setup(game()),i=g.turn;rich(g);g.phase='action';g.deck.push('monopoly');E.act(g,i,{op:'buyDev'});assert.throws(()=>E.act(g,i,{op:'playDev',card:'monopoly',resource:'ore'}),/bought/)
 g.turnNumber++;E.act(g,i,{op:'playDev',card:'monopoly',resource:'ore'});assert.equal(g.devPlayed,true);assert.throws(()=>E.act(g,i,{op:'playDev',card:'invention',resources:{fiber:2}}),/one development/)
 g.devPlayed=false;g.players[i].devCards.push({type:'invention',boughtTurn:0});const before=g.players[i].hand.fiber;E.act(g,i,{op:'playDev',card:'invention',resources:{fiber:2}});assert.equal(g.players[i].hand.fiber,before+2)
 g.devPlayed=false;g.players[i].devCards.push({type:'roadBuilding',boughtTurn:0});const h={...g.players[i].hand},roads=g.players[i].roads;E.act(g,i,{op:'playDev',card:'roadBuilding'});assert.equal(g.phase,'freeRoads');E.act(g,i,{op:'road',edge:E.legal(g,i).roads[0]});E.act(g,i,{op:'road',edge:E.legal(g,i).roads[0]});assert.equal(g.phase,'action');assert.deepEqual(g.players[i].hand,h);assert.equal(g.players[i].roads,roads+2)
 g.devPlayed=false;g.phase='roll';g.players[i].devCards.push({type:'knight',boughtTurn:0});E.act(g,i,{op:'playDev',card:'knight'});assert.equal(g.phase,'robber');const tile=g.board.tiles.find(t=>t.id!==g.board.robber&&!t.vertices.some(v=>g.board.vertices[v].owner!==null&&g.board.vertices[v].owner!==i));E.act(g,i,{op:'robber',tile:tile.id});assert.equal(g.phase,'roll');assert.equal(g.players[i].knights,1);conservation(g)
})
test('longest route counts edge trails and stops at opposing buildings',()=>{
 const g=game(),tile=g.board.tiles[9];tile.edges.forEach(id=>g.board.edges[id].owner=0);assert.equal(E.routeLength(g,0),6)
 g.board.vertices[tile.vertices[0]].owner=1;assert.equal(E.routeLength(g,0),6)
 g.board.vertices[tile.vertices[3]].owner=1;assert.equal(E.routeLength(g,0),3)
})
test('largest army and hidden victory points win only on own turn',()=>{
 const g=setup(game()),i=g.turn,j=(i+1)%3;g.phase='action';g.players[j].devCards=Array.from({length:8},()=>({type:'victoryPoint',boughtTurn:0}));E.act(g,i,{op:'cancel'});assert.equal(g.winner,null);assert.equal(E.view(g,i).players[j].totalPoints,2)
 E.act(g,i,{op:'end'});assert.equal(g.winner,j);assert.equal(g.phase,'finished');assert.equal(E.view(g,i).players[j].totalPoints,10)
 const h=setup(game()),k=h.turn;h.phase='action';h.players[k].knights=3;E.act(h,k,{op:'cancel'});assert.equal(h.largestArmy,k);assert.equal(h.players[k].points,4)
})

test('counteroffers trade only with active player and can be cancelled by their owner',()=>{
 const g=setup(game()),i=g.turn,j=(i+1)%3,k=(i+2)%3;rich(g,i);rich(g,j);g.phase='action'
 assert.throws(()=>E.act(g,j,{op:'offer',give:{timber:1},want:{ore:1},target:k}),/active player/)
 E.act(g,j,{op:'offer',give:{timber:1},want:{ore:1}});assert.equal(g.offer.target,i);assert.throws(()=>E.act(g,k,{op:'accept'}));E.act(g,j,{op:'cancel'});assert.equal(g.offer,null)
 E.act(g,j,{op:'offer',give:{timber:1},want:{ore:1}});E.act(g,i,{op:'accept'});assert.equal(g.players[j].trades,1);conservation(g)
})
test('a newly purchased victory-point card may end the game immediately',()=>{
 const g=setup(game()),i=g.turn;rich(g);g.phase='action';g.players[i].devCards=Array.from({length:7},()=>({type:'victoryPoint',boughtTurn:0}));g.deck.push('victoryPoint')
 E.act(g,i,{op:'buyDev'});assert.equal(g.winner,i);assert.equal(E.view(g,i).players[i].totalPoints,10)
})

// Full-match driver uses only legal commands and all 36 possible dice outcomes.
function pip(g,v){return g.board.vertices[v].tiles.reduce((n,id)=>{const t=g.board.tiles[id];return n+(t.number?6-Math.abs(7-t.number):0)},0)}
function roadTowardSettlement(g,i){
 const owned=g.board.vertices.filter(v=>v.owner===i||v.owner===null&&v.edges.some(id=>g.board.edges[id].owner===i))
 const queue=owned.map(v=>({v:v.id,path:[]})),seen=new Set(queue.map(x=>x.v)),candidates=[]
 while(queue.length){const {v,path}=queue.shift(),vertex=g.board.vertices[v]
  if(path.length&&vertex.owner===null&&vertex.edges.every(id=>g.board.vertices[g.board.edges[id].vertices.find(n=>n!==v)].owner===null))candidates.push({path,quality:pip(g,v)-path.length*4})
  if(vertex.owner!==null&&vertex.owner!==i)continue
  for(const id of vertex.edges){const edge=g.board.edges[id];if(edge.owner!==null&&edge.owner!==i)continue;const next=edge.vertices.find(n=>n!==v);if(seen.has(next))continue;seen.add(next);queue.push({v:next,path:edge.owner===i?path:[...path,id]})}
 }
 candidates.sort((a,b)=>b.quality-a.quality)
 return candidates.length?candidates[0].path[0]:E.legal(g,i).roads[0]
}
function run(n){const g=E.createGame(Array.from({length:n},(_,i)=>'P'+i));let commands=0;const go=(i,c)=>{E.act(g,i,c);commands++;for(const k of E.resources){const count=g.bank[k]+g.players.reduce((s,p)=>s+p.hand[k],0);if(count!==(g.paired?24:19)||g.bank[k]<0||g.players.some(p=>p.hand[k]<0))throw Error('Supply invariant '+k)}for(let j=0;j<n;j++){const p=g.players[j];if(p.roads!==g.board.edges.filter(e=>e.owner===j).length||p.cities!==g.board.vertices.filter(v=>v.owner===j&&v.building==='city').length||p.settlements!==g.board.vertices.filter(v=>v.owner===j&&v.building==='settlement').length)throw Error('piece invariant')}}
 let rollIndex=0,d=0;const saved=E.dice.roll;E.dice.roll=()=>{const val=d++%2===0?Math.floor(rollIndex/6)%6+1:rollIndex%6+1;if(d%2===0)rollIndex++;return val}
 try{
 while(g.winner===null&&g.turnNumber<2000){const i=g.turn,p=g.players[i],l=E.legal(g,i)
 if(g.phase==='setupSettlement'){const owned=g.board.vertices.filter(v=>v.owner===i).flatMap(v=>v.tiles.map(id=>g.board.tiles[id].resource));const sorted=l.settlements.sort((a,b)=>{const value=v=>g.board.vertices[v].tiles.reduce((s,id)=>{const t=g.board.tiles[id];return s+(t.number?(6-Math.abs(7-t.number))*(owned.includes(t.resource)?1:2):0)},0);return value(b)-value(a)});go(i,{op:'settlement',vertex:sorted[0]});continue}
 if(g.phase==='setupRoad'){go(i,{op:'road',edge:l.roads[0]});continue}
 if(g.phase==='roll'){go(i,{op:'roll'});continue}
 if(g.phase==='discard'){for(const key of Object.keys(g.discards)){const who=+key,hand={...g.players[who].hand},a={};for(let j=0;j<g.discards[who];j++){const k=E.resources.slice().sort((a,b)=>hand[b]-hand[a])[0];hand[k]--;a[k]=(a[k]||0)+1}go(who,{op:'discard',resources:a})}continue}
 if(g.phase==='robber'){const tiles=g.board.tiles.filter(t=>t.id!==g.board.robber).sort((a,b)=>{const val=t=>t.vertices.reduce((s,id)=>{const v=g.board.vertices[id];return s+(v.owner===null?0:v.owner===i?-10:5)},0);return val(b)-val(a)}),tile=tiles[0],victim=tile.vertices.map(id=>g.board.vertices[id].owner).find(j=>j!==null&&j!==i&&Object.values(g.players[j].hand).some(n=>n));go(i,{op:'robber',tile:tile.id,victim});continue}
 if(g.phase==='freeRoads'){if(l.roads.length)go(i,{op:'road',edge:roadTowardSettlement(g,i)});else go(i,{op:'finishRoads'});continue}
 const card=!g.devPlayed&&p.devCards.find(c=>c.boughtTurn<g.turnNumber&&c.type!=='victoryPoint'&&(c.type!=='roadBuilding'||(p.roads<15&&l.roads.length)))
 if(card){if(card.type==='invention'){const keys=E.resources.filter(k=>g.bank[k]>0).sort((a,b)=>p.hand[a]-p.hand[b]);const a={};for(const k of keys){const take=Math.min(g.bank[k],2-Object.values(a).reduce((x,y)=>x+y,0));a[k]=take;if(Object.values(a).reduce((x,y)=>x+y,0)===2)break}if(Object.values(a).reduce((x,y)=>x+y,0)===2){go(i,{op:'playDev',card:card.type,resources:a});continue}}else {const resource=E.resources.slice().sort((a,b)=>g.players.reduce((s,q,j)=>s+(j===i?0:q.hand[b]-q.hand[a]),0))[0];go(i,{op:'playDev',card:card.type,resource});continue}}
 const actions=[];if(l.settlements.length)actions.push({cost:E.costs.settlement,command:{op:'settlement',vertex:l.settlements.sort((a,b)=>pip(g,b)-pip(g,a))[0]}});if(l.cities.length)actions.push({cost:E.costs.city,command:{op:'city',vertex:l.cities.sort((a,b)=>pip(g,b)-pip(g,a))[0]}});if(l.roads.length)actions.push({cost:E.costs.road,command:{op:'road',edge:roadTowardSettlement(g,i)}});if(g.deck.length)actions.push({cost:E.costs.development,command:{op:'buyDev'}})
 const affordable=actions.find(a=>Object.entries(a.cost).every(([k,n])=>p.hand[k]>=n));if(affordable){go(i,affordable.command);continue}
 let traded=false;for(const a of actions){const rates=E.view(g,i).rates,missing=E.resources.filter(k=>(a.cost[k]||0)>p.hand[k]&&g.bank[k]>0);for(const want of missing){const give=E.resources.filter(k=>k!==want&&p.hand[k]-(a.cost[k]||0)>=rates[k]).sort((a,b)=>p.hand[b]-p.hand[a])[0];if(give){go(i,{op:'bank',give,want});traded=true;break}}if(traded)break}if(traded)continue
 go(i,{op:'end'})
 }
 assert.notEqual(g.winner,null,'a complete match reaches victory');assert.ok(g.players[g.winner].points+g.players[g.winner].devCards.filter(c=>c.type==='victoryPoint').length>=10);assert.equal(g.phase,'finished');assert.equal(g.winner,g.turn);assert.ok(commands>50)
 }finally{E.dice.roll=saved}
}
test('complete three- and four-player matches reach victory with card and piece conservation',()=>{run(3);run(4)})
test('complete five- and six-player paired-turn matches conserve expanded supply and reach victory',()=>{run(5);run(6)})
test('branches do not add unrelated route arms and rival buildings block expansion',()=>{
 const g=setup(game());g.turn=0;g.phase='action';g.board.edges.forEach(e=>e.owner=null);g.board.vertices.forEach(v=>{v.owner=null;v.building=null});g.players.forEach(p=>{p.roads=0;p.settlements=0;p.cities=0})
 const junction=g.board.vertices.find(v=>v.edges.length===3);junction.edges.forEach(id=>g.board.edges[id].owner=0);g.players[0].roads=3
 assert.equal(E.routeLength(g,0),2)
 const blockedEdge=junction.edges[2];g.board.edges[blockedEdge].owner=null;g.players[0].roads--;junction.owner=1;junction.building='settlement';g.players[1].settlements=1
 assert.ok(!E.legal(g,0).roads.includes(blockedEdge));assert.throws(()=>E.act(g,0,{op:'road',edge:blockedEdge}),/cannot cross/)
})
test('bonus ties preserve their owner until another player exceeds the route or army',()=>{
 const g=setup(game());g.turn=0;g.phase='action';g.board.edges.forEach(e=>e.owner=null);g.board.vertices.forEach(v=>{v.owner=null;v.building=null});g.players.forEach(p=>{p.roads=0;p.settlements=0;p.cities=0})
 for(const [tile,i] of [[g.board.tiles[0],0],[g.board.tiles[18],1]]){tile.edges.forEach(id=>g.board.edges[id].owner=i);g.players[i].roads=6}
 g.longestRoad=0;g.largestArmy=0;g.players[0].knights=3;g.players[1].knights=3;E.act(g,0,{op:'cancel'});assert.equal(g.longestRoad,0);assert.equal(g.largestArmy,0)
 g.board.edges[g.board.tiles[0].edges[0]].owner=null;g.players[0].roads--;g.players[1].knights=4;E.act(g,0,{op:'cancel'});assert.equal(g.longestRoad,1);assert.equal(g.largestArmy,1)
})
test('five- and six-player expansion uses official components and snake setup',()=>{
 for(const n of [5,6]){
 const g=setup(game(n));assert.equal(g.paired,true);assert.equal(g.partnerTurn,false);assert.equal(g.mainPlayer,g.first);assert.equal(g.turn,g.first)
 assert.equal(g.board.tiles.length,30);assert.equal(g.board.vertices.length,80);assert.equal(g.board.edges.length,109);checkHarbors(g,n)
 const terrain={};g.board.tiles.forEach(t=>terrain[t.resource]=(terrain[t.resource]||0)+1);assert.deepEqual(terrain,{...terrain,timber:6,fiber:6,grain:6,brick:5,ore:5,barren:2})
 const numbers={};g.board.tiles.filter(t=>t.number!==null).forEach(t=>numbers[t.number]=(numbers[t.number]||0)+1);assert.deepEqual(numbers,{2:2,3:3,4:3,5:3,6:3,8:3,9:3,10:3,11:3,12:2})
 assert.equal(g.deck.length,34);assert.equal(g.deck.filter(c=>c==='knight').length,20);assert.equal(g.deck.filter(c=>c==='victoryPoint').length,5);for(const c of ['monopoly','invention','roadBuilding'])assert.equal(g.deck.filter(k=>k===c).length,3)
 for(const p of g.players){assert.equal(p.settlements,2);assert.equal(p.roads,2)}conservation(g)
 }
})
test('paired turns give partner actions without production or player trading',()=>{
 for(const n of [5,6]){
 const g=setup(game(n)),first=g.first,partner=(first+3)%n;roll(g,6);E.act(g,first,{op:'end'});assert.equal(g.turn,partner);assert.equal(g.mainPlayer,first);assert.equal(g.partnerTurn,true);assert.equal(g.phase,'action');assert.equal(g.turnNumber,1)
 assert.throws(()=>E.act(g,partner,{op:'roll'}),/Roll once/);assert.throws(()=>E.act(g,partner,{op:'offer',give:{timber:1},want:{ore:1}}),/main Action/);assert.throws(()=>E.act(g,first,{op:'offer',give:{timber:1},want:{ore:1}}),/main Action/)
 rich(g,partner);const before=g.players[partner].hand.timber,rate=E.view(g,partner).rates.timber;E.act(g,partner,{op:'bank',give:'timber',want:'ore'});assert.equal(g.players[partner].hand.timber,before-rate)
 E.act(g,partner,{op:'end'});assert.equal(g.mainPlayer,(first+1)%n);assert.equal(g.turn,g.mainPlayer);assert.equal(g.partnerTurn,false);assert.equal(g.phase,'roll');assert.equal(g.turnNumber,2)
 }
})
test('partner may win at the start of their action slot and use older development cards',()=>{
 const g=setup(game(6)),main=g.turn,partner=(main+3)%6;g.players[partner].devCards=Array.from({length:8},()=>({type:'victoryPoint',boughtTurn:0}));roll(g,6);assert.equal(g.winner,null);E.act(g,main,{op:'end'});assert.equal(g.winner,partner);assert.equal(g.phase,'finished')
 const h=setup(game(6)),i=h.turn,j=(i+3)%6;rich(h,j);h.players[j].devCards=[{type:'monopoly',boughtTurn:0}];roll(h,6);E.act(h,i,{op:'end'});E.act(h,j,{op:'playDev',card:'monopoly',resource:'timber'});assert.equal(h.devPlayed,true);assert.equal(h.players[j].devCards.length,0)
})
test('Road Building cannot consume a card when no road pieces or legal placement remain',()=>{
 const g=setup(game()),i=g.turn;g.phase='action';g.turnNumber=1;g.players[i].devCards=[{type:'roadBuilding',boughtTurn:0}];g.players[i].roads=15;let before=structuredClone(g)
 assert.throws(()=>E.act(g,i,{op:'playDev',card:'roadBuilding'}),/No road pieces/);assert.deepEqual(g,before)
 g.players[i].roads=2;g.board.edges.forEach(e=>{if(e.owner===null)e.owner=(i+1)%3});before=structuredClone(g);assert.throws(()=>E.act(g,i,{op:'playDev',card:'roadBuilding'}),/No legal road/);assert.deepEqual(g,before)
})

test('Better Colony environment labels and opt-in Supply Relay remain synchronized',()=>{
 const g=E.createGame(['A','B','C'],{environment:'space',supplyRelay:true});
 const before=E.view(g,0);assert.equal(before.environment,'space');assert.equal(before.relayLabel,'Spaceport Bounties');assert.equal(before.hudLabels.ore,'Rock');assert.equal(before.tileTooltips.ore,'Lava Rock — Yields Rock');assert.equal(before.tileTooltips.barren,'Crater Wastes — No Yield');
 assert.ok(Number.isInteger(g.litRelayPlayer));for(let j=0;j<100;j++)assert.notEqual(E.selectLitRelayPlayer(g),g.litRelayPlayer);
 g.phase='action';g.turn=g.mainPlayer;const last=g.litRelayPlayer;E.act(g,g.turn,{op:'end'});assert.notEqual(g.litRelayPlayer,last);
 for(let i=0;i<3;i++)assert.equal(E.view(g,i).litRelayPlayer,g.litRelayPlayer);
 const off=E.createGame(['A','B','C']);assert.equal(off.litRelayPlayer,null);assert.equal(E.view(off,0).supplyRelayEnabled,false);assert.equal(E.view(off,0).environment,'sea');
})
