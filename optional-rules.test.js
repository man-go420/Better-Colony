'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const E = require('./catan-engine')
function game(options, n=3) {
  const g=E.createGame(Array.from({length:n},(_,i)=>'Seat '+i),options)
  g.turn=g.mainPlayer=g.first=0
  g.phase='action'
  return g
}
function roll(g,a,b){
  const orig=E.dice.roll, dice=[a,b]
  E.dice.roll=()=>dice.shift()
  try { E.act(g,g.turn,{op:'roll'}) } finally { E.dice.roll=orig }
}
function cards(...ranks){return ranks.map(r=>({r,s:'♠'}))}

test('Blackjack returns stakes exactly once on wins, pushes, losses and mixed split hands',()=>{
  for(const [hands,expected] of [[[20],1],[[19],0],[[18],-1],[[20,18],0],[[20,19],1]]){
    const g=game({harborBlackjack:true})
    g.players[0].hand.ore=5-hands.length
    g.bank.ore=14+hands.length
    g.bj={player:0,deck:[],playerHands:hands.map(v=>cards('10',String(v-10))),dealerCards:cards('10','9'),
      status:'playing',handIdx:0,wagers:hands.map(()=>({ore:1})),splitUsed:hands.length>1}
    assert.throws(()=>E.act(g,0,{op:'end'}),/Blackjack/)
    assert.throws(()=>E.act(g,0,{op:'bjAction',move:'unknown'}),/Invalid/)
    for(const hand of hands) E.act(g,0,{op:'bjAction',move:'stand'})
    assert.equal(g.players[0].hand.ore,5+expected)
    assert.equal(g.bank.ore,14-expected)
    assert.equal(g.bj.status,'done')
  }
})

test('Twin Horizons produces both extremes, but Hardways only pays doubles on 4, 6, 8, 10',()=>{
  for(const face of [1,2,3,4,5,6]){
    const g=game({twinHorizons:true,crapsHardways:true})
    g.phase='roll'
    for(const t of g.board.tiles){
      if(t.number===2*face || ([1,6].includes(face)&&[2,12].includes(t.number))){
        Object.assign(g.board.vertices[t.vertices[0]],{owner:0,building:'settlement'})
      }
    }
    const expected=g.board.tiles.reduce((sum,t)=>sum+((t.number===2*face||([1,6].includes(face)&&[2,12].includes(t.number)))?
      t.vertices.filter(x=>g.board.vertices[x].owner===0).length*([1,6].includes(face)?1:2):0),0)
    roll(g,face,face)
    assert.equal(Object.values(g.players[0].hand).reduce((a,b)=>a+b),expected)
  }
})

test('A trade pact lasts three rotations, including on the paired board',()=>{
  for(const n of [3,4,5,6]){
    const g=game({tradePact:true},n)
    E.act(g,0,{op:'tradePact',target:1})
    for(let r=1;r<=3;r++){
      do {
        if(g.phase==='roll')roll(g,2,3)
        E.act(g,g.turn,{op:'end'})
      }while(g.turn!==0||g.partnerTurn)
      assert.equal(g.pacts[0]?.roundsLeft??0,3-r)
    }
  }
})

test('A personal reroll cannot bypass discards and duels expire on end',()=>{
  const g=game({personalReroll:true,diceDuel:true})
  g.players[0].hand.grain=8
  g.bank.grain-=8
  g.phase='roll'
  roll(g,3,4)
  assert.throws(()=>E.act(g,0,{op:'reroll'}),/No reroll/)
  E.act(g,0,{op:'discard',resources:{grain:4}})
  E.act(g,0,{op:'robber',tile:g.board.robber===0?1:0})
  E.act(g,0,{op:'diceDuel',target:1,wager:{grain:1}})
  E.act(g,0,{op:'end'})
  assert.equal(g.duel,null)
})

test('Crown cannot be won by a second command in the same roll phase',()=>{
  const g=game({kingOfTheHill:true,victoryPoints:8})
  g.players[1].cities=4
  E.act(g,0,{op:'end'})
  assert.equal(g.crownHolder,1)
  g.players[1].devCards.push({type:'monopoly',boughtTurn:0})
  E.act(g,1,{op:'playDev',card:'monopoly',resource:'ore'})
  assert.equal(g.winner,null)
  for(let i=0;i<3;i++){roll(g,3,3);E.act(g,g.turn,{op:'end'})}
  assert.equal(g.winner,1)
})

test('A point-exhausted table draws only if no seat can still score or win',()=>{
  const g=game({victoryPoints:12})
  g.deck=[]
  for(const p of g.players){p.roads=15;p.cities=4}
  g.players[1].devCards=[{type:'knight',boughtTurn:0}]
  E.act(g,0,{op:'end'})
  assert.equal(g.phase,'roll')
  g.players[1].devCards=[]
  roll(g,3,3)
  E.act(g,1,{op:'end'})
  assert.equal(g.draw,true)
  assert.equal(g.phase,'finished')
  assert.equal(g.winner,null)
  assert.throws(()=>E.act(g,g.turn,{op:'roll'}),/finished/)
})
