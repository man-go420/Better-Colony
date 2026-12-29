'use strict'
// Better Colony engine — core loop, paired-turn 5–6 player support, dynamic player harbors,
// and modular 15-rule optional rules suite.
const { randomInt } = require('node:crypto')
const { createBoard } = require('./catan-board')

const resources = ['timber', 'brick', 'fiber', 'grain', 'ore']
const BARREN = 'barren'

const HUD_RESOURCE_LABELS = Object.freeze({
  timber: 'Timber',
  brick: 'Brick',
  fiber: 'Fiber',
  grain: 'Grain',
  ore: 'Rock',
})

const TEAM_COLORS = Object.freeze(['crimson', 'teal', 'gold'])

// Modular optional rules registry (easy to extend later)
const OPTIONAL_RULES = Object.freeze({
  supplyRelay:     { id: 'supplyRelay',     label: 'Supply Relay',          group: 'Core',   desc: 'Catch-up beacon highlights behind players’ harbors.' },
  dryStreakTokens: { id: 'dryStreakTokens', label: 'Dry-Streak Tokens',     group: 'Core',   desc: '+1 token on any non-7 roll with 0 yield; 3 tokens = 1 resource (cap 6).' },
  harbormaster:    { id: 'harbormaster',    label: 'Harbormaster (+2 VP)',  group: 'Core',   desc: 'Port settlement = 1 pt, city = 2 pts. First to 3 pts claims +2 VP.' },
  twinHorizons:    { id: 'twinHorizons',    label: 'Twin Horizons (2 & 12)',group: 'Core',   desc: 'Rolling 2 or 12 produces on both 2 and 12 hexes.' },
  kingOfTheHill:   { id: 'kingOfTheHill',   label: 'King of the Hill',      group: 'Core',   desc: 'Hit VP target to claim the crown; hold it back to your next main turn to win.' },
  personalReroll:  { id: 'personalReroll',  label: 'Personal Reroll',       group: 'Core',   desc: '1 once-per-game reroll token per player.' },
  crapsPoint:      { id: 'crapsPoint',      label: 'Craps: Point Loop',     group: 'Casino', desc: 'Come-Out sets a glowing Point (4/5/6/8/9/10); hitting it pays +1 bonus; 7 resets.' },
  crapsHardways:   { id: 'crapsHardways',   label: 'Craps: Hardways Bonus', group: 'Casino', desc: 'Doubles on 4, 6, 8, or 10 yield +1 extra resource.' },
  crapsPassLine:   { id: 'crapsPassLine',   label: 'Craps: Pass Line Bets', group: 'Casino', desc: 'Stake 1 resource on Pass (Point hits) or Don’t Pass (7 hits).', requires: ['crapsPoint'] },
  harborBlackjack: { id: 'harborBlackjack', label: 'Harbor Blackjack',      group: 'Casino', desc: 'Wager any 1–2 resources; 2-round cooldown; Hit/Stand/Double/Split; 2× natural BJ.' },
  highLow:         { id: 'highLow',         label: 'High / Low',            group: 'Casino', desc: 'Stake 1 resource: High (8–12), Low (2–6) pay 1:1; Lucky 7 pays 3:1.' },
  diceDuel:        { id: 'diceDuel',        label: 'All-In Dice Duel',      group: 'Casino', desc: 'Challenge another player to a 1d6 roll-off for 1–2 resources.' },
  pairedAlliances: { id: 'pairedAlliances', label: 'Paired Alliances',      group: 'Team',   desc: 'Teams of 2 (even lobbies: 4 or 6 players). Shared ports & free 1:1 trading.', evenOnly: true },
  tradePact:       { id: 'tradePact',       label: 'Temporary Trade Pact',  group: 'Team',   desc: '3-round non-aggression treaty; +1 bonus card on first trade together.' },
  bountySplit:     { id: 'bountySplit',     label: 'Bounty Split',          group: 'Team',   desc: 'Coalition against a leader within 2 VP of winning grants +1 token/resource.' },
})

