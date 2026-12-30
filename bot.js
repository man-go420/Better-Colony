'use strict'
// Better Colony — Server-side AI Bot module (5 adjustable difficulty levels)
// Supports all 15 optional rules, 3–6 players, paired turns, and dynamic harbors.
// Zero external dependencies.

const engine = require('./catan-engine')

const BOT_DIFFICULTIES = Object.freeze(['easy', 'normal', 'medium', 'hard', 'expert'])

const BOT_NAMES = Object.freeze([
  'Bot Maren',
  'Bot Bram',
  'Bot Sato',
  'Bot Vega',
  'Bot Orlov',
  'Bot Nori',
  'Bot Kael',
  'Bot Tessa',
])

const PIPS = Object.freeze({
  2: 1, 3: 2, 4: 3, 5: 4, 6: 5,
  8: 5, 9: 4, 10: 3, 11: 2, 12: 1,
})

const DIFFICULTY_PROFILES = Object.freeze({
  easy: {
    label: 'Easy',
    noise: 0.45,
    randomPickChance: 0.35,
    diversityWeight: 0.4,
    portWeight: 0.2,
    useBankTrade: false,
    maxBankTradesPerTurn: 0,
    buyDevChance: 0.15,
    playDevChance: 0.25,
    targetLeader: false,
    crownWeight: 0,
    useOptionalRules: true,
    spendTokensChance: 0.35,
    rerollWeakChance: 0.15,
    blackjackChance: 0.40,
    bjMistakeChance: 0.35,
    highLowChance: 0.45,
    luckySevenChance: 0.30,
    crapsBetChance: 0.40,
    crapsSmartSide: false,
    duelChance: 0.25,
    duelOnlyWhenBehind: false,
    pactChance: 0.10,
    pactAvoidLeader: false,
    minGambleHand: 2,
    protectBuildCards: false,
    tradeGenerosity: 1.4,
    thinkMs: [700, 1200],
  },
  normal: {
    label: 'Normal',
    noise: 0.25,
    randomPickChance: 0.15,
    diversityWeight: 1.0,
    portWeight: 0.8,
    useBankTrade: true,
    maxBankTradesPerTurn: 1,
    buyDevChance: 0.4,
    playDevChance: 0.5,
    targetLeader: false,
    crownWeight: 0,
    useOptionalRules: true,
    spendTokensChance: 0.70,
    rerollWeakChance: 0.40,
    blackjackChance: 0.30,
    bjMistakeChance: 0.18,
    highLowChance: 0.35,
    luckySevenChance: 0.18,
    crapsBetChance: 0.30,
    crapsSmartSide: false,
    duelChance: 0.20,
    duelOnlyWhenBehind: false,
    pactChance: 0.20,
    pactAvoidLeader: false,
    minGambleHand: 3,
    protectBuildCards: false,
    tradeGenerosity: 1.1,
    thinkMs: [600, 1050],
  },
  medium: {
    label: 'Medium',
    noise: 0.12,
    randomPickChance: 0.05,
    diversityWeight: 1.8,
    portWeight: 1.5,
    useBankTrade: true,
    maxBankTradesPerTurn: 2,
    buyDevChance: 0.65,
    playDevChance: 0.75,
    targetLeader: true,
    crownWeight: 8.0,
    useOptionalRules: true,
    spendTokensChance: 0.90,
    rerollWeakChance: 0.65,
    blackjackChance: 0.25,
    bjMistakeChance: 0.05,
    highLowChance: 0.25,
    luckySevenChance: 0.08,
    crapsBetChance: 0.25,
    crapsSmartSide: true,
    duelChance: 0.20,
    duelOnlyWhenBehind: false,
    pactChance: 0.30,
    pactAvoidLeader: true,
    minGambleHand: 4,
    protectBuildCards: true,
    tradeGenerosity: 0.95,
    thinkMs: [550, 950],
  },
  hard: {
    label: 'Hard',
    noise: 0.05,
    randomPickChance: 0.0,
    diversityWeight: 2.5,
    portWeight: 2.4,
    useBankTrade: true,
    maxBankTradesPerTurn: 3,
    buyDevChance: 0.85,
    playDevChance: 0.9,
    targetLeader: true,
    crownWeight: 14.0,
    useOptionalRules: true,
    spendTokensChance: 1.0,
    rerollWeakChance: 0.85,
    blackjackChance: 0.15,
    bjMistakeChance: 0.0,
    highLowChance: 0.15,
    luckySevenChance: 0.0,
    crapsBetChance: 0.20,
    crapsSmartSide: true,
    duelChance: 0.15,
    duelOnlyWhenBehind: true,
    pactChance: 0.40,
    pactAvoidLeader: true,
    minGambleHand: 5,
    protectBuildCards: true,
    tradeGenerosity: 0.8,
    thinkMs: [450, 850],
  },
  expert: {
    label: 'Expert',
    noise: 0.0,
    randomPickChance: 0.0,
    diversityWeight: 3.2,
    portWeight: 3.2,
    useBankTrade: true,
    maxBankTradesPerTurn: 5,
    buyDevChance: 1.0,
    playDevChance: 1.0,
    targetLeader: true,
    crownWeight: 20.0,
    useOptionalRules: true,
    spendTokensChance: 1.0,
    rerollWeakChance: 1.0,
    blackjackChance: 0.10,
    bjMistakeChance: 0.0,
    highLowChance: 0.10,
    luckySevenChance: 0.0,
    crapsBetChance: 0.15,
    crapsSmartSide: true,
    duelChance: 0.10,
    duelOnlyWhenBehind: true,
    pactChance: 0.45,
    pactAvoidLeader: true,
    minGambleHand: 6,
    protectBuildCards: true,
    tradeGenerosity: 0.65,
    thinkMs: [400, 750],
  },
})

