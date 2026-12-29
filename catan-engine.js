'use strict'
// Better Colony engine — core loop plus paired-turn 5–6 player support and optional Supply Relay.
const { randomInt } = require('node:crypto')
const { createBoard } = require('./catan-board')

// Locked canonical resource IDs + barren tag
const resources = ['timber', 'brick', 'fiber', 'grain', 'ore']
const BARREN = 'barren'

// Unified HUD labels — never split by biome flavor
const HUD_RESOURCE_LABELS = Object.freeze({
  timber: 'Timber',
  brick: 'Brick',
  fiber: 'Fiber',
  grain: 'Grain',
  ore: 'Rock',
})

// Environment / map skins (display names only; rules stay canonical)
const MAP_ENVIRONMENTS = Object.freeze({
  sea: {
    id: 'sea',
    label: 'Sea / Maritime',
    ruleLabels: { supply_relay: 'Harbor Bounties' },
    tileLabels: {
      timber: 'Pine Forest',
      brick: 'Terracotta Bluffs',
      fiber: 'Downs Pasture',
      grain: 'Coastal Farmland',
      ore: 'Quarry Peninsula',
      barren: 'Salt Flats',
    },
  },
  space: {
    id: 'space',
    label: 'Space / Orbital',
    ruleLabels: { supply_relay: 'Spaceport Bounties' },
    tileLabels: {
      timber: 'Bio-Dome Canopy',
      brick: 'Regolith Clay',
      fiber: 'Synth-Fleece Pens',
      grain: 'Hydroponic Fields',
      ore: 'Lava Rock',
      barren: 'Crater Wastes',
    },
  },
})

function getTileTooltip(envId, resourceId) {
  const env = MAP_ENVIRONMENTS[envId] || MAP_ENVIRONMENTS.sea
  const biomeName = env.tileLabels[resourceId] || resourceId
  if (resourceId === BARREN) return `${biomeName} — No Yield`
  const hudName = HUD_RESOURCE_LABELS[resourceId] || resourceId
  return `${biomeName} — Yields ${hudName}`
}

const empty = () => Object.fromEntries(resources.map(k => [k, 0]))
const check = (v, message = 'Illegal move') => { if (!v) throw Error(message) }
const sum = o => Object.values(o).reduce((a, b) => a + b, 0)
const shuffle = a => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const costs = {
  road: { timber: 1, brick: 1 },
  settlement: { timber: 1, brick: 1, fiber: 1, grain: 1 },
  city: { grain: 2, ore: 3 },
  development: { fiber: 1, grain: 1, ore: 1 },
}
const dice = { roll: () => randomInt(1, 7) }

function addPorts(board) {
  const coast = board.edges.filter(e => e.tiles.length === 1), ordered = []
  let current = coast[0], vertex = current.vertices[0]
  while (ordered.length < coast.length) {
    ordered.push(current)
    vertex = current.vertices.find(v => v !== vertex)
    current = coast.find(e => !ordered.includes(e) && e.vertices.includes(vertex))
    if (!current) break
  }
  const expanded = board.tiles.length > 19
  const kinds = shuffle([null, null, null, null, ...resources, ...(expanded ? [null, 'fiber'] : [])])
  board.ports = (expanded ? Array.from({ length: 11 }, (_, i) => Math.floor(i * coast.length / 11)) : [0, 3, 6, 10, 13, 16, 20, 23, 26]).map((n, i) => ({
    edge: ordered[n].id,
    vertices: [...ordered[n].vertices],
    resource: kinds[i],
  }))
}

/**
 * Optional Supply Relay (trailing-player weighted beacon).
 * Never lights the same player back-to-back when >1 player exists.
 */