const MAP_ENVIRONMENTS = Object.freeze({
  sea:       { id: 'sea',       label: 'Sea / Maritime',    ruleLabels: { supply_relay: 'Harbor Bounties' },    tileLabels: { timber: 'Pine Forest', brick: 'Terracotta Bluffs', fiber: 'Downs Pasture', grain: 'Coastal Farmland', ore: 'Quarry Peninsula', barren: 'Salt Flats' } },
  space:     { id: 'space',     label: 'Space / Orbital',   ruleLabels: { supply_relay: 'Spaceport Bounties' }, tileLabels: { timber: 'Bio-Dome Canopy', brick: 'Regolith Clay', fiber: 'Synth-Fleece Pens', grain: 'Hydroponic Fields', ore: 'Lava Rock', barren: 'Crater Wastes' } },
  volcanic:  { id: 'volcanic',  label: 'Volcanic / Forge',  ruleLabels: { supply_relay: 'Foundry Bounties' },   tileLabels: { timber: 'Ashwood Grove', brick: 'Magma Clay', fiber: 'Ember-Wool Ridge', grain: 'Basalt Terrace', ore: 'Obsidian Core', barren: 'Scorched Flats' } },
  arctic:    { id: 'arctic',    label: 'Arctic / Glacial',  ruleLabels: { supply_relay: 'Icebreaker Bounties' },tileLabels: { timber: 'Frost Pine', brick: 'Permafrost Brick', fiber: 'Tundra Fleece', grain: 'Icehouse Grain', ore: 'Glacier Ore', barren: 'Frozen Wastes' } },
  desert:    { id: 'desert',    label: 'Desert / Mirage',   ruleLabels: { supply_relay: 'Caravan Bounties' },   tileLabels: { timber: 'Oasis Palm', brick: 'Sunbaked Adobe', fiber: 'Dune Silk', grain: 'Canal Wheat', ore: 'Canyon Copper', barren: 'Shifting Dunes' } },
  jungle:    { id: 'jungle',    label: 'Jungle / Canopy',   ruleLabels: { supply_relay: 'Canopy Bounties' },    tileLabels: { timber: 'Teakwood Canopy', brick: 'River Silt', fiber: 'Moss Fiber', grain: 'Terrace Rice', ore: 'Jade Quartz', barren: 'Sinkhole Mire' } },
  steampunk: { id: 'steampunk', label: 'Steampunk / Brass', ruleLabels: { supply_relay: 'Airship Bounties' },   tileLabels: { timber: 'Boiler Timber', brick: 'Foundry Brick', fiber: 'Canvas Weave', grain: 'Greenhouse Grain', ore: 'Brass Alloy', barren: 'Cinder Yard' } },
  mycelium:  { id: 'mycelium',  label: 'Mycelium / Abyss',  ruleLabels: { supply_relay: 'Spore-Link Bounties' },tileLabels: { timber: 'Biolume Stalk', brick: 'Coral Clay', fiber: 'Spore Silk', grain: 'Kelp Grain', ore: 'Abyssal Ore', barren: 'Dead Trench' } },
  alpine:    { id: 'alpine',    label: 'Alpine / Highland', ruleLabels: { supply_relay: 'Summit Bounties' },    tileLabels: { timber: 'Cedar Ridge', brick: 'Shale Quarry', fiber: 'Highland Wool', grain: 'Valley Barley', ore: 'Peak Iron', barren: 'Scree Slope' } },
  solarpunk: { id: 'solarpunk', label: 'Solarpunk / Zenith',ruleLabels: { supply_relay: 'Beacon Bounties' },    tileLabels: { timber: 'Bamboo Spire', brick: 'Rammed Earth', fiber: 'Solar Linen', grain: 'Aero-Wheat', ore: 'Silicon Sand', barren: 'Mirror Basin' } },
})

function getTileTooltip(envId, resourceId) {
  const env = MAP_ENVIRONMENTS[envId] || MAP_ENVIRONMENTS.sea
  const biomeName = env.tileLabels[resourceId] || resourceId
  if (resourceId === BARREN) return `${biomeName} — No Yield`
  return `${biomeName} — Yields ${HUD_RESOURCE_LABELS[resourceId] || resourceId}`
}

const empty = () => Object.fromEntries(resources.map(k => [k, 0]))
const check = (v, message = 'Illegal move') => { if (!v) throw Error(message) }
const sum = o => (Array.isArray(o) ? o : Object.values(o || {})).reduce((a, b) => a + b, 0)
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
const DRY_TOKEN_COST = 3
const DRY_TOKEN_CAP = 6

// Dynamic player harbors: 1 harbor per player in the lobby (3–6 harbors)
function addPorts(board, playerCount) {
  const coast = board.edges.filter(e => e.tiles.length === 1), ordered = []
  let current = coast[0], vertex = current.vertices[0]
  while (ordered.length < coast.length) {
    ordered.push(current)
    vertex = current.vertices.find(v => v !== vertex)
    current = coast.find(e => !ordered.includes(e) && e.vertices.includes(vertex))
    if (!current) break
  }
  const count = Math.max(3, Math.min(6, playerCount || 4))
  const step = ordered.length / count
  const kinds = shuffle([null, ...resources]).slice(0, count)
  board.ports = Array.from({ length: count }, (_, i) => {
    const edgeObj = ordered[Math.floor(i * step) % ordered.length]
    return {
      id: i,
      ownerHint: i,
      edge: edgeObj.id,
      vertices: [...edgeObj.vertices],
      resource: kinds[i] === undefined ? null : kinds[i],
    }
  })
}

function normalizeRules(raw = {}, playerCount = 4) {
  const out = {}
  for (const [key, def] of Object.entries(OPTIONAL_RULES)) {
    out[key] = Boolean(raw[key])
    if (def.evenOnly && playerCount % 2 !== 0) out[key] = false
  }
  for (const [key, def] of Object.entries(OPTIONAL_RULES)) {
    if (def.requires?.some(req => !out[req])) out[key] = false
  }
  return out
}