const RES = engine.resources

// Bounded per-turn memory so bots roll participation chances once per turn
// and never loop infinitely on side games or bank trades.
const turnMemory = new Map()
const MAX_MEMORY_ENTRIES = 600

function getTurnMemo(game, seat, roomId = 'default') {
  const key = `${roomId}:${game.turnNumber || 0}:${game.partnerTurn ? 'p' : 'm'}:${seat}`
  let memo = turnMemory.get(key)
  if (!memo) {
    memo = {
      bankTrades: 0,
      triedHighLow: false,
      triedBj: false,
      triedDuel: false,
      triedPact: false,
      triedCraps: false,
      triedReroll: false,
    }
    turnMemory.set(key, memo)
    if (turnMemory.size > MAX_MEMORY_ENTRIES) {
      const oldest = turnMemory.keys().next().value
      turnMemory.delete(oldest)
    }
  }
  return memo
}

function getProfile(difficulty) {
  return DIFFICULTY_PROFILES[difficulty] || DIFFICULTY_PROFILES.medium
}

function getThinkDelay(difficulty) {
  const [min, max] = getProfile(difficulty).thinkMs
  return Math.floor(min + Math.random() * (max - min))
}

const empty = () => Object.fromEntries(RES.map(r => [r, 0]))
const sum = obj => Object.values(obj || {}).reduce((a, b) => a + b, 0)
const has = (hand, cost) => Object.entries(cost).every(([k, n]) => (hand?.[k] || 0) >= n)
const chance = p => p > 0 && Math.random() < p

function sameTeam(g, a, b) {
  return Boolean(g.options?.pairedAlliances && a !== b && g.players[a]?.team && g.players[a].team === g.players[b]?.team)
}

function hasActivePact(g, a, b) {
  return (g.pacts || []).some(p => p.roundsLeft > 0 && ((p.a === a && p.b === b) || (p.a === b && p.b === a)))
}

function tilePips(g, tile) {
  if (!tile || tile.resource === engine.BARREN || !tile.number) return 0
  if (g.options?.twinHorizons && (tile.number === 2 || tile.number === 12)) return 2
  return PIPS[tile.number] || 0
}