function selectLitRelayPlayer(g) {
  if (!g.options?.supplyRelay || !g.players.length) return null
  const leaderVP = Math.max(...g.players.map(p => p.points))
  const useEarlyFallback = leaderVP === 0
  const presence = p => p.settlements + p.cities * 2 + p.roads * 0.25
  const maxPresence = useEarlyFallback ? Math.max(...g.players.map(presence)) : 0

  const eligible = g.players
    .map((p, idx) => ({ p, idx }))
    .filter(({ idx }) => g.players.length === 1 || idx !== g.litRelayPlayer)

  const weighted = eligible.map(({ p, idx }) => {
    const deficit = useEarlyFallback
      ? Math.max(0, maxPresence - presence(p))
      : Math.max(0, leaderVP - p.points)
    const weight = 1 + deficit + Math.min(p.dryRelayTurns || 0, 3) * 0.25
    return { idx, weight }
  })

  const totalWeight = weighted.reduce((n, item) => n + item.weight, 0)
  let pick = (randomInt(0, 1000000) / 1000000) * totalWeight
  for (const item of weighted) {
    pick -= item.weight
    if (pick <= 0) return item.idx
  }
  return weighted[weighted.length - 1].idx
}

function advanceRelayBeacon(g) {
  if (!g.options?.supplyRelay) return
  const next = selectLitRelayPlayer(g)
  g.players.forEach((p, idx) => {
    p.dryRelayTurns = idx === next ? 0 : (p.dryRelayTurns || 0) + 1
  })
  g.lastLitRelayPlayer = g.litRelayPlayer
  g.litRelayPlayer = next
}

function createGame(names, options = {}) {
  check(Array.isArray(names) && names.length >= 3 && names.length <= 6, 'Better Colony needs 3 to 6 players')
  check(names.every(n => typeof n === 'string' && n.trim().length > 0 && n.length <= 18), 'Choose player names')
  const environment = Object.hasOwn(MAP_ENVIRONMENTS,options.environment) ? options.environment : 'sea'
  const supplyRelay = options.supplyRelay === true
  const paired = names.length > 4, supply = paired ? 24 : 19
  const board = createBoard(names.length)
  addPorts(board)

  const initialRolls = names.map(() => [dice.roll(), dice.roll()])
  let candidates = names.map((_, i) => i), first
  for (let tries = 0; tries < 100; tries++) {
    const best = Math.max(...candidates.map(i => sum(initialRolls[i])))
    candidates = candidates.filter(i => sum(initialRolls[i]) === best)
    if (candidates.length === 1) { first = candidates[0]; break }
    candidates.forEach(i => initialRolls[i] = [dice.roll(), dice.roll()])
  }
  if (first == null) first = candidates[randomInt(candidates.length)]
  const order = names.map((_, i) => (first + i) % names.length)

  const game = {
    board,
    options: { environment, supplyRelay },
    players: names.map(name => ({
      name: name.trim(),
      hand: empty(),
      devCards: [],
      knights: 0,
      roads: 0,
      settlements: 0,
      cities: 0,
      route: 0,
      points: 0,
      trades: 0,
      dryRelayTurns: 0,
    })),
    bank: Object.fromEntries(resources.map(k => [k, supply])),
    deck: shuffle([
      ...Array(paired ? 20 : 14).fill('knight'),
      ...Array(5).fill('victoryPoint'),
      ...Array(paired ? 3 : 2).fill('monopoly'),
      ...Array(paired ? 3 : 2).fill('invention'),
      ...Array(paired ? 3 : 2).fill('roadBuilding'),
    ]),
    turn: first,
    first,
    paired,
    mainPlayer: first,
    partnerTurn: false,
    initialRolls,
    phase: 'setupSettlement',
    setupOrder: [...order, ...order.slice().reverse()],
    setupIndex: 0,
    setupVertex: null,
    turnNumber: 0,
    devPlayed: false,
    dice: null,
    discards: {},
    offer: null,
    longestRoad: null,
    largestArmy: null,
    winner: null,
    litRelayPlayer: null,
    lastLitRelayPlayer: null,
    log: ['Place two starting settlements and roads in forward, then reverse order.'],
  }
  if (supplyRelay) advanceRelayBeacon(game)
  return game
}