function selectLitRelayPlayer(g) {
  if (!g.options?.supplyRelay || !g.players.length) return null
  const leaderVP = Math.max(...g.players.map(p => p.points))
  const useEarlyFallback = leaderVP === 0
  const presence = p => p.settlements + p.cities * 2 + p.roads * 0.25
  const maxPresence = useEarlyFallback ? Math.max(...g.players.map(presence)) : 0
  const eligible = g.players.map((p, idx) => ({ p, idx })).filter(({ idx }) => g.players.length === 1 || idx !== g.litRelayPlayer)
  const weighted = eligible.map(({ p, idx }) => {
    const deficit = useEarlyFallback ? Math.max(0, maxPresence - presence(p)) : Math.max(0, leaderVP - p.points)
    const weight = 1 + deficit + Math.min(p.dryRelayTurns || 0, 3) * 0.25
    return { idx, weight }
  })
  const totalWeight = weighted.reduce((n, item) => n + item.weight, 0)
  let pick = (randomInt(0, 1000000) / 1000000) * totalWeight
  for (const item of weighted) { pick -= item.weight; if (pick <= 0) return item.idx }
  return weighted[weighted.length - 1].idx
}

function advanceRelayBeacon(g) {
  if (!g.options?.supplyRelay) return
  const next = selectLitRelayPlayer(g)
  g.players.forEach((p, idx) => { p.dryRelayTurns = idx === next ? 0 : (p.dryRelayTurns || 0) + 1 })
  g.lastLitRelayPlayer = g.litRelayPlayer
  g.litRelayPlayer = next
}

// Blackjack helpers
function makeDeck() {
  const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
  const suits = ['♠', '♥', '♦', '♣']
  const d = []
  for (const s of suits) for (const r of ranks) d.push({ r, s })
  return shuffle(d)
}
function bjValue(cards) {
  let total = 0, aces = 0
  for (const c of cards) {
    if (c.r === 'A') { aces++; total += 11 }
    else if (['J', 'Q', 'K'].includes(c.r)) total += 10
    else total += Number(c.r)
  }
  while (total > 21 && aces > 0) { total -= 10; aces-- }
  return total
}

function createGame(names, options = {}) {
  check(Array.isArray(names) && names.length >= 3 && names.length <= 6, 'Better Colony needs 3 to 6 players')
  check(names.every(n => typeof n === 'string' && n.trim().length > 0 && n.length <= 18), 'Choose player names')
  const environment = Object.hasOwn(MAP_ENVIRONMENTS, options.environment) ? options.environment : 'sea'
  const rules = normalizeRules(options, names.length)
  const victoryPoints = [8, 10, 12].includes(options.victoryPoints) ? options.victoryPoints : 10
  const teams = Array.isArray(options.teams) ? options.teams : names.map((_, idx) => rules.pairedAlliances ? TEAM_COLORS[Math.floor(idx / 2) % 3] : null)
  const paired = names.length > 4, supply = paired ? 24 : 19
  const board = createBoard(names.length)
  addPorts(board, names.length)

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
    options: { environment, victoryPoints, ...rules },
    players: names.map((name, idx) => ({
      name: name.trim(),
      team: rules.pairedAlliances ? (TEAM_COLORS.includes(teams[idx]) ? teams[idx] : TEAM_COLORS[Math.floor(idx / 2) % 3]) : null,
      hand: empty(), devCards: [], knights: 0, roads: 0,
      settlements: 0, cities: 0, route: 0, harborPoints: 0, points: 0, trades: 0,
      dryRelayTurns: 0, dryTokens: 0, rerolls: rules.personalReroll ? 1 : 0,
      bjCooldown: 0,
    })),
    bank: Object.fromEntries(resources.map(k => [k, supply])),
    deck: shuffle([
      ...Array(paired ? 20 : 14).fill('knight'),
      ...Array(5).fill('victoryPoint'),
      ...Array(paired ? 3 : 2).fill('monopoly'),
      ...Array(paired ? 3 : 2).fill('invention'),
      ...Array(paired ? 3 : 2).fill('roadBuilding'),
    ]),
    turn: first, first, paired, mainPlayer: first, partnerTurn: false, initialRolls,
    phase: 'setupSettlement', setupOrder: [...order, ...order.slice().reverse()],
    setupIndex: 0, setupVertex: null, turnNumber: 0, devPlayed: false, dice: null,
    canReroll: false,
    discards: {}, offer: null, longestRoad: null, largestArmy: null, harbormaster: null,
    crownHolder: null, winner: null,
    crapsPoint: null, crapsBets: {},
    bj: null,
    duel: null,
    pacts: [],
    litRelayPlayer: null, lastLitRelayPlayer: null,
    log: ['Place two starting settlements and roads in forward, then reverse order.'],
  }
  if (rules.supplyRelay) advanceRelayBeacon(game)
  return game
}