function playerTradeRate(g, i, resource) {
  const holders = [i]
  if (g.options?.pairedAlliances) {
    g.players.forEach((_, j) => { if (sameTeam(g, i, j)) holders.push(j) })
  }
  let rate = 4
  for (const port of g.board.ports || []) {
    if (port.vertices.some(id => holders.includes(g.board.vertices[id].owner))) {
      if (port.resource === null) rate = Math.min(rate, 3)
      if (port.resource === resource) rate = 2
    }
  }
  return rate
}

function ownedProduction(g, i) {
  const prod = empty()
  for (const v of g.board.vertices) {
    if (v.owner !== i) continue
    const mult = v.building === 'city' ? 2 : 1
    for (const tid of v.tiles) {
      const t = g.board.tiles[tid]
      if (t && t.resource !== engine.BARREN) prod[t.resource] += tilePips(g, t) * mult
    }
  }
  return prod
}

function pickScored(items, scoreFn, profile) {
  if (!items.length) return null
  if (profile.randomPickChance > 0 && Math.random() < profile.randomPickChance) {
    return items[Math.floor(Math.random() * items.length)]
  }
  const scored = items.map(item => {
    const base = scoreFn(item)
    const jitter = profile.noise > 0 ? (Math.random() - 0.5) * 2 * profile.noise * (Math.abs(base) + 4) : 0
    return { item, score: base + jitter }
  })
  scored.sort((a, b) => b.score - a.score)
  return scored[0].item
}

function scoreVertex(g, i, vid, profile) {
  const v = g.board.vertices[vid]
  if (!v) return -999
  const prod = ownedProduction(g, i)
  let s = 0
  const seenRes = new Set()
  const isSetup = g.phase.startsWith('setup')

  for (const tid of v.tiles) {
    const t = g.board.tiles[tid]
    if (!t || t.resource === engine.BARREN) continue
    let p = tilePips(g, t)
    if (g.options?.crapsPoint && g.crapsPoint === t.number && profile.targetLeader) p += 1.2
    s += p * 2.2
    if (!seenRes.has(t.resource)) {
      seenRes.add(t.resource)
      if (prod[t.resource] === 0) s += profile.diversityWeight * 2.5
      else if (prod[t.resource] < 3) s += profile.diversityWeight * 1.0
    }
    if (isSetup && (t.resource === 'timber' || t.resource === 'brick')) s += 0.6
    if (!isSetup && (t.resource === 'ore' || t.resource === 'grain')) s += 0.6
  }

  for (const port of g.board.ports || []) {
    if (port.vertices.includes(vid)) {
      const hmBonus = g.options?.harbormaster ? 2.0 : 0
      if (port.resource === null) s += (2.0 + hmBonus) * profile.portWeight
      else s += (1.2 + Math.min(prod[port.resource], 8) * 0.45 + hmBonus) * profile.portWeight
    }
  }
  return s
}

function scoreRoad(g, i, eid, profile) {
  const e = g.board.edges[eid]
  if (!e) return -999
  let best = 0
  for (const vid of e.vertices) {
    const v = g.board.vertices[vid]
    if (v.owner === null) {
      const blocked = v.edges.some(oe => {
        const otherV = g.board.edges[oe].vertices.find(n => n !== vid)
        return g.board.vertices[otherV].owner !== null
      })
      if (!blocked) best = Math.max(best, scoreVertex(g, i, vid, profile))
      else best = Math.max(best, 1)
    }
  }
  return best
}

