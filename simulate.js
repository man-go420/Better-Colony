'use strict'
// node simulate.js [worker count] [optional case id] -- isolated from the live server.
const { Worker, isMainThread, parentPort } = require('node:worker_threads')
const fs = require('node:fs')
const crypto = require('node:crypto')
let seed
// Seed the board shuffle, engine and dice only in disposable worker threads.
if (!isMainThread) crypto.randomInt = (a,b) => {
  seed = (Math.imul(seed,1664525) + 1013904223) >>> 0
  return (b == null ? 0 : a) + Math.floor(seed / 4294967296 * (b == null ? a : b-a))
}
const adapter = process.argv[2]==='server' || require('node:worker_threads').workerData==='server'
const E = require('./catan-engine')
const keys = Object.keys(E.OPTIONAL_RULES), R = E.resources
const targets = [8,10,12], size = 2 ** keys.length
const opts = mask => Object.fromEntries(keys.map((k,i)=>[k,!!(mask & 2**i)]))
const count = h => h.timber+h.brick+h.fiber+h.grain+h.ore
const maxBy = (list,fn) => {
  let best, score = -Infinity
  for (const x of list) { const v = fn(x); if (v > score) {best=x; score=v} }
  return best
}
function match(id,stats,attempt=0) {
  seed = Math.imul(id+1+attempt*size*12,2654435761) >>> 0
  const n = 3+Math.floor(id/size/3), victoryPoints=targets[Math.floor(id/size)%3]
  const rules=opts(id%size)
  const names=Array.from({length:n},(_,i)=>'Bot '+i)
  const startSeed=seed
  const g=E.createGame(names,{...rules,victoryPoints})
  let send
  if(adapter){
    const {play,TURN_TIMERS}=require('./server')
    const {renderCaptain,encodePortrait}=require('./captain')
    const portrait=encodePortrait(renderCaptain({})),seats=[]
    let state={}
    send=(i,command)=>{
      state=play({room:state.room,key:seats[i],version:state.version,...command})
      if(state.i!==i)throw Error('Wrong seat')
      return state
    }
    const turnTimer=TURN_TIMERS[id%TURN_TIMERS.length]
    names.forEach((name,i)=>{
      seats[i]=send(i,{op:i?'join':'create',name,portrait,rules,victoryPoints,turnTimer}).key
    })
    seed=startSeed
    send(0,{op:'start'})
    if(state.turn!==g.turn||keys.some(k=>state.options[k]!==rules[k])||state.victoryPoints!==victoryPoints)throw Error('Server settings')
  }
  const {board:b,players:P,options:o}=g
  if(keys.some(k=>rules[k]!==o[k]) || o.victoryPoints!==victoryPoints) throw Error('Configuration mismatch')
  const port=new Set(b.ports.flatMap(x=>x.vertices))
  const value=b.vertices.map(v=>v.tiles.reduce((s,t)=>s+(b.tiles[t].number?6-Math.abs(7-b.tiles[t].number):0),0)+(port.has(v.id)?(o.harbormaster?5:1):0))
  const used={}, cache=[]
  let actions=0, lastCrown=null
  function go(op,data={},i=g.turn) {
    if (++actions>12000) throw Error('Turn blocked '+JSON.stringify({deck:g.deck.length,seats:P.map((q,j)=>[q.points,q.devCards.map(d=>d.type),q.roads,q.cities,q.settlements,E.legal({...g,turn:j,phase:'action'},j)])}))
    if (op==='settlement'||op==='road'||op==='city') cache.length=0
    lastCrown=g.crownHolder
    const oldPoint=g.crapsPoint, oldRelay=g.litRelayPlayer
    const before=seed
    E.step(g,i,{op,...data})
    if(send){
      const after=seed
      seed=before
      const state=send(i,{op,...data})
      if(seed!==after||state.turn!==g.turn||state.phase!==g.phase||state.winner!==g.winner||
          state.draw!==g.draw||state.players.some((q,j)=>q.points!==P[j].points||q.resourceCount!==count(P[j].hand))||
          R.some(k=>state.bank[k]!==g.bank[k]||state.players[i].hand[k]!==P[i].hand[k]))throw Error('Server mismatch '+op)
    }
    if(op==='roll'||op==='reroll'){
      const total=g.dice[0]+g.dice[1]
      if(o.crapsPoint && oldPoint!==null && (oldPoint===total||total===7) && (g.crapsPoint!==null||Object.keys(g.crapsBets).length))throw Error('Unsettled point')
      if(o.crapsPoint && !oldPoint && [4,5,6,8,9,10].includes(total) && g.crapsPoint!==total)throw Error('Missing point')
    }
    if(op==='end' && !g.partnerTurn && o.supplyRelay && (g.litRelayPlayer===oldRelay||!P[g.litRelayPlayer]))throw Error('Stuck beacon')
    if(op==='bjAction')stats[data.move]=(stats[data.move]||0)+1
    stats[op]=(stats[op]||0)+1
    used[op]=true
    if (g.winner!==null && o.kingOfTheHill && (lastCrown!==g.winner || op!=='end'||g.partnerTurn)) throw Error('Early crown')
    {
      for(const k of R){
        let sum=g.bank[k]
        if(sum<0) throw Error('Negative bank')
        for(const q of P){if(q.hand[k]<0||q.dryTokens>6||q.dryTokens<0||q.rerolls<0)throw Error('Negative hand');sum+=q.hand[k]}
        for(const j in g.crapsBets) if(g.crapsBets[j].resource===k) sum++
        if(sum!==(n>4?24:19)) throw Error('Supply '+k+' '+sum+' after '+op)
      }
    }
  }
  function road(ids,i){
    // Prefer new, unblocked intersections and short paths towards productive sites.
    return maxBy(ids,e=>Math.max(...b.edges[e].vertices.map(x=>{
      const v=b.vertices[x]
      if(v.owner!==null || v.edges.some(y=>b.edges[y].owner===i))return -1
      const neighbors=v.edges.map(y=>b.edges[y].vertices.find(z=>z!==x))
      if(neighbors.every(z=>b.vertices[z].owner===null))return 20+value[x]
      return Math.max(...neighbors.map(z=>b.vertices[z].owner===null?value[z]:0))
    })))
  }
  let bonusTurn=-1
  while(g.phase!=='finished'){
    const i=g.turn,p=P[i],h=p.hand
    if(g.phase==='setupSettlement'){
      const owned=new Set(b.vertices.filter(v=>v.owner===i).flatMap(v=>v.tiles.map(t=>b.tiles[t].resource)))
      const vertex=maxBy(E.legal(g,i).settlements,x=>value[x]+b.vertices[x].tiles.reduce((s,t)=>s+(owned.has(b.tiles[t].resource)?0:2),0))
      go('settlement',{vertex});continue
    }
    if(g.phase==='setupRoad'||g.phase==='freeRoads'){go('road',{edge:road(E.legal(g,i).roads,i)});continue}
    if(g.phase==='roll'){go('roll');continue}
    if(g.phase==='discard'){
      for(const j of Object.keys(g.discards)){
        const hand={...P[j].hand},resources={}
        for(let a=0;a<g.discards[j];a++){const k=maxBy(R,x=>hand[x]);hand[k]--;resources[k]=(resources[k]||0)+1}
        go('discard',{resources},+j)
      }
      continue
    }
    if(g.phase==='robber'){
      let best=-Infinity,tile,victim
      for(const t of b.tiles){
        if(t.id===b.robber)continue
        for(const x of t.vertices){
          const j=b.vertices[x].owner
          if(j===null||j===i||!count(P[j].hand)||(p.team&&p.team===P[j].team)||g.pacts.some(pc=>(pc.a===i&&pc.b===j)||(pc.b===i&&pc.a===j)))continue
          if(P[j].points>best){best=P[j].points;tile=t.id;victim=j}
        }
      }
      go('robber',{tile:tile??(b.robber?0:1),victim});continue
    }
    if(g.phase!=='action')throw Error(g.phase)
    if(g.canReroll){go('reroll');continue}
    if(bonusTurn!==g.turnNumber){
      bonusTurn=g.turnNumber
      const rich=()=>maxBy(R,k=>h[k])
      if(o.tradePact&&!used.tradePact&&!g.partnerTurn){
        const j=P.findIndex((q,j)=>j!==i&&R.some(k=>k!==rich()&&q.hand[k]))
        if(j>=0&&h[rich()]){
          const give=rich(),want=R.find(k=>k!==give&&P[j].hand[k])
          go('tradePact',{target:j});go('offer',{target:j,give:{[give]:1},want:{[want]:1}});go('accept',{},j)
        }
      }
      if(o.diceDuel&&!used.diceDuel){
        const j=P.findIndex((q,j)=>j!==i&&R.some(k=>h[k]&&q.hand[k]))
        if(j>=0){const k=R.find(k=>h[k]&&P[j].hand[k]);go('diceDuel',{target:j,wager:{[k]:1}});go('acceptDuel',{},j)}
      }
      if(o.crapsPassLine&&g.crapsPoint&&!used.crapsBet&&h[rich()])go('crapsBet',{side:id%2?'pass':'dontPass',resource:rich()})
      if(o.highLow&&!used.highLow&&h[rich()])go('highLow',{call:['high','low','seven'][id%3],resource:rich()})
      if(o.harborBlackjack&&!used.bjStart&&h[rich()]){
        const k=rich()
        go('bjStart',{wager:{[k]:1}})
        while(g.bj.status==='playing'){
          const bj=g.bj,hand=bj.playerHands[bj.handIdx]
          const move=hand.length>2?'stand':h[k]&&!bj.splitUsed&&hand[0].r===hand[1].r?'split':h[k]&&id%3===0?'double':id%2?'hit':'stand'
          go('bjAction',{move})
        }
        go('bjClose')
      }
    }
    const l=cache[i]??=E.legal(g,i)
    const dev=!g.devPlayed&&p.devCards.find(d=>d.type!=='victoryPoint'&&d.boughtTurn<g.turnNumber&&(d.type!=='roadBuilding'||l.roads.length))
    if(dev){
      const card=dev.type
      if(card==='invention'){
        const k=maxBy(R,x=>g.bank[x]>=2?-h[x]:-1000)
        if(g.bank[k]>=2){go('playDev',{card,resources:{[k]:2}});continue}
      } else {go('playDev',{card,resource:maxBy(R,k=>P.reduce((a,q)=>a+q.hand[k],0)-h[k])});continue}
    }
    const plans=[]
    if(l.settlements.length)plans.push('settlement')
    if(l.cities.length)plans.push('city')
    if(l.roads.length&&(!l.settlements.length||!l.cities.length))plans.push('road')
    if(g.deck.length)plans.push('development')
    let done=false
    for(const type of plans){
      const cost=E.costs[type]
      if(R.some(k=>h[k]<(cost[k]||0)))continue
      if(type==='road')go('road',{edge:road(l.roads,i)})
      else if(type==='development')go('buyDev')
      else go(type,{vertex:maxBy(type==='city'?l.cities:l.settlements,x=>value[x])})
      done=true;break
    }
    if(done)continue
    for(const type of plans){
      const cost=E.costs[type],want=R.find(k=>h[k]<(cost[k]||0)&&g.bank[k])
      if(!want)continue
      if(p.dryTokens>=3){go('spendTokens',{resource:want});done=true;break}
      const give=R.find(k=>h[k]-(cost[k]||0)>=2&&h[k]-(cost[k]||0)>=E.tradeRate(g,i,k))
      if(give){go('bank',{give,want});done=true;break}
    }
    if(!done)go('end')
  }
  for(const [j,q] of P.entries()){
    if(q.roads!==b.edges.filter(e=>e.owner===j).length||q.route!==E.routeLength(g,j))throw Error('Road mismatch')
    for(const kind of ['settlement','city'])if(b.vertices.filter(v=>v.owner===j&&v.building===kind).length!==(kind==='city'?q.cities:q.settlements))throw Error('Piece mismatch')
  }
  if(g.draw){
    if(g.winner!==null || g.deck.length || P.some((p,j)=>{
      const moves=E.legal({...g,phase:'action',turn:j},j)
      return moves.roads.length||moves.cities.length||moves.settlements.length||p.devCards.some(d=>d.type==='knight')||
        p.points+p.devCards.filter(d=>d.type==='victoryPoint').length>=victoryPoints
    }))throw Error('Premature draw')
    return 'draw'
  }
  const w=P[g.winner]
  const vp=w.settlements+2*w.cities+2*[g.largestArmy,g.longestRoad,g.harbormaster].filter(j=>j===g.winner).length+w.devCards.filter(d=>d.type==='victoryPoint').length
  if(g.phase!=='finished'||g.turn!==g.winner||vp<victoryPoints||g.setupIndex!==2*n)throw Error('Invalid victory')
  for(const [rule,op] of Object.entries({harborBlackjack:'bjStart',crapsPassLine:'crapsBet',tradePact:'tradePact',personalReroll:'reroll',highLow:'highLow',diceDuel:'diceDuel',dryStreakTokens:'spendTokens'})){
    if(o[rule]&&!used[op])stats['unused_'+rule]=(stats['unused_'+rule]||0)+1
  }
}