const other = (e, v) => e.vertices.find(n => n !== v)
function sameTeam(g, a, b) {
  return g.options.pairedAlliances && a !== b && g.players[a]?.team && g.players[a].team === g.players[b]?.team
}
function hasActivePact(g, a, b) {
  return g.pacts.some(p => p.roundsLeft > 0 && ((p.a === a && p.b === b) || (p.a === b && p.b === a)))
}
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
  if (g.turn !== i || g.phase === 'finished' || g.winner !== null) return { settlements: [], roads: [], cities: [] }
  return {
    settlements: ['setupSettlement', 'action'].includes(g.phase) ? g.board.vertices.filter(v => canSettle(g, i, v.id, g.phase === 'setupSettlement')).map(v => v.id) : [],
    roads: ['setupRoad', 'action', 'freeRoads'].includes(g.phase) ? g.board.edges.filter(e => canRoad(g, i, e.id, g.phase === 'setupRoad')).map(e => e.id) : [],
    cities: g.phase === 'action' && g.players[i].cities < 4 ? g.board.vertices.filter(v => v.owner === i && v.building === 'settlement').map(v => v.id) : [],
  }
}

function transfer(from, to, amountObj) { for (const [k, n] of Object.entries(amountObj)) { from[k] -= n; to[k] += n } }
function amount(value) {
  check(value && typeof value === 'object' && !Array.isArray(value), 'Choose resources')
  const out = empty()
  for (const [k, n] of Object.entries(value)) {
    check(resources.includes(k) && Number.isSafeInteger(n) && n >= 0 && n <= 95, 'Invalid resource amount')
    out[k] = n
  }
  return out
}
const has = (hand, required) => Object.entries(required).every(([k, n]) => (hand[k] || 0) >= n)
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

function harborPointsOf(g, i) {
  const seen = new Set()
  let pts = 0
  for (const port of g.board.ports || []) {
    for (const id of port.vertices) {
      if (seen.has(id)) continue
      const v = g.board.vertices[id]
      if (v.owner === i) { seen.add(id); pts += v.building === 'city' ? 2 : 1 }
    }
  }
  return pts
}

function bonusHolder(values, holder, threshold) {
  const best = Math.max(...values); if (best < threshold) return null
  const leaders = values.map((n, i) => n === best ? i : null).filter(i => i !== null)
  if (leaders.includes(holder)) return holder
  return leaders.length === 1 ? leaders[0] : null
}

// Once every point source is exhausted, further rolls cannot change the result.
function noScoringMoves(g) {
  if (g.deck.length || g.crownHolder !== null) return false
  return g.players.every((p, i) => {
    if (p.points + p.devCards.filter(c => c.type === 'victoryPoint').length >= g.options.victoryPoints) return false
    if (p.devCards.some(c => c.type === 'knight')) return false
    if (p.cities < 4 && p.settlements) return false
    if (p.roads < 15 && g.board.edges.some(e => canRoad(g, i, e.id))) return false
    return !g.board.vertices.some(v => canSettle(g, i, v.id))
  })
}

function score(g, op, actor) {
  const full = !op || op === 'cancel' || op === 'settlement'
  g.players.forEach((p, i) => {
    if (full || (op === 'road' && i === actor)) p.route = routeLength(g, i)
    if (full || (op === 'city' && i === actor)) p.harborPoints = harborPointsOf(g, i)
  })
  g.longestRoad = bonusHolder(g.players.map(p => p.route), g.longestRoad, 5)
  g.largestArmy = bonusHolder(g.players.map(p => p.knights), g.largestArmy, 3)
  g.harbormaster = g.options.harbormaster ? bonusHolder(g.players.map(p => p.harborPoints), g.harbormaster, 3) : null

  g.players.forEach((p, i) => {
    p.points = p.settlements + p.cities * 2
      + (g.longestRoad === i ? 2 : 0)
      + (g.largestArmy === i ? 2 : 0)
      + (g.harbormaster === i ? 2 : 0)
  })

  if (g.phase.startsWith('setup') || g.winner !== null) return
  const target = g.options.victoryPoints || 10
  const p = g.players[g.turn]
  const hidden = p.devCards.filter(c => c.type === 'victoryPoint').length
  const totalVP = p.points + hidden

  if (g.options.kingOfTheHill) {
    if (g.crownHolder === g.turn && totalVP >= target && g.phase === 'roll' && op === 'end') {
      g.winner = g.turn; g.phase = 'finished'; g.offer = null
      g.log.push(`${p.name} held the crown and wins with ${totalVP} VP!`)
    } else if (g.crownHolder !== null) {
      const ch = g.players[g.crownHolder]
      if (ch.points + ch.devCards.filter(c => c.type === 'victoryPoint').length < target) {
        g.log.push(`${ch.name} lost the crown!`)
        g.crownHolder = null
      }
    }
    if (g.winner === null && g.crownHolder === null && totalVP >= target) {
      g.crownHolder = g.turn
      g.log.push(`${p.name} claimed the crown! Hold ${target} VP back to your next turn to win.`)
    }
  } else if (totalVP >= target) {
    g.winner = g.turn; g.phase = 'finished'; g.offer = null
    g.log.push(`${p.name} wins with ${totalVP} victory points!`)
  }
}