function chooseRobber(g, i, profile) {
  const leaderVP = Math.max(...g.players.map((p, j) => (j === i || sameTeam(g, i, j)) ? -1 : p.points))
  const targetVP = g.options?.victoryPoints || 10
  const crown = g.options?.kingOfTheHill ? g.crownHolder : null
  const candidates = g.board.tiles.filter(t => t.id !== g.board.robber)

  const tile = pickScored(candidates, t => {
    let pips = tilePips(g, t)
    if (g.options?.crapsPoint && g.crapsPoint === t.number && profile.targetLeader) pips += 1.5
    let s = 0
    for (const vid of t.vertices) {
      const v = g.board.vertices[vid]
      if (v.owner === null) continue
      const weight = v.building === 'city' ? 2 : 1
      if (v.owner === i || sameTeam(g, i, v.owner)) {
        s -= pips * weight * 4.5
      } else {
        const opp = g.players[v.owner]
        let oppScore = pips * weight * 2.0
        if (profile.targetLeader) {
          oppScore += opp.points * 1.4
          if (opp.points === leaderVP) oppScore += 4.0
        }
        if (crown !== null && v.owner === crown && profile.crownWeight > 0) {
          oppScore += profile.crownWeight
        }
        if (sum(opp.hand) > 0 && !hasActivePact(g, i, v.owner)) oppScore += 2.5
        if (g.options?.bountySplit && opp.points >= targetVP - 2 && !hasActivePact(g, i, v.owner)) oppScore += 5.0
        s += oppScore
      }
    }
    return s
  }, profile) || candidates[0]

  const victims = [...new Set(
    tile.vertices
      .map(id => g.board.vertices[id].owner)
      .filter(j => j !== null && j !== i && !sameTeam(g, i, j) && !hasActivePact(g, i, j) && sum(g.players[j].hand) > 0)
  )]

  let victim = null
  if (victims.length) {
    victim = pickScored(victims, j => {
      const opp = g.players[j]
      let sc = (profile.targetLeader ? opp.points * 3 : 0) + sum(opp.hand) * 0.5
      if (crown !== null && j === crown) sc += profile.crownWeight
      return sc
    }, profile)
  }

  return { op: 'robber', tile: tile.id, victim }
}

function chooseDiscard(g, i, profile) {
  const count = g.discards?.[i] || 0
  if (count <= 0) return null
  const hand = { ...g.players[i].hand }
  const out = empty()
  const prod = ownedProduction(g, i)

  for (let n = 0; n < count; n++) {
    const avail = RES.filter(r => hand[r] > 0)
    if (!avail.length) break
    const pick = pickScored(avail, r => hand[r] * 2.5 + prod[r] * 0.3, profile)
    hand[pick]--
    out[pick]++
  }
  return { op: 'discard', resources: out }
}

function missingFor(hand, cost) {
  const need = []
  for (const [r, n] of Object.entries(cost)) {
    const diff = n - (hand?.[r] || 0)
    for (let k = 0; k < diff; k++) need.push(r)
  }
  return need
}

function pickSurplusResource(g, i, profile) {
  const hand = g.players[i].hand || empty()
  const avail = RES.filter(r => (hand[r] || 0) > 0)
  if (!avail.length) return null

  const reserved = empty()
  if (profile.protectBuildCards) {
    const l = engine.legal(g, i)
    const goals = []
    if (l.cities.length) goals.push(engine.costs.city)
    if (l.settlements.length) goals.push(engine.costs.settlement)
    for (const cost of goals) {
      if (missingFor(hand, cost).length <= 1) {
        for (const [r, n] of Object.entries(cost)) reserved[r] = Math.max(reserved[r], n)
        break
      }
    }
  }

  const safe = avail.filter(r => hand[r] > reserved[r])
  const pool = safe.length ? safe : (profile.protectBuildCards ? [] : avail)
  if (!pool.length) return null
  return pool.sort((a, b) => (hand[b] - reserved[b]) - (hand[a] - reserved[a]))[0]
}

function buildWager(g, i, profile, maxCards = 2) {
  const hand = { ...(g.players[i].hand || empty()) }
  const wager = empty()
  const total = sum(hand)
  const targetCount = maxCards >= 2 && total >= profile.minGambleHand + 3 && chance(0.4) ? 2 : 1

  for (let n = 0; n < targetCount; n++) {
    const r = pickSurplusResource({ ...g, players: g.players.map((p, idx) => idx === i ? { ...p, hand } : p) }, i, profile)
    if (!r) break
    hand[r]--
    wager[r]++
  }
  return sum(wager) > 0 ? wager : null
}