const other = (e, v) => e.vertices.find(n => n !== v)
function canSettle(g, i, id, setup = false) {
  const v = g.board.vertices[id]
  if (!v || v.owner !== null) return false
  if (v.edges.some(e => g.board.vertices[other(g.board.edges[e], id)].owner !== null)) return false
  return g.players[i].settlements < 5 && (setup || v.edges.some(e => g.board.edges[e].owner === i))
}
function canRoad(g, i, id, setup = false) {
  const e = g.board.edges[id]
  if (!e || e.owner !== null || g.players[i].roads >= 15) return false
  if (setup) return e.vertices.includes(g.setupVertex)
  return e.vertices.some(id => {
    const v = g.board.vertices[id]
    return v.owner === i || (v.owner === null && v.edges.some(n => g.board.edges[n].owner === i))
  })
}
function legal(g, i) {
  if (g.turn !== i || g.winner !== null) return { settlements: [], roads: [], cities: [] }
  return {
    settlements: ['setupSettlement', 'action'].includes(g.phase) ? g.board.vertices.filter(v => canSettle(g, i, v.id, g.phase === 'setupSettlement')).map(v => v.id) : [],
    roads: ['setupRoad', 'action', 'freeRoads'].includes(g.phase) ? g.board.edges.filter(e => canRoad(g, i, e.id, g.phase === 'setupRoad')).map(e => e.id) : [],
    cities: g.phase === 'action' && g.players[i].cities < 4 ? g.board.vertices.filter(v => v.owner === i && v.building === 'settlement').map(v => v.id) : [],
  }
}

function transfer(from, to, amount) { for (const [k, n] of Object.entries(amount)) { from[k] -= n; to[k] += n } }
function amount(value) {
  check(value && typeof value === 'object' && !Array.isArray(value), 'Choose resources')
  const out = empty()
  for (const [k, n] of Object.entries(value)) {
    check(resources.includes(k) && Number.isSafeInteger(n) && n >= 0 && n <= 95, 'Invalid resource amount')
    out[k] = n
  }
  return out
}
const has = (hand, required) => Object.entries(required).every(([k, n]) => hand[k] >= n)
function pay(g, i, type) { const cost = costs[type]; check(has(g.players[i].hand, cost), 'Not enough resources'); transfer(g.players[i].hand, g.bank, cost) }

function routeLength(g, i) {
  const walk = (v, used) => {
    if (used.size && g.board.vertices[v].owner !== null && g.board.vertices[v].owner !== i) return used.size
    let best = used.size
    for (const id of g.board.vertices[v].edges) {
      const e = g.board.edges[id]
      if (e.owner === i && !used.has(id)) { used.add(id); best = Math.max(best, walk(other(e, v), used)); used.delete(id) }
    }
    return best
  }
  return Math.max(0, ...g.board.vertices.map(v => walk(v.id, new Set())))
}

function bonusHolder(values, holder, threshold) {
  const best = Math.max(...values); if (best < threshold) return null
  const leaders = values.map((n, i) => n === best ? i : null).filter(i => i !== null)
  if (leaders.includes(holder)) return holder
  return leaders.length === 1 ? leaders[0] : null
}

function score(g) {
  g.players.forEach((p, i) => p.route = routeLength(g, i))
  g.longestRoad = bonusHolder(g.players.map(p => p.route), g.longestRoad, 5)
  g.largestArmy = bonusHolder(g.players.map(p => p.knights), g.largestArmy, 3)
  g.players.forEach((p, i) => p.points = p.settlements + p.cities * 2 + (g.longestRoad === i ? 2 : 0) + (g.largestArmy === i ? 2 : 0))
  const p = g.players[g.turn], hidden = p.devCards.filter(c => c.type === 'victoryPoint').length
  if (!g.phase.startsWith('setup') && p.points + hidden >= 10) {
    g.winner = g.turn; g.phase = 'finished'; g.offer = null
    g.log.push(p.name + ' wins with ' + (p.points + hidden) + ' victory points!')
  }
}