function produce(g, total, isHardway = false) {
  const nums = g.options.twinHorizons && (total === 2 || total === 12) ? [2, 12] : [total]
  const pointHit = g.options.crapsPoint && g.crapsPoint === total
  const received = g.players.map(() => 0)

  for (const resource of resources) {
    const claims = g.players.map(() => 0)
    for (const tile of g.board.tiles.filter(t => nums.includes(t.number) && t.resource === resource && t.id !== g.board.robber)) {
      for (const id of tile.vertices) {
        const v = g.board.vertices[id]
        if (v.owner !== null) {
          let qty = v.building === 'city' ? 2 : 1
          if (pointHit) qty += 1
          if (isHardway && g.options.crapsHardways && [4, 6, 8, 10].includes(total)) qty += 1
          claims[v.owner] += qty
        }
      }
    }
    const affected = claims.filter(n => n > 0).length, needed = sum(claims)
    if (needed <= g.bank[resource] || affected === 1) {
      claims.forEach((n, i) => {
        const actual = Math.min(n, g.bank[resource])
        g.bank[resource] -= actual
        g.players[i].hand[resource] += actual
        received[i] += actual
      })
    }
  }

  if (pointHit) {
    g.log.push(`Point ${total} HIT! Bonus resources paid & Point cleared.`)
    if (g.options.crapsPassLine) resolveCrapsBets(g, 'pass')
    g.crapsPoint = null
  } else if (g.options.crapsPoint && !g.crapsPoint && [4, 5, 6, 8, 9, 10].includes(total)) {
    g.crapsPoint = total
    g.log.push(`Craps Point is now ON: ${total}`)
  }

  if (isHardway && g.options.crapsHardways && [4, 6, 8, 10].includes(total)) {
    g.log.push(`Hardway ${total}! +1 bonus resource on matching tiles.`)
  }

  if (g.options.dryStreakTokens) {
    g.players.forEach((p, i) => {
      if (received[i] === 0 && p.dryTokens < DRY_TOKEN_CAP) p.dryTokens++
    })
  }
}

function resolveCrapsBets(g, winnerSide) {
  for (const [seatStr, bet] of Object.entries(g.crapsBets || {})) {
    const idx = Number(seatStr)
    const p = g.players[idx]
    if (!p) continue
    if (bet.side === winnerSide) {
      const give = Math.min(2, g.bank[bet.resource] + 1)
      p.hand[bet.resource] += Math.min(1, g.bank[bet.resource])
      g.bank[bet.resource] = Math.max(0, g.bank[bet.resource] - 1)
      g.log.push(`${p.name} won their ${winnerSide.toUpperCase()} bet (+1 ${HUD_RESOURCE_LABELS[bet.resource]})!`)
      if (give > 0) p.hand[bet.resource] += 1 // return staked card
    } else {
      g.bank[bet.resource] += 1
    }
  }
  g.crapsBets = {}
}