function pickBankTrade(g, i, profile) {
  if (!profile.useBankTrade) return null
  const p = g.players[i]
  const l = engine.legal(g, i)

  const goals = []
  if (l.cities.length) goals.push(engine.costs.city)
  if (l.settlements.length) goals.push(engine.costs.settlement)
  if (l.roads.length && p.roads < 15) goals.push(engine.costs.road)
  if (g.deck.length > 0 && profile.buyDevChance >= 0.4) goals.push(engine.costs.development)

  for (const cost of goals) {
    const miss = missingFor(p.hand, cost)
    if (miss.length === 1 && g.bank[miss[0]] > 0) {
      const want = miss[0]
      for (const give of RES) {
        if (give === want) continue
        const rate = playerTradeRate(g, i, give)
        const reserve = cost[give] || 0
        if ((p.hand[give] || 0) - reserve >= rate) {
          return { op: 'bank', give, want }
        }
      }
    }
  }
  return null
}

function pickMostNeededResource(g, i) {
  const p = g.players[i]
  const l = engine.legal(g, i)
  const goals = []
  if (l.cities.length) goals.push(engine.costs.city)
  if (l.settlements.length) goals.push(engine.costs.settlement)
  goals.push(engine.costs.road, engine.costs.development)
  for (const cost of goals) {
    const miss = missingFor(p.hand, cost).filter(r => g.bank[r] > 0)
    if (miss.length) return miss[0]
  }
  return RES.find(r => g.bank[r] > 0) || null
}

function chooseDevCard(g, i, profile) {
  const p = g.players[i]
  if (g.devPlayed || !['roll', 'action'].includes(g.phase)) return null
  if (Math.random() > profile.playDevChance) return null

  const playable = p.devCards.filter(d => d.type !== 'victoryPoint' && d.boughtTurn < g.turnNumber)
  if (!playable.length) return null

  const knight = playable.find(d => d.type === 'knight')
  if (knight) {
    const robbedUs = g.board.tiles[g.board.robber]?.vertices.some(vid => g.board.vertices[vid].owner === i)
    const crownDanger = g.options?.kingOfTheHill && g.crownHolder !== null && g.crownHolder !== i && !sameTeam(g, i, g.crownHolder)
    if (robbedUs || crownDanger || (profile.targetLeader && p.knights >= 1)) {
      return { op: 'playDev', card: 'knight' }
    }
  }

  if (g.phase !== 'action') return null

  const rb = playable.find(d => d.type === 'roadBuilding')
  if (rb && p.roads < 14 && engine.legal(g, i).roads.length > 0) {
    return { op: 'playDev', card: 'roadBuilding' }
  }

  const inv = playable.find(d => d.type === 'invention')
  if (inv) {
    const r1 = pickMostNeededResource(g, i)
    if (r1) {
      const r2 = RES.find(r => g.bank[r] > (r === r1 ? 1 : 0)) || r1
      if (g.bank[r1] >= (r1 === r2 ? 2 : 1) && g.bank[r2] >= 1) {
        const res = empty()
        res[r1]++; res[r2]++
        return { op: 'playDev', card: 'invention', resources: res }
      }
    }
  }

  const mono = playable.find(d => d.type === 'monopoly')
  if (mono) {
    const bestRes = pickMostNeededResource(g, i)
    if (bestRes) return { op: 'playDev', card: 'monopoly', resource: bestRes }
  }

  return null
}

// --- Personal Reroll helper ---
function shouldReroll(g, i, profile) {
  const p = g.players[i]
  if (!profile.useOptionalRules || !g.options?.personalReroll || !g.canReroll || p.rerolls <= 0) return false
  const total = (g.dice?.[0] || 0) + (g.dice?.[1] || 0)

  if (g.phase === 'action' && (total === 2 || total === 12) && !g.options.twinHorizons && sum(p.hand) <= 2) {
    return chance(profile.rerollWeakChance)
  }

  return false
}