function produce(g, total) {
  for (const resource of resources) {
    const claims = g.players.map(() => 0)
    for (const tile of g.board.tiles.filter(t => t.number === total && t.resource === resource && t.id !== g.board.robber)) {
      for (const id of tile.vertices) {
        const v = g.board.vertices[id]
        if (v.owner !== null) claims[v.owner] += v.building === 'city' ? 2 : 1
      }
    }
    const affected = claims.filter(n => n > 0).length, needed = claims.reduce((a, b) => a + b, 0)
    if (needed <= g.bank[resource] || affected === 1) {
      claims.forEach((n, i) => {
        const actual = Math.min(n, g.bank[resource])
        g.bank[resource] -= actual
        g.players[i].hand[resource] += actual
      })
    }
  }
}

function tradeRate(g, i, resource) {
  let rate = 4
  for (const port of g.board.ports) {
    if (port.vertices.some(id => g.board.vertices[id].owner === i)) {
      if (port.resource === null) rate = Math.min(rate, 3)
      if (port.resource === resource) rate = 2
    }
  }
  return rate
}

function resume(g) { g.phase = g.resumePhase || 'action'; delete g.resumePhase }

function execute(g, i, c) {
  check(Number.isInteger(i) && g.players[i], 'Unknown player')
  check(c && typeof c.op === 'string', 'Choose an action')
  check(g.winner === null, 'The game has finished')
  const p = g.players[i], op = c.op

  if (op === 'discard') {
    check(g.phase === 'discard' && g.discards[i] > 0, 'No discard required')
    const a = amount(c.resources)
    check(sum(a) === g.discards[i] && has(p.hand, a), 'Discard exactly half your resources')
    transfer(p.hand, g.bank, a)
    delete g.discards[i]
    if (!Object.keys(g.discards).length) g.phase = 'robber'
    return
  }
  if (op === 'accept') {
    check(g.phase === 'action' && !g.partnerTurn && g.offer && g.offer.player !== i, 'No player trading during a partner action')
    const o = g.offer
    check(o.target === null || o.target === i, 'Trade is for another player')
    check(has(p.hand, o.want) && has(g.players[o.player].hand, o.give), 'Resources changed')
    transfer(p.hand, g.players[o.player].hand, o.want)
    transfer(g.players[o.player].hand, p.hand, o.give)
    p.trades++; g.players[o.player].trades++; g.offer = null
    return
  }
  if (op === 'offer') {
    check(g.phase === 'action' && !g.partnerTurn, 'Player trading is only allowed during the main Action phase')
    const give = amount(c.give), want = amount(c.want)
    const target = i === g.turn ? (c.target == null ? null : c.target) : g.turn
    check(i === g.turn || c.target == null || c.target === g.turn, 'Only trade with the active player')
    check(sum(give) > 0 && sum(want) > 0 && resources.every(k => !give[k] || !want[k]), 'Trade different resources in both directions')
    check(has(p.hand, give), 'You do not have those cards')
    check(target === null || Number.isInteger(target) && g.players[target] && target !== i, 'Choose another player')
    g.offer = { player: i, give, want, target }
    return
  }
  if (op === 'cancel' && g.offer && g.offer.player === i) { g.offer = null; return }
  check(i === g.turn, 'Wait for your turn')

  if (op === 'settlement') {
    const setup = g.phase === 'setupSettlement'
    check(setup || g.phase === 'action', 'Cannot build now')
    check(canSettle(g, i, c.vertex, setup), 'Settlement must connect to your road and stay two edges from buildings')
    if (!setup) pay(g, i, 'settlement')
    const v = g.board.vertices[c.vertex]; v.owner = i; v.building = 'settlement'; p.settlements++
    if (setup) {
      g.setupVertex = c.vertex; g.phase = 'setupRoad'
      if (g.setupIndex >= g.players.length) {
        for (const tileId of v.tiles) {
          const k = g.board.tiles[tileId].resource
          if (k !== BARREN && g.bank[k]) { g.bank[k]--; p.hand[k]++ }
        }
      }
    }
    g.offer = null
    return
  }
  if (op === 'road') {
    const setup = g.phase === 'setupRoad', free = g.phase === 'freeRoads'
    check(setup || free || g.phase === 'action', 'Cannot build now')
    check(canRoad(g, i, c.edge, setup), 'Road must connect to your network and cannot cross an opponent building')
    if (!setup && !free) pay(g, i, 'road')
    g.board.edges[c.edge].owner = i; p.roads++; g.offer = null
    if (setup) {
      g.setupIndex++; g.setupVertex = null
      if (g.setupIndex === g.setupOrder.length) { g.phase = 'roll'; g.turn = g.first }
      else { g.turn = g.setupOrder[g.setupIndex]; g.phase = 'setupSettlement' }
    }
    if (free) {
      g.freeRoads--
      if (!g.freeRoads || !g.board.edges.some(e => canRoad(g, i, e.id))) resume(g)
    }
    return
  }
  if (op === 'finishRoads') { check(g.phase === 'freeRoads' && !g.board.edges.some(e => canRoad(g, i, e.id)), 'Place your remaining free road'); resume(g); return }
  if (op === 'robber') {
    check(g.phase === 'robber', 'No robber move required')
    const tile = g.board.tiles[c.tile]; check(tile && tile.id !== g.board.robber, 'Move the robber to a different hex')
    const victims = [...new Set(tile.vertices.map(id => g.board.vertices[id].owner).filter(j => j !== null && j !== i && sum(g.players[j].hand) > 0))]
    let victim = c.victim; if (victim == null && victims.length === 1) victim = victims[0]
    check(!victims.length || victims.includes(victim), 'Choose a player on that hex to rob')
    g.board.robber = tile.id
    if (victims.length) {
      const h = g.players[victim].hand
      let pick = randomInt(sum(h))
      const k = resources.find(k => (pick -= h[k]) < 0)
      h[k]--; p.hand[k]++
    }
    resume(g)
    return
  }
  if (op === 'playDev') {
    check(['roll', 'action'].includes(g.phase), 'Cannot play a card now')
    check(!g.devPlayed, 'Only one development card per turn')
    check(['knight', 'monopoly', 'invention', 'roadBuilding'].includes(c.card), 'Choose a playable development card')
    const n = p.devCards.findIndex(d => d.type === c.card && d.boughtTurn < g.turnNumber)
    check(n >= 0, 'You cannot play a development card bought this turn')
    if (c.card === 'invention') { const a = amount(c.resources); check(sum(a) === 2 && has(g.bank, a), 'Choose two available supply cards'); transfer(g.bank, p.hand, a) }
    if (c.card === 'monopoly') { check(resources.includes(c.resource), 'Choose a resource'); g.players.forEach((q, j) => { if (j !== i) { p.hand[c.resource] += q.hand[c.resource]; q.hand[c.resource] = 0 } }) }
    if (c.card === 'knight') { p.knights++; g.resumePhase = g.phase; g.phase = 'robber' }
    if (c.card === 'roadBuilding') {
      check(p.roads < 15, 'No road pieces remain')
      check(g.board.edges.some(e => canRoad(g, i, e.id)), 'No legal road placement')
      g.resumePhase = g.phase; g.freeRoads = 2; g.phase = 'freeRoads'
      if (!g.board.edges.some(e => canRoad(g, i, e.id))) resume(g)
    }
    p.devCards.splice(n, 1); g.devPlayed = true; g.offer = null
    return
  }
  if (op === 'roll') {
    check(g.phase === 'roll', 'Roll once at the start of your turn')
    g.dice = [dice.roll(), dice.roll()]
    const total = sum(g.dice)
    if (total === 7) {
      g.discards = {}
      g.players.forEach((q, j) => { const n = sum(q.hand); if (n > 7) g.discards[j] = Math.floor(n / 2) })
      g.resumePhase = 'action'
      g.phase = Object.keys(g.discards).length ? 'discard' : 'robber'
    } else {
      produce(g, total)
      g.phase = 'action'
    }
    return
  }
  check(g.phase === 'action', 'Complete the current phase first')
  if (op === 'city') {
    const v = g.board.vertices[c.vertex]
    check(v && v.owner === i && v.building === 'settlement' && p.cities < 4, 'Upgrade one of your settlements')
    pay(g, i, 'city'); v.building = 'city'; p.settlements--; p.cities++; g.offer = null
    return
  }
  if (op === 'buyDev') { check(g.deck.length, 'No development cards remain'); pay(g, i, 'development'); p.devCards.push({ type: g.deck.pop(), boughtTurn: g.turnNumber }); g.offer = null; return }
  if (op === 'bank') {
    check(resources.includes(c.give) && resources.includes(c.want) && c.give !== c.want, 'Choose different resources')
    const rate = tradeRate(g, i, c.give)
    check(p.hand[c.give] >= rate && g.bank[c.want] > 0, 'Insufficient cards for this trade')
    p.hand[c.give] -= rate; g.bank[c.give] += rate; p.hand[c.want]++; g.bank[c.want]--; g.offer = null
    return
  }
  if (op === 'cancel') { g.offer = null; return }
  if (op === 'end') {
    g.offer = null; g.turnNumber++; g.devPlayed = false
    if (g.paired && !g.partnerTurn) {
      g.partnerTurn = true
      g.turn = (g.mainPlayer + 3) % g.players.length
      g.phase = 'action'
    } else {
      g.mainPlayer = (g.mainPlayer + 1) % g.players.length
      g.turn = g.mainPlayer
      g.partnerTurn = false
      g.phase = 'roll'
      g.dice = null
      advanceRelayBeacon(g)
    }
    return
  }
  throw Error('Unknown action')
}

function act(game, player, command) {
  const next = structuredClone(game)
  execute(next, player, command)
  score(next)
  Object.assign(game, next)
  return game
}

function view(game, player) {
  const out = structuredClone(game)
  delete out.deck
  out.developmentRemaining = game.deck.length
  delete out.setupOrder
  out.players.forEach((p, i) => {
    p.resourceCount = sum(p.hand)
    p.devCount = p.devCards.length
    p.totalPoints = p.points + (i === player || game.winner !== null ? p.devCards.filter(c => c.type === 'victoryPoint').length : 0)
    if (i !== player && game.winner === null) { delete p.hand; delete p.devCards }
  })
  const env = MAP_ENVIRONMENTS[game.options?.environment] || MAP_ENVIRONMENTS.sea
  out.environment = env.id
  out.hudLabels = HUD_RESOURCE_LABELS
  out.supplyRelayEnabled = Boolean(game.options?.supplyRelay)
  out.relayLabel = env.ruleLabels.supply_relay
  out.tileTooltips = Object.fromEntries(
    [...resources, BARREN].map(r => [r, getTileTooltip(env.id, r)])
  )
  out.me = player
  out.legal = legal(game, player)
  out.rates = Object.fromEntries(resources.map(k => [k, tradeRate(game, player, k)]))
  return out
}

module.exports = {
  createGame,
  act,
  view,
  resources,
  BARREN,
  HUD_RESOURCE_LABELS,
  MAP_ENVIRONMENTS,
  getTileTooltip,
  selectLitRelayPlayer,
  costs,
  dice,
  legal,
  routeLength,
}