if(isMainThread){
  const jobs=[],groups={},stats={},errors=[],draws=[]
  for(let mask=0;mask<size;mask++){
    const r=opts(mask)
    for(let n=3;n<=6;n++){
      const valid=E.normalizeRules(r,n)
      if(keys.some(k=>valid[k]!==r[k]))continue
      for(let t=0;t<3;t++){
        const id=((n-3)*3+t)*size+mask
        if(process.argv[3]&&id!==Number(process.argv[3]))continue
        if(!adapter || mask===0 || mask===(size-1)-(n%2?2**keys.indexOf('pairedAlliances'):0) || id===360657)jobs.push(id)
      }
    }
  }
  if(!process.argv[3] && jobs.length!==(adapter?25:221184))throw Error('Unexpected rules matrix size')
  if(!jobs.length)throw Error('No valid cases')
  const started=Date.now()
  let finished=0,cursor=0
  const report=()=>{
    const result={keys,targets,completedGames:finished-errors.length+draws.length,wins:finished-errors.length,planned:jobs.length,finished,elapsedSeconds:(Date.now()-started)/1000,groups,stats,draws,errors}
    console.log(finished,jobs.length,result.elapsedSeconds,errors.length,errors[0]||'')
    if(process.argv[3])console.log({groups,draws,stats})
    if(!process.argv[3])fs.writeFileSync(adapter?'server-results.json':'simulation-results.json',JSON.stringify(result,null,2)+'\n')
  }
  const workers=Math.min(jobs.length,Number(process.argv[2])||10)
  for(let i=0;i<workers;i++){
    const worker=new Worker(__filename,{workerData:adapter?'server':'engine'})
    function next(){
      if(cursor>=jobs.length){worker.terminate();return}
      worker.postMessage(jobs.slice(cursor,cursor+=adapter?1:128))
    }
    worker.on('message',result=>{
      draws.push(...result.draws)
      errors.push(...result.errors)
      for(const [k,v] of Object.entries(result.stats))stats[k]=(stats[k]||0)+v
      for(const [k,v] of Object.entries(result.groups))groups[k]=(groups[k]||0)+v
      finished+=result.length
      if(finished%4096===0||finished===jobs.length)report()
      if(errors.length)process.exitCode=1
      next()
    })
    next()
  }
}else{
  parentPort.on('message',jobs=>{
    const stats={},groups={},errors=[],draws=[]
    for(const id of jobs){
      try{
        let attempt=0
        while(match(id,stats,attempt)==='draw'){
          draws.push({id,attempt})
          if(++attempt>5)throw Error('Repeated draws')
        }
        const k=(3+Math.floor(id/size/3))+' players '+targets[Math.floor(id/size)%3]+' VP'
        groups[k]=(groups[k]||0)+1
      }catch(e){errors.push({id,error:e.message})}
    }
    parentPort.postMessage({stats,groups,draws,errors,length:jobs.length})
  })
}