// --- Harbor Blackjack basic strategy ---
function cardVal(c) {
  if (!c || !c.r || c.r === '?') return 0
  if (c.r === 'A') return 11
  if (['J', 'Q', 'K'].includes(c.r)) return 10
  return Number(c.r) || 0
}

function bjStats(cards) {
  let total = 0, aces = 0
  for (const c of cards) {
    const v = cardVal(c)
    total += v
    if (c.r === 'A') aces++
  }
  while (total > 21 && aces > 0) { total -= 10; aces-- }
  return { total, soft: aces > 0 }
}

function chooseBlackjackMove(g, i, profile) {
  const bj = g.bj
  if (!bj || bj.player !== i) return null
  if (bj.status === 'done') return { op: 'bjClose' }
  if (bj.status !== 'playing') return null

  const p = g.players[i]
  const hand = bj.playerHands[bj.handIdx]
  const wager = bj.wagers[bj.handIdx]
  const dealerUp = cardVal(bj.dealerCards[0]) || 6
  const { total, soft } = bjStats(hand)

  // Occasional sloppy play for lower difficulties
  if (chance(profile.bjMistakeChance)) {
    if (total <= 11) return { op: 'bjAction', move: 'hit' }
    if (total >= 19) return { op: 'bjAction', move: 'stand' }
    return { op: 'bjAction', move: chance(0.5) ? 'hit' : 'stand' }
  }

  // Split pairs when advantageous
  if (!bj.splitUsed && hand.length === 2 && hand[0].r === hand[1].r && has(p.hand, wager)) {
    const r = hand[0].r
    if (r === 'A' || r === '8' || (['2', '3', '6', '7', '9'].includes(r) && dealerUp >= 2 && dealerUp <= 6)) {
      return { op: 'bjAction', move: 'split' }
    }
  }

  // Double down on strong totals
  if (hand.length === 2 && has(p.hand, wager)) {
    if (total === 11 || (total === 10 && dealerUp <= 9) || (total === 9 && dealerUp >= 3 && dealerUp <= 6)) {
      return { op: 'bjAction', move: 'double' }
    }
  }

  if (soft) {
    if (total <= 17) return { op: 'bjAction', move: 'hit' }
    if (total === 18 && dealerUp >= 9) return { op: 'bjAction', move: 'hit' }
    return { op: 'bjAction', move: 'stand' }
  }

  if (total >= 17) return { op: 'bjAction', move: 'stand' }
  if (total >= 13 && dealerUp >= 2 && dealerUp <= 6) return { op: 'bjAction', move: 'stand' }
  if (total === 12 && dealerUp >= 4 && dealerUp <= 6) return { op: 'bjAction', move: 'stand' }
  return { op: 'bjAction', move: 'hit' }
}

/**
 * Out-of-turn reactions (discards on 7, incoming trade offers, duels, Craps Pass Line bets).
 */