function tradeRate(g, i, resource) {
  const holders = [i]
  if (g.options.pairedAlliances) {
    g.players.forEach((p, j) => { if (sameTeam(g, i, j)) holders.push(j) })
  }
  let rate = 4
  for (const port of g.board.ports) {
    if (port.vertices.some(id => holders.includes(g.board.vertices[id].owner))) {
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
  check(g.winner === null && g.phase !== 'finished', 'The game has finished')
  const p = g.players[i], op = c.op

  // Out-of-turn ops
  if (g.bj?.status === 'playing') check(['bjAction', 'bjForfeit'].includes(op), 'Finish the active Blackjack hand first')
  if (op === 'crapsBet') {
    check(g.options.crapsPassLine && g.crapsPoint !== null, 'No active Craps Point to bet on')
    check(['pass', 'dontPass'].includes(c.side), 'Pick Pass or Don’t Pass')
    check(resources.includes(c.resource) && p.hand[c.resource] >= 1, 'Need 1 card to bet')
    check(!g.crapsBets[i], 'You already have an active bet')
    p.hand[c.resource] -= 1
    g.crapsBets[i] = { side: c.side, resource: c.resource }
    g.log.push(`${p.name} bet 1 ${HUD_RESOURCE_LABELS[c.resource]} on ${c.side === 'pass' ? 'Pass' : "Don't Pass"}.`)
    return
  }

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
    p.trades++; g.players[o.player].trades++
    // Trade Pact bonus
    if (g.options.tradePact) {
      const pact = g.pacts.find(pc => !pc.bonusPaid && pc.roundsLeft > 0 && ((pc.a === i && pc.b === o.player) || (pc.a === o.player && pc.b === i)))
      if (pact) {
        pact.bonusPaid = true
        for (const who of [i, o.player]) {
          const avail = resources.find(r => g.bank[r] > 0)
          if (avail) { g.bank[avail]--; g.players[who].hand[avail]++ }
        }
        g.log.push(`Trade Pact bonus paid to ${p.name} and ${g.players[o.player].name}!`)
      }
    }
    g.offer = null
    return
  }
  if (op === 'offer') {
    check(g.phase === 'action' && !g.partnerTurn, 'Player trading is only allowed during the main Action phase')
    const give = amount(c.give), want = amount(c.want)
    const target = i === g.turn ? (c.target == null ? null : c.target) : g.turn
    check(i === g.turn || c.target == null || c.target === g.turn, 'Only trade with the active player')
    check(sum(give) > 0 && sum(want) > 0 && resources.every(k => !give[k] || !want[k]), 'Trade different resources in both directions')
    check(has(p.hand, give), 'You do not have those cards')
    check(target === null || (Number.isInteger(target) && g.players[target] && target !== i), 'Choose another player')
    g.offer = { player: i, give, want, target }
    return
  }
  if (op === 'cancel' && g.offer && g.offer.player === i) { g.offer = null; return }

  // Respond to All-In Dice Duel
  if (op === 'acceptDuel') {
    check(g.duel && g.duel.target === i, 'No duel awaiting you')
    const d = g.duel
    check(has(p.hand, d.wager) && has(g.players[d.challenger].hand, d.wager), 'Insufficient cards for duel')
    let r1 = dice.roll(), r2 = dice.roll()
    if (r1 === r2) { r1 = dice.roll(); r2 = dice.roll() }
    const winIdx = r1 > r2 ? d.challenger : r2 > r1 ? d.target : -1
    if (winIdx === d.challenger) transfer(p.hand, g.players[d.challenger].hand, d.wager)
    else if (winIdx === d.target) transfer(g.players[d.challenger].hand, p.hand, d.wager)
    g.log.push(`Dice Duel: ${g.players[d.challenger].name} (${r1}) vs ${p.name} (${r2}) — ${winIdx < 0 ? 'Tie! Push.' : g.players[winIdx].name + ' wins!'}`)
    g.duel = null
    return
  }
  if (op === 'declineDuel' && g.duel && (g.duel.target === i || g.duel.challenger === i)) { g.duel = null; return }

  // Blackjack forfeit if timer expired (called by server)
  if (op === 'bjForfeit') {
    if (g.bj && g.bj.player === i) {
      g.log.push(`${p.name}'s turn timer expired during Blackjack — wager forfeited to bank.`)
      g.bj = null
    }
    return
  }

  check(i === g.turn, 'Wait for your turn')

  // Spend Dry-Streak Tokens (flat 3:1)
  if (op === 'spendTokens') {
    check(g.options.dryStreakTokens, 'Dry-Streak Tokens are not enabled')
    check(g.phase === 'action', 'Spend tokens during your action phase')
    check(p.dryTokens >= DRY_TOKEN_COST, `Need ${DRY_TOKEN_COST} Dry-Streak Tokens`)
    check(resources.includes(c.resource) && g.bank[c.resource] > 0, 'Resource unavailable in bank')
    p.dryTokens -= DRY_TOKEN_COST
    g.bank[c.resource] -= 1
    p.hand[c.resource] += 1
    g.log.push(`${p.name} spent 3 Dry-Streak Tokens for 1 ${HUD_RESOURCE_LABELS[c.resource]}.`)
    return
  }

  // Personal Reroll
  if (op === 'reroll') {
    check(g.phase === 'action' && g.options.personalReroll && p.rerolls > 0 && g.canReroll, 'No reroll available')
    p.rerolls--
    g.canReroll = false
    g.dice = [dice.roll(), dice.roll()]
    const total = sum(g.dice), hard = g.dice[0] === g.dice[1]
    g.log.push(`${p.name} used their Personal Reroll and rolled ${total}!`)
    if (total === 7) {
      if (g.options.crapsPassLine && g.crapsPoint !== null) resolveCrapsBets(g, 'dontPass')
      g.crapsPoint = null
      g.discards = {}
      g.players.forEach((q, j) => { const n = sum(q.hand); if (n > 7) g.discards[j] = Math.floor(n / 2) })
      g.resumePhase = 'action'
      g.phase = Object.keys(g.discards).length ? 'discard' : 'robber'
    } else {
      produce(g, total, hard)
      g.phase = 'action'
    }
    return
  }

  // High / Low side game
  if (op === 'highLow') {
    check(g.options.highLow && g.phase === 'action', 'High / Low unavailable right now')
    check(['high', 'low', 'seven'].includes(c.call), 'Choose High, Low, or Lucky 7')
    check(resources.includes(c.resource) && p.hand[c.resource] >= 1, 'Need 1 card to wager')
    const total = dice.roll() + dice.roll()
    const won = (c.call === 'high' && total >= 8) || (c.call === 'low' && total <= 6) || (c.call === 'seven' && total === 7)
    if (won) {
      const payout = c.call === 'seven' ? 3 : 1
      const actual = Math.min(payout, g.bank[c.resource])
      g.bank[c.resource] -= actual
      p.hand[c.resource] += actual
      g.log.push(`High/Low: ${p.name} called ${c.call.toUpperCase()} (${total}) and WON +${actual} ${HUD_RESOURCE_LABELS[c.resource]}!`)
    } else {
      p.hand[c.resource] -= 1
      g.bank[c.resource] += 1
      g.log.push(`High/Low: ${p.name} called ${c.call.toUpperCase()} (${total}) and lost 1 ${HUD_RESOURCE_LABELS[c.resource]}.`)
    }
    return
  }

  // Propose All-In Dice Duel
  if (op === 'diceDuel') {
    check(g.options.diceDuel && g.phase === 'action' && !g.duel, 'Cannot start a duel now')
    check(Number.isInteger(c.target) && c.target !== i && g.players[c.target], 'Choose another player')
    const wager = amount(c.wager)
    const count = sum(wager)
    check(count >= 1 && count <= 2 && has(p.hand, wager), 'Wager 1 or 2 cards from your hand')
    g.duel = { challenger: i, target: c.target, wager }
    g.log.push(`${p.name} challenged ${g.players[c.target].name} to an All-In Dice Duel!`)
    return
  }

  // Temporary Trade Pact
  if (op === 'tradePact') {
    check(g.options.tradePact && g.phase === 'action', 'Trade Pact unavailable')
    check(Number.isInteger(c.target) && c.target !== i && g.players[c.target], 'Choose another player')
    check(!hasActivePact(g, i, c.target), 'You already have an active Trade Pact with this player')
    g.pacts.push({ a: i, b: c.target, roundsLeft: 3, bonusPaid: false })
    g.log.push(`${p.name} and ${g.players[c.target].name} signed a 3-round Trade Pact!`)
    return
  }

  // Harbor Blackjack
  if (op === 'bjStart') {
    check(g.options.harborBlackjack && g.phase === 'action', 'Harbor Blackjack unavailable right now')
    check(!g.bj, 'Finish the active Blackjack hand first')
    check((p.bjCooldown || 0) === 0, `Blackjack cooldown: wait ${p.bjCooldown} more round(s)`)
    const wager = amount(c.wager)
    const count = sum(wager)
    check(count >= 1 && count <= 2 && has(p.hand, wager), 'Wager any 1 or 2 resource cards')
    transfer(p.hand, g.bank, wager)
    const deck = makeDeck()
    const playerCards = [deck.pop(), deck.pop()]
    const dealerCards = [deck.pop(), deck.pop()]
    g.bj = { player: i, deck, playerHands: [playerCards], handIdx: 0, wagers: [wager], dealerCards, status: 'playing', result: null, splitUsed: false }
    p.bjCooldown = 2
    if (bjValue(playerCards) === 21) settleBj(g, true)
    return
  }
  if (op === 'bjAction') {
    check(g.bj && g.bj.player === i && g.bj.status === 'playing', 'No active Blackjack hand')
    const bj = g.bj, hand = bj.playerHands[bj.handIdx], wager = bj.wagers[bj.handIdx]
    check(['hit', 'stand', 'split', 'double'].includes(c.move), 'Invalid Blackjack move')
    if (c.move === 'hit') {
      hand.push(bj.deck.pop())
      if (bjValue(hand) >= 21) advanceBjHand(g)
    } else if (c.move === 'stand') {
      advanceBjHand(g)
    } else if (c.move === 'double') {
      check(hand.length === 2 && has(p.hand, wager), 'Double requires 2 cards and matching resources in hand')
      transfer(p.hand, g.bank, wager)
      for (const r of resources) wager[r] = (wager[r] || 0) + (wager[r] || 0)
      hand.push(bj.deck.pop())
      advanceBjHand(g)
    } else if (c.move === 'split') {
      check(!bj.splitUsed && hand.length === 2 && hand[0].r === hand[1].r && has(p.hand, wager), 'Split requires a pair and matching resources')
      transfer(p.hand, g.bank, wager)
      bj.splitUsed = true
      const secondCard = hand.pop()
      bj.playerHands.push([secondCard, bj.deck.pop()])
      bj.wagers.push({ ...wager })
      hand.push(bj.deck.pop())
    }
    return
  }
  if (op === 'bjClose') { if (g.bj && g.bj.player === i && g.bj.status === 'done') g.bj = null; return }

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
    const rawVictims = [...new Set(tile.vertices.map(id => g.board.vertices[id].owner).filter(j => j !== null && j !== i && sum(g.players[j].hand) > 0 && !sameTeam(g, i, j)))]
    const victims = rawVictims.filter(j => !hasActivePact(g, i, j))
    let victim = c.victim; if (victim == null && victims.length === 1) victim = victims[0]
    check(!victims.length || victims.includes(victim), 'Choose a player on that hex to rob')
    g.board.robber = tile.id
    if (victims.length) {
      const h = g.players[victim].hand
      let pick = randomInt(sum(h))
      const k = resources.find(k => (pick -= h[k]) < 0)
      h[k]--; p.hand[k]++
      // Bounty Split coalition reward
      const targetVP = g.options.victoryPoints || 10
      if (g.options.bountySplit && g.players[victim].points >= targetVP - 2) {
        if (g.options.dryStreakTokens && p.dryTokens < DRY_TOKEN_CAP) p.dryTokens++
        else if (g.bank[k] > 0) { g.bank[k]--; p.hand[k]++ }
        g.log.push(`Bounty Split! ${p.name} robbed leader ${g.players[victim].name} and claimed a bonus.`)
      }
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
    const total = sum(g.dice), hard = g.dice[0] === g.dice[1]
    g.canReroll = g.options.personalReroll && p.rerolls > 0
    if (total === 7) {
      if (g.options.crapsPassLine && g.crapsPoint !== null) resolveCrapsBets(g, 'dontPass')
      g.crapsPoint = null
      g.discards = {}
      g.players.forEach((q, j) => { const n = sum(q.hand); if (n > 7) g.discards[j] = Math.floor(n / 2) })
      g.resumePhase = 'action'
      g.phase = Object.keys(g.discards).length ? 'discard' : 'robber'
    } else {
      produce(g, total, hard)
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
    g.duel = null; g.offer = null; g.canReroll = false; g.bj = null; g.turnNumber++; g.devPlayed = false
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
      if (g.players[g.mainPlayer].bjCooldown > 0) g.players[g.mainPlayer].bjCooldown--
      if (g.pacts.length) g.pacts = g.pacts.map(pc => pc.a === g.mainPlayer ? { ...pc, roundsLeft: pc.roundsLeft - 1 } : pc).filter(pc => pc.roundsLeft > 0)
      advanceRelayBeacon(g)
    }
    return
  }
  throw Error('Unknown action')
}

function advanceBjHand(g) {
  const bj = g.bj
  if (bj.handIdx + 1 < bj.playerHands.length) bj.handIdx++
  else settleBj(g, false)
}

function settleBj(g, natural) {
  const bj = g.bj, p = g.players[bj.player]
  if (!natural) {
    while (bjValue(bj.dealerCards) < 17) bj.dealerCards.push(bj.deck.pop())
  }
  const dVal = bjValue(bj.dealerCards)
  // Return stakes from the bank before settling, including both split hands.
  for (const wager of bj.wagers) transfer(g.bank, p.hand, wager)
  const summaries = []
  bj.playerHands.forEach((hand, idx) => {
    const pVal = bjValue(hand), wager = bj.wagers[idx]
    if (natural && pVal === 21 && dVal !== 21) {
      // 2x payout on natural Blackjack (return wager + 2x wager)
      for (const r of resources) {
        if (!wager[r]) continue
        const bonus = Math.min(wager[r] * 2, g.bank[r])
        g.bank[r] -= bonus
        p.hand[r] += bonus
      }
      summaries.push('BLACKJACK! 2× Payout!')
    } else if (pVal <= 21 && (dVal > 21 || pVal > dVal)) {
      for (const r of resources) {
        if (!wager[r]) continue
        const bonus = Math.min(wager[r], g.bank[r])
        g.bank[r] -= bonus
        p.hand[r] += bonus
      }
      summaries.push(`Win (${pVal} vs ${dVal})`)
    } else if (pVal <= 21 && pVal === dVal) {
      summaries.push(`Push (${pVal})`)
    } else {
      transfer(p.hand, g.bank, wager)
      summaries.push(pVal > 21 ? `Bust (${pVal})` : `Lose (${pVal} vs ${dVal})`)
    }
  })
  bj.status = 'done'
  bj.result = summaries.join(' · ')
  g.log.push(`Blackjack (${p.name}): ${bj.result}`)
}

// Simulations own their state and stop on any error. Live games use act for rollback.
function step(game, player, command) {
  execute(game, player, command)
  if (['road', 'city', 'settlement', 'buyDev', 'playDev', 'end', 'cancel'].includes(command.op)) {
    score(game, command.op, player)
    if (command.op === 'end' && game.winner === null && noScoringMoves(game)) {
      game.phase = 'finished'
      game.draw = true
      game.log.push('Draw: no player has a remaining way to score.')
    }
  }
}

function act(game, player, command) {
  const next = structuredClone(game)
  step(next, player, command)
  Object.assign(game, next)
  return game
}

function view(game, player) {
  const out = structuredClone(game)
  delete out.deck
  out.developmentRemaining = game.deck.length
  delete out.setupOrder
  if (out.bj) {
    out.bj = { ...out.bj }
    delete out.bj.deck
    if (out.bj.status === 'playing') out.bj.dealerCards = [out.bj.dealerCards[0], { r: '?', s: '?' }]
  }
  out.players.forEach((p, i) => {
    p.resourceCount = sum(p.hand)
    p.devCount = p.devCards.length
    p.totalPoints = p.points + (i === player || game.winner !== null ? p.devCards.filter(c => c.type === 'victoryPoint').length : 0)
    if (i !== player && game.winner === null && !game.draw) { delete p.hand; delete p.devCards }
  })
  const env = MAP_ENVIRONMENTS[game.options?.environment] || MAP_ENVIRONMENTS.sea
  out.environment = env.id
  out.hudLabels = HUD_RESOURCE_LABELS
  out.supplyRelayEnabled = Boolean(game.options?.supplyRelay)
  out.relayLabel = env.ruleLabels.supply_relay
  out.tileTooltips = Object.fromEntries([...resources, BARREN].map(r => [r, getTileTooltip(env.id, r)]))
  out.me = player
  out.legal = legal(game, player)
  out.rates = Object.fromEntries(resources.map(k => [k, tradeRate(game, player, k)]))
  return out
}

module.exports = {
  createGame, act, step, tradeRate, view, resources, BARREN, HUD_RESOURCE_LABELS,
  MAP_ENVIRONMENTS, OPTIONAL_RULES, TEAM_COLORS, normalizeRules,
  getTileTooltip, selectLitRelayPlayer, costs, dice, legal, routeLength,
}