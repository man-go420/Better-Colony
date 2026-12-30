'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { play, dice } = require('./server')
const { renderCaptain, encodePortrait } = require('./captain')
const bot = require('./bot')
const portrait = encodePortrait(renderCaptain({}))

test('bot management enforces permissions, capacity and seat identity', () => {
  const {room,key} = play({op:'create',name:'Host',portrait})
  const host = (op,data={}) => play({room,key,op,...data})
  const guest = play({op:'join',room,name:'Guest',portrait})
  for (const op of ['addBot','fillBots','setBotDifficulty','removeBot']) {
    assert.throws(() => play({room,key:guest.key,op,target:2}), /Host only/)
  }
  assert.throws(() => host('removeBot',{target:1}), /bot seat/)
  assert.throws(() => host('addBot',{difficulty:'invalid'}), /difficulty/)
  const seat = host('addBot').players[2]
  assert.ok(seat.isBot && seat.online && seat.ready)
  assert.equal(host('setBotDifficulty',{target:2,difficulty:'expert'}).players[2].difficulty,'expert')
  assert.throws(() => host('transferHost',{target:2}), /bot/)
  assert.equal(host('removeBot',{target:2}).players.length,2)
  host('leave')
})

test('mixed fill uses all five difficulties and bots finish setup automatically', async t => {
  const {room,key} = play({op:'create',name:'Host',portrait})
  const host = (op,data={}) => play({room,key,op,...data})
  t.after(() => host('leave'))
  let s = host('fillBots',{difficulty:'mixed'})
  assert.deepEqual(s.players.slice(1).map(p=>p.difficulty),bot.BOT_DIFFICULTIES)
  assert.throws(() => host('addBot'), /full/)
  t.mock.method(bot,'getThinkDelay',()=>1)
  const rolls = [6,6]
  t.mock.method(dice,'roll',()=>rolls.shift()||2)
  s = host('start',{version:s.version})
  assert.equal(s.turn,0)
  assert.throws(() => host('removeBot',{target:1}), /before the game/)
  s = host('settlement',{version:s.version,vertex:s.legal.settlements[0]})
  s = host('road',{version:s.version,edge:s.legal.roads[0]})
  for(let j=0;j<200 && s.turn!==0;j++){
    await new Promise(resolve=>setTimeout(resolve,10))
    s = host('sync')
  }
  assert.equal(s.turn,0)
  assert.equal(s.phase,'setupSettlement')
  assert.ok(s.players.slice(1).every(p=>p.isBot && p.settlements===2 && p.roads===2))
})