function chooseReaction(game, i, difficulty = 'medium', roomId = 'default') {
  if (!game || game.winner !== null) return null
  const profile = getProfile(difficulty)
  const p = game.players[i]
  if (!p) return null
  const memo = getTurnMemo(game, i, roomId)

  if (game.phase === 'discard' && game.discards?.[i] > 0) {
    return chooseDiscard(game, i, profile)
  }

  if (game.duel && game.duel.target === i) {
    if (!has(p.hand, game.duel.wager)) return { op: 'declineDuel' }
    const leaderVP = Math.max(...game.players.map(q => q.points))
    const accept = p.points < leaderVP - 1 ? chance(0.65) : chance(profile.tradeGenerosity - 0.5)
    return { op: accept ? 'acceptDuel' : 'declineDuel' }
  }

  if (game.phase === 'action' && !game.partnerTurn && game.offer && game.offer.player !== i) {
    const o = game.offer
    if (o.target !== null && o.target !== i) return null
    if (!has(p.hand, o.want)) return null
    const wantCount = sum(o.want)
    const giveCount = sum(o.give)
    if (sameTeam(game, i, o.player) && giveCount >= wantCount) return { op: 'accept' }
    if (giveCount / Math.max(1, wantCount) >= (1 / profile.tradeGenerosity)) {
      return { op: 'accept' }
    }
  }

  // Optional: Craps Pass Line side bet
  if (
    profile.useOptionalRules &&
    game.options?.crapsPassLine &&
    game.crapsPoint !== null &&
    !game.crapsBets?.[i] &&
    !game.partnerTurn &&
    !memo.triedCraps &&
    game.phase === 'action' &&
    sum(p.hand) >= profile.minGambleHand
  ) {
    memo.triedCraps = true
    if (chance(profile.crapsBetChance)) {
      const resource = pickSurplusResource(game, i, profile)
      if (resource) {
        // In 2d6 craps, 7 is always more likely than any single Point, so smart bots lean Don't Pass
        const side = profile.crapsSmartSide ? (chance(0.75) ? 'dontPass' : 'pass') : (chance(0.5) ? 'pass' : 'dontPass')
        return { op: 'crapsBet', side, resource }
      }
    }
  }

  return null
}

/**
 * Active-turn decision for a bot seat.
 */
function chooseCommand(game, i, difficulty = 'medium', roomId = 'default') {
  if (!game || game.winner !== null || game.turn !== i) return null
  const profile = getProfile(difficulty)
  const p = game.players[i]
  const l = engine.legal(game, i)
  const memo = getTurnMemo(game, i, roomId)

  // The engine permits rerolls only in the action phase.
  if (game.phase === 'action' && !memo.triedReroll && game.canReroll && p.rerolls > 0) {
    memo.triedReroll = true
    if (shouldReroll(game, i, profile)) return { op: 'reroll' }
  }

  if (game.phase === 'setupSettlement') {
    const vertex = pickScored(l.settlements, v => scoreVertex(game, i, v, profile), profile)
    return vertex !== null ? { op: 'settlement', vertex } : null
  }

  if (game.phase === 'setupRoad' || game.phase === 'freeRoads') {
    if (!l.roads.length) return game.phase === 'freeRoads' ? { op: 'finishRoads' } : null
    const edge = pickScored(l.roads, e => scoreRoad(game, i, e, profile), profile)
    return edge !== null ? { op: 'road', edge } : null
  }

  if (game.phase === 'discard') {
    return (game.discards?.[i] || 0) > 0 ? chooseDiscard(game, i, profile) : null
  }

  if (game.phase === 'robber') {
    return chooseRobber(game, i, profile)
  }

  if (game.phase === 'roll') {
    const dev = chooseDevCard(game, i, profile)
    if (dev) return dev
    return { op: 'roll' }
  }

  if (game.phase !== 'action') return null

  // Always finish or close an active Harbor Blackjack hand before anything else
  if (game.bj && game.bj.player === i) {
    return chooseBlackjackMove(game, i, profile)
  }

  // Optional: Spend Dry-Streak Tokens (flat 3:1)
  if (profile.useOptionalRules && game.options?.dryStreakTokens && (p.dryTokens || 0) >= 3 && chance(profile.spendTokensChance)) {
    const need = pickMostNeededResource(game, i)
    if (need) return { op: 'spendTokens', resource: need }
  }

  // 1. Build City
  if (l.cities.length && has(p.hand, engine.costs.city)) {
    const vertex = pickScored(l.cities, v => scoreVertex(game, i, v, profile), profile)
    if (vertex !== null) return { op: 'city', vertex }
  }

  // 2. Build Settlement
  if (l.settlements.length && has(p.hand, engine.costs.settlement)) {
    const vertex = pickScored(l.settlements, v => scoreVertex(game, i, v, profile), profile)
    if (vertex !== null) return { op: 'settlement', vertex }
  }

  // 3. Play Development Card
  const dev = chooseDevCard(game, i, profile)
  if (dev) return dev

  // 4. Build Road
  if (l.roads.length && has(p.hand, engine.costs.road)) {
    const shouldBuildRoad = l.settlements.length === 0 || sum(p.hand) >= 6 || Math.random() < 0.65
    if (shouldBuildRoad) {
      const edge = pickScored(l.roads, e => scoreRoad(game, i, e, profile), profile)
      if (edge !== null) return { op: 'road', edge }
    }
  }

  // 5. Buy Development Card
  if (game.deck.length > 0 && has(p.hand, engine.costs.development) && Math.random() < profile.buyDevChance) {
    return { op: 'buyDev' }
  }

  // 6. Bank / Port Trade (capped per turn)
  if (memo.bankTrades < profile.maxBankTradesPerTurn) {
    const trade = pickBankTrade(game, i, profile)
    if (trade) {
      memo.bankTrades++
      return trade
    }
  }

  // 7. Optional Main-Turn Side Games & Politics (skipped on 5–6 player partner turns)
  if (profile.useOptionalRules && !game.partnerTurn) {
    const handCount = sum(p.hand)
    const leaderVP = Math.max(...game.players.map((q, j) => (j === i || sameTeam(game, i, j)) ? -1 : q.points))

    // Temporary Trade Pact
    if (game.options?.tradePact && !memo.triedPact) {
      memo.triedPact = true
      if (chance(profile.pactChance)) {
        const targets = game.players
          .map((q, j) => ({ q, j }))
          .filter(({ j }) => j !== i && !sameTeam(game, i, j) && !hasActivePact(game, i, j))
          .filter(({ q }) => !profile.pactAvoidLeader || q.points < leaderVP)
        if (targets.length) {
          const pick = targets[Math.floor(Math.random() * targets.length)]
          return { op: 'tradePact', target: pick.j }
        }
      }
    }

    // Harbor Blackjack
    if (game.options?.harborBlackjack && !game.bj && (p.bjCooldown || 0) === 0 && !memo.triedBj && handCount >= profile.minGambleHand) {
      memo.triedBj = true
      if (chance(profile.blackjackChance)) {
        const wager = buildWager(game, i, profile, 2)
        if (wager) return { op: 'bjStart', wager }
      }
    }

    // High / Low
    if (game.options?.highLow && !memo.triedHighLow && handCount >= profile.minGambleHand) {
      memo.triedHighLow = true
      if (chance(profile.highLowChance)) {
        const resource = pickSurplusResource(game, i, profile)
        if (resource) {
          const call = chance(profile.luckySevenChance) ? 'seven' : (chance(0.5) ? 'high' : 'low')
          return { op: 'highLow', call, resource }
        }
      }
    }

    // Initiate All-In Dice Duel
    if (game.options?.diceDuel && !game.duel && !memo.triedDuel && handCount >= profile.minGambleHand) {
      memo.triedDuel = true
      const behind = p.points < leaderVP
      if ((!profile.duelOnlyWhenBehind || behind) && chance(profile.duelChance)) {
        const wager = buildWager(game, i, profile, 1)
        const targets = game.players
          .map((q, j) => ({ q, j }))
          .filter(({ q, j }) => j !== i && !sameTeam(game, i, j) && !hasActivePact(game, i, j) && sum(q.hand) >= 1)
        if (wager && targets.length) {
          const pick = targets[Math.floor(Math.random() * targets.length)]
          return { op: 'diceDuel', target: pick.j, wager }
        }
      }
    }
  }

  return { op: 'end' }
}

module.exports = {
  BOT_DIFFICULTIES,
  DIFFICULTY_PROFILES,
  BOT_NAMES,
  getProfile,
  getThinkDelay,
  chooseCommand,
  chooseReaction,
}
