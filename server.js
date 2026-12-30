'use strict'
const http = require('node:http'), fs = require('node:fs'), path = require('node:path')
const { randomBytes, scryptSync, timingSafeEqual } = require('node:crypto')
const engine = require('./catan-engine')
const bot = require('./bot')

const SCENE_COUNT = 31
const BOARD_STYLES = ['painterly', 'ceramic', 'cartographer', 'solarpunk', 'brass', 'linen']
const DICE_STYLES = ['classic', 'obsidian', 'teal', 'coral', 'gold', 'amethyst', 'glacier', 'ember', 'emerald', 'starlight']
const TURN_TIMERS = [0, 30, 60, 90, 120, 180]
const VP_TARGETS = [8, 10, 12]
const LOBBY_IDLE_MS = 5 * 60 * 1000
const GAME_TTL_MS = 24 * 60 * 60 * 1000
const STATE_FILE = process.env.STATE_FILE || path.join(__dirname, '.better-colony-state.json')

const rooms = new Map()
const uid = () => randomBytes(20).toString('hex')
const makeCode = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = randomBytes(4)
  return 'BC-' + [...bytes].map(b => chars[b % chars.length]).join('')
}
const uniqueCode = () => {
  for (let i = 0; i < 20; i++) {
    const c = makeCode()
    if (![...rooms.values()].some(r => r.code === c)) return c
  }
  return 'BC-' + randomBytes(3).toString('hex').toUpperCase()
}
const check = (ok, message = 'Illegal request') => { if (!ok) throw Error(message) }

// Only Host.cmd enables the protected internet mode. Guest traffic has its own
// listener, separate from the host's loopback-only browser and setup endpoints.
let hosting
function configureHosting(config) { hosting = config }

function derive(password, salt) {
  return scryptSync(password, salt, 32, {N:32768, r:8, p:3, maxmem:64*1024*1024})
}
function passwordRecord(password) {
  if (!password) return null
  const salt = randomBytes(16).toString('hex')
  return {salt, hash:derive(password,salt).toString('hex')}
}
function checkPassword(game, password) {
  if (!game.password) return
  const now = Date.now()
  game.failures = (game.failures || []).filter(t => now - t < 60000)
  check(game.failures.length < 5, 'Too many incorrect attempts. Wait a minute.')
  const valid = typeof password === 'string' && password.length <= 64 &&
    timingSafeEqual(derive(password.trim(), game.password.salt),Buffer.from(game.password.hash,'hex'))
  if (!valid) game.failures.push(now)
  check(valid, hosting ? 'Incorrect game passcode' : 'Incorrect lobby password')
}
function portraitPng(data) {
  check(typeof data === 'string' && data.length === 16384 && /^[a-zA-Z0-9+/]+$/.test(data), 'Choose a pixel captain')
  const { deflateSync, crc32 } = require('node:zlib')
  const raw = Buffer.from(data, 'base64'), rows = Buffer.alloc(64 * 193)
  for (let y = 0; y < 64; y++) raw.copy(rows, y * 193 + 1, y * 192, (y + 1) * 192)
  const word = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b }
  const chunk = (tag, b) => {
    const bytes = Buffer.concat([Buffer.from(tag), b])
    return Buffer.concat([word(b.length), bytes, word(crc32(bytes))])
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([word(64), word(64), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

let saveTimer = null
function persistNow() {
  try {
    const serialized = [...rooms.entries()].map(([id, g]) => ({
      id, room: g.room, code: g.code, keys: g.keys, players: g.players,
      art: [...g.art.entries()].map(([k, buf]) => [k, buf.toString('base64')]),
      scene: g.scene, boardStyle: g.boardStyle || 'painterly',
      isPublic: Boolean(g.isPublic), password: g.password || '',
      allowSpectators: Boolean(g.allowSpectators),
      tableName: g.tableName || '', maxPlayers: g.maxPlayers || 6,
      turnTimer: g.turnTimer || 0, autoEndTurn: Boolean(g.autoEndTurn),
      victoryPoints: g.victoryPoints || 10, turnEndsAt: g.turnEndsAt || null,
      environment: g.environment || 'sea',
      rules: g.rules || {},
      createdAt: g.createdAt || g.time, version: g.version,
      chat: g.chat, events: g.events, time: g.time, state: g.state || null,
    }))
    const tmp = STATE_FILE + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify({ savedAt: Date.now(), rooms: serialized }))
    fs.renameSync(tmp, STATE_FILE)
  } catch (e) { console.error('State save warning:', e.message) }
}
function scheduleSave() {
  if (process.env.NODE_ENV === 'test' || require.main !== module) return
  clearTimeout(saveTimer)
  saveTimer = setTimeout(persistNow, 250)
}
function loadState() {
  if (process.env.NODE_ENV === 'test' || require.main !== module) return
  if (!fs.existsSync(STATE_FILE)) return
  try {
    const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))
    if (!Array.isArray(parsed.rooms)) return
    const now = Date.now()
    for (const g of parsed.rooms) {
      const limit = g.state ? GAME_TTL_MS : LOBBY_IDLE_MS
      if (now - (g.time || 0) > limit) continue
      const restored = {
        room: g.room,
        code: typeof g.code === 'string' && g.code ? g.code : uniqueCode(),
        keys: g.keys, players: g.players,
        art: new Map((g.art || []).map(([k, b64]) => [k, Buffer.from(b64, 'base64')])),
        scene: g.scene || 0,
        boardStyle: BOARD_STYLES.includes(g.boardStyle) ? g.boardStyle : 'painterly',
        isPublic: Boolean(g.isPublic),
        password: typeof g.password === 'string' ? passwordRecord(g.password) : g.password,
        allowSpectators: Boolean(g.allowSpectators),
        tableName: typeof g.tableName === 'string' && g.tableName.trim() ? g.tableName.trim().slice(0, 28) : ((g.players?.[0]?.name || 'Host') + "'s Table"),
        maxPlayers: Number.isInteger(g.maxPlayers) && g.maxPlayers >= 3 && g.maxPlayers <= 6 ? g.maxPlayers : 6,
        turnTimer: TURN_TIMERS.includes(g.turnTimer) ? g.turnTimer : 0,
        autoEndTurn: Boolean(g.autoEndTurn),
        victoryPoints: VP_TARGETS.includes(g.victoryPoints) ? g.victoryPoints : 10,
        turnEndsAt: g.turnEndsAt || null,
        environment: Object.hasOwn(engine.MAP_ENVIRONMENTS, g.environment) ? g.environment : 'sea',
        rules: g.rules || {},
        createdAt: g.createdAt || g.time || now,
        version: g.version || 0, chat: g.chat || [], events: g.events || [],
        time: g.time || now, lastSeen: {}, liveCounts: {}, state: g.state || undefined,
      }
      rooms.set(g.id, restored)
      if (restored.state) scheduleBotStep(restored)
    }
    console.log(`Restored ${rooms.size} room(s) from disk.`)
  } catch (e) { console.error('State load warning:', e.message) }
}

function presenceList(game) {
  const now = Date.now()
  return game.players.map((p, j) => {
    const seen = game.lastSeen?.[j] || 0
    const online = p.isBot ? true : ((game.liveCounts?.[j] || 0) > 0 || (now - seen) < 12000)
    return {
      avatar: p.avatar,
      ready: p.isBot ? true : !!p.ready,
      diceColor: p.diceColor || 'classic',
      team: p.team || null,
      isBot: Boolean(p.isBot),
      difficulty: p.isBot ? (p.difficulty || 'medium') : null,
      online,
    }
  })
}

function rulesetOf(g) {
  const maxP = g.maxPlayers || 6
  return {
    environment: g.environment || 'sea',
    boardSize: maxP > 4 ? '5–6 Expansion (30 hex)' : 'Base (19 hex)',
    scene: g.scene || 0,
    boardStyle: g.boardStyle || 'painterly',
    turnTimer: g.turnTimer || 0,
    autoEndTurn: Boolean(g.autoEndTurn),
    victoryPoints: g.victoryPoints || 10,
    allowSpectators: Boolean(g.allowSpectators),
    rules: engine.normalizeRules(g.rules || {}, g.players.length || maxP),
  }
}

function publicLobbies() {
  const now = Date.now(), list = []
  for (const g of rooms.values()) {
    if (g.state || !g.isPublic || now - g.time > LOBBY_IDLE_MS) continue
    const meta = presenceList(g)
    list.push({
      room: g.room, code: g.code,
      tableName: g.tableName || ((g.players[0]?.name || 'Host') + "'s Table"),
      host: g.players[0]?.name || 'Host',
      hasPassword: Boolean(g.password),
      players: g.players.map((p, j) => ({
        name: p.name, avatar: p.avatar, ready: meta[j].ready, online: meta[j].online,
        isBot: meta[j].isBot, difficulty: meta[j].difficulty,
      })),
      playerCount: g.players.length,
      maxPlayers: g.maxPlayers || 6,
      ruleset: rulesetOf(g),
      scene: g.scene || 0,
      boardStyle: g.boardStyle || 'painterly',
      environment: g.environment || 'sea',
      supplyRelay: Boolean(g.rules?.supplyRelay),
      turnTimer: g.turnTimer || 0,
      victoryPoints: g.victoryPoints || 10,
      createdAt: g.createdAt || g.time,
      version: g.version,
    })
  }
  return list.sort((a, b) => b.createdAt - a.createdAt)
}

function findRoomByIdOrCode(idOrCode) {
  if (!idOrCode || typeof idOrCode !== 'string') return null
  if (rooms.has(idOrCode)) return rooms.get(idOrCode)
  const norm = idOrCode.trim().toUpperCase()
  for (const g of rooms.values()) if (g.code === norm) return g
  return null
}

function snapshot(game, i, key) {
  const state = game.state ? engine.view(game.state, i) : { players: game.players, turn: 0, winner: null }
  const meta = presenceList(game)
  state.players = state.players.map((p, j) => ({ ...p, ...meta[j], deals: p.trades || 0 }))
  return {
    ...state,
    room: game.room, code: game.code, key, i, version: game.version, started: !!game.state,
    scene: game.scene, boardStyle: game.boardStyle || 'painterly',
    isPublic: Boolean(game.isPublic),
    hasPassword: Boolean(game.password),
    allowSpectators: Boolean(game.allowSpectators),
    tableName: game.tableName || ((game.players[0]?.name || 'Host') + "'s Table"),
    maxPlayers: game.maxPlayers || 6,
    turnTimer: game.turnTimer || 0,
    autoEndTurn: Boolean(game.autoEndTurn),
    victoryPoints: game.victoryPoints || 10,
    turnEndsAt: game.turnEndsAt || null,
    rules: game.state ? game.state.options : engine.normalizeRules(game.rules || {}, game.players.length || game.maxPlayers),
    rawRules: game.rules || {},
    ruleset: rulesetOf(game),
    environment: game.state ? state.environment : (game.environment || 'sea'),
    supplyRelay: game.state ? Boolean(state.supplyRelayEnabled) : Boolean(game.rules?.supplyRelay),
    chat: game.chat,
    events: [...(game.state?.log || []).slice(-25).reverse(), ...game.events].slice(0, 30),
  }
}

function applySettings(game, d) {
  if (hosting) {
    check(!d.isPublic && !d.allowSpectators, 'Online tables are invite-only')
    if (game.players.length) check(d.password === undefined, 'Restart the table to change the passcode')
    else check(typeof d.password === 'string' && d.password.trim().length >= 12, 'Use a unique passcode of at least 12 characters')
  }
  if (d.isPublic !== undefined) game.isPublic = Boolean(d.isPublic)
  if (d.allowSpectators !== undefined) game.allowSpectators = Boolean(d.allowSpectators)
  if (d.autoEndTurn !== undefined) game.autoEndTurn = Boolean(d.autoEndTurn)
  if (d.password !== undefined) {
    check(typeof d.password === 'string' && d.password.length <= 64, 'Password must be 64 characters or fewer')
    game.password = passwordRecord(d.password.trim())
  }
  if (d.tableName !== undefined) {
    check(typeof d.tableName === 'string', 'Invalid table name')
    const trimmed = d.tableName.trim().slice(0, 28)
    game.tableName = trimmed || ((game.players[0]?.name || 'Host') + "'s Table")
  }
  if (d.maxPlayers !== undefined) {
    const min = Math.max(3, game.players.length)
    check(Number.isInteger(d.maxPlayers) && d.maxPlayers >= min && d.maxPlayers <= 6, `Max players must be between ${min} and 6`)
    game.maxPlayers = d.maxPlayers
  }
  if (d.turnTimer !== undefined) {
    check(TURN_TIMERS.includes(d.turnTimer), 'Invalid turn timer')
    game.turnTimer = d.turnTimer
  }
  if (d.victoryPoints !== undefined) {
    check(VP_TARGETS.includes(d.victoryPoints), 'Victory points must be 8, 10, or 12')
    game.victoryPoints = d.victoryPoints
  }
  if (d.environment !== undefined) {
    check(Object.hasOwn(engine.MAP_ENVIRONMENTS, d.environment), 'Unknown environment')
    game.environment = d.environment
  }
  game.rules ??= {}
  if (d.supplyRelay !== undefined) {
    check(typeof d.supplyRelay === 'boolean', 'Invalid Supply Relay')
    game.rules.supplyRelay = d.supplyRelay
  }
  if (d.rules && typeof d.rules === 'object') {
    for (const key of Object.keys(engine.OPTIONAL_RULES)) {
      if (d.rules[key] !== undefined) {
        if (key === "supplyRelay") check(typeof d.rules[key] === "boolean", "Invalid Supply Relay")
        game.rules[key] = Boolean(d.rules[key])
      }
    }
  }
}

function resetTurnClock(game) {
  if (!game.state || game.state.phase === 'finished' || !(game.turnTimer > 0)) { game.turnEndsAt = null; return }
  game.turnEndsAt = Date.now() + game.turnTimer * 1000
}

// Presence, chat and connections follow the player when lobby positions change.
function reindexLobby(game, oldKeys) {
  const seats = oldKeys.map(k => game.keys.indexOf(k))
  for (const prop of ['lastSeen','liveCounts','sent']) {
    const before = game[prop] || {}
    game[prop] = {}
    seats.forEach((seat, old) => {
      if (seat >= 0 && before[old] !== undefined) game[prop][seat] = before[old]
    })
  }
  game.chat = game.chat.filter(m => seats[m.i] >= 0).map(m => ({...m,i:seats[m.i]}))
}

function nextBotName(game) {
  const taken = new Set(game.players.map(p => p.name.toLowerCase()))
  for (const name of bot.BOT_NAMES) {
    if (!taken.has(name.toLowerCase())) return name
  }
  let n = 1
  while (taken.has(`bot ${n}`)) n++
  return `Bot ${n}`
}

function addBotSeat(game, difficulty = 'medium') {
  const diff = bot.BOT_DIFFICULTIES.includes(difficulty) ? difficulty : 'medium'
  const idx = game.players.length
  const name = nextBotName(game)
  game.keys.push(uid())
  game.players.push({
    name,
    avatar: null,
    ready: true,
    diceColor: DICE_STYLES[idx % DICE_STYLES.length],
    team: engine.TEAM_COLORS[Math.floor(idx / 2) % 3],
    isBot: true,
    difficulty: diff,
  })
  return name
}

function broadcast(game, payload) {
  for (const send of game.listeners || []) send(payload)
}

function scheduleBotStep(game) {
  clearTimeout(game._botTimer)
  game._botTimer = null
  const st = game.state
  if (!st || st.phase === 'finished' || !rooms.has(game.room)) return

  let chosenSeat = -1
  let chosenCmd = null
  let chosenDiff = 'medium'

  // Out-of-turn bot reactions (discards, duels, trade offers, Craps Pass Line bets)
  for (let j = 0; j < game.players.length; j++) {
    const pl = game.players[j]
    if (!pl?.isBot) continue
    const diff = pl.difficulty || 'medium'
    const cmd = bot.chooseReaction(st, j, diff, game.room)
    if (cmd) { chosenSeat = j; chosenCmd = cmd; chosenDiff = diff; break }
  }

  // Active bot turn
  if (!chosenCmd && game.players[st.turn]?.isBot) {
    const diff = game.players[st.turn].difficulty || 'medium'
    const cmd = bot.chooseCommand(st, st.turn, diff, game.room)
    if (cmd) { chosenSeat = st.turn; chosenCmd = cmd; chosenDiff = diff }
  }

  if (!chosenCmd) return

  const delay = bot.getThinkDelay(chosenDiff)
  game._botTimer = setTimeout(() => {
    game._botTimer = null
    if (!rooms.has(game.room) || !game.state || game.state.phase === 'finished') return
    const prevTurn = game.state.turn, prevPhase = game.state.phase
    try {
      engine.act(game.state, chosenSeat, chosenCmd)
    } catch (err) {
      // Safety net so a bot can never freeze a match
      if (game.state.turn === chosenSeat && game.state.phase === 'action' && chosenCmd.op !== 'end') {
        try { engine.act(game.state, chosenSeat, { op: 'end' }) } catch {}
      } else {
        return
      }
    }
    if (game.state.phase === 'finished' || game.state.turn !== prevTurn || (prevPhase === 'setupRoad' && game.state.phase === 'roll')) {
      resetTurnClock(game)
    }
    game.version++
    game.time = Date.now()
    scheduleSave()
    broadcast(game)
    scheduleBotStep(game)
  }, delay)
  game._botTimer.unref?.()
}
function play(d) {
  check(d && typeof d === 'object' && !Array.isArray(d), 'Invalid request')
  let { room, key, name, op } = d
  let game = findRoomByIdOrCode(room)
  let i = game?.keys.indexOf(key)

  if (op === 'create' || op === 'join') {
    check(typeof name === 'string' && /^[a-zA-Z0-9 _-]{1,18}$/.test(name) && name.trim(), 'Choose a name using letters and numbers')
    name = name.trim()
    if (op === 'create') {
      if (hosting) check(hosting.configured && d.hostKey === hosting.secret, 'Open the private host link')
      if (!hosting && process.env.TABLE_HOST) check(d.hostKey === process.env.TABLE_HOST, 'Open the private host link')
      check(rooms.size < 500, 'Too many tables')
      const now = Date.now()
      game = {
        room: uid(), code: uniqueCode(), keys: [], players: [], art: new Map(),
        scene: 0, boardStyle: 'painterly',
        isPublic: Boolean(d.isPublic), password: '', allowSpectators: false,
        tableName: name + "'s Table", maxPlayers: 6,
        turnTimer: 0, autoEndTurn: false, victoryPoints: 10, turnEndsAt: null,
        environment: 'sea', rules: {},
        createdAt: now, version: 0, chat: [], events: [], time: now, lastSeen: {}, liveCounts: {},
      }
      applySettings(game, d)
    } else {
      check(game && !game.state && game.players.length < (game.maxPlayers || 6), 'Room full, unavailable or already started')
      if (hosting) check(room === game.room, 'Use the private invitation link')
      checkPassword(game, d.password)
    }
    check(!game.players.some(p => p.name.toLowerCase() === name.toLowerCase()), 'Choose a unique name')
    const png = portraitPng(d.portrait)
    const avatar = uid(); game.art.set(avatar, png); key = uid(); i = game.keys.push(key) - 1
    const diceColor = DICE_STYLES.includes(d.diceColor) ? d.diceColor : DICE_STYLES[i % DICE_STYLES.length]
    const team = engine.TEAM_COLORS[Math.floor(i / 2) % 3]
    game.players.push({ name, avatar, ready: i === 0, diceColor, team })
    game.lastSeen[i] = Date.now()
    if (op === 'create') rooms.set(game.room, game)
    game.events.unshift(name + (op === 'create' ? ' opened the table' : ' joined'))
  } else {
    check(game, 'Room unavailable'); check(i >= 0, 'Invalid seat')
    game.lastSeen ??= {}; game.lastSeen[i] = Date.now()
    if (op === 'sync') {
      if (game.state) game.time = Date.now()
      return snapshot(game, i, key)
    }
    if (op === 'leave') {
      if (i === 0) {
        clearTimeout(game._botTimer)
        rooms.delete(game.room); scheduleSave()
        for (const send of game.listeners || []) send({ disbanded: true, reason: 'The host disbanded the room.' })
        return { left: true, disbanded: true }
      }
      // The engine indexes the entire board by seat. Keep an in-game seat for reconnects.
      if (game.state) return { left: true, resumable: true }
      const oldKeys = game.keys.slice()
      const [removed] = game.players.splice(i, 1); game.keys.splice(i, 1)
      reindexLobby(game,oldKeys)
      if (removed?.avatar) game.art.delete(removed.avatar)
      game.events.unshift(removed.name + ' left the room')
      game.version++; game.time = Date.now(); scheduleSave()
      for (const send of game.listeners || []) send()
      return { left: true, disbanded: false }
    }
    if (op === 'ready') {
      check(!game.state, 'Already started')
      game.players[i].ready = d.ready !== undefined ? Boolean(d.ready) : !game.players[i].ready
    } else if (op === 'diceColor') {
      // Locked once the game starts!
      check(!game.state, 'Dice color is locked once the game starts')
      check(DICE_STYLES.includes(d.diceColor), 'Unknown dice color')
      game.players[i].diceColor = d.diceColor
    } else if (op === 'team') {
      check(!game.state, 'Teams are locked once the game starts')
      const seat = (i === 0 && Number.isInteger(d.target) && game.players[d.target]?.isBot) ? d.target : i
      check(engine.TEAM_COLORS.includes(d.team), 'Choose crimson, teal, or gold')
      const count = game.players.filter((pl, idx) => idx !== seat && pl.team === d.team).length
      check(count < 2, 'That team already has 2 players')
      game.players[seat].team = d.team
    } else if (op === 'settings') {
      check(i === 0 && !game.state, 'Host only, before the game')
      applySettings(game, d)
    } else if (op === 'addBot') {
      check(i === 0 && !game.state, 'Host only, before the game')
      check(game.players.length < (game.maxPlayers || 6), 'Lobby is full')
      const diff = d.difficulty || 'medium'
      check(bot.BOT_DIFFICULTIES.includes(diff), 'Invalid bot difficulty')
      const bName = addBotSeat(game, diff)
      game.events.unshift(`${bName} (${bot.getProfile(diff).label}) added`)
    } else if (op === 'fillBots') {
      check(i === 0 && !game.state, 'Host only, before the game')
      const maxP = game.maxPlayers || 6
      check(game.players.length < maxP, 'Lobby is already full')
      const diffs = bot.BOT_DIFFICULTIES
      check(d.difficulty === undefined || d.difficulty === 'mixed' || diffs.includes(d.difficulty), 'Invalid bot difficulty')
      let added = 0
      while (game.players.length < maxP) {
        const diff = d.difficulty === 'mixed'
          ? diffs[added % diffs.length]
          : (diffs.includes(d.difficulty) ? d.difficulty : 'medium')
        addBotSeat(game, diff)
        added++
      }
      game.events.unshift(`Filled ${added} open seat${added === 1 ? '' : 's'} with bots`)
    } else if (op === 'setBotDifficulty') {
      check(i === 0 && !game.state, 'Host only, before the game')
      check(Number.isInteger(d.target) && game.players[d.target]?.isBot, 'Choose a bot seat')
      check(bot.BOT_DIFFICULTIES.includes(d.difficulty), 'Invalid bot difficulty')
      game.players[d.target].difficulty = d.difficulty
    } else if (op === 'removeBot' || op === 'kick') {
      check(i === 0 && !game.state, 'Host only, before the game')
      check(Number.isInteger(d.target) && d.target > 0 && d.target < game.players.length, 'Choose another player to remove')
      if (op === 'removeBot') check(game.players[d.target]?.isBot, 'Choose a bot seat')
      const oldKeys = game.keys.slice()
      const [removed] = game.players.splice(d.target, 1); game.keys.splice(d.target, 1)
      reindexLobby(game,oldKeys)
      game.art.delete(removed.avatar)
      game.events.unshift(removed.name + ' was removed from the lobby')
    } else if (op === 'transferHost') {
      check(!hosting, 'Online host controls stay on the host PC')
      check(i === 0 && !game.state, 'Host only, before the game')
      check(Number.isInteger(d.target) && d.target > 0 && d.target < game.players.length, 'Choose another player')
      check(!game.players[d.target]?.isBot, 'Cannot transfer host to a bot')
      const oldKeys = game.keys.slice()
      const p = game.players.splice(d.target, 1)[0], k = game.keys.splice(d.target, 1)[0]
      game.players.unshift(p); game.keys.unshift(k)
      reindexLobby(game,oldKeys)
      game.events.unshift(p.name + ' is now the host')
      i = game.keys.indexOf(key)
    } else if (op === 'chat') {
      check(typeof d.message === 'string' && d.message.trim() && d.message.length <= 160, 'Enter up to 160 characters')
      game.sent ??= {}; check(Date.now() - (game.sent[i] || 0) > 750, 'Please slow down'); game.sent[i] = Date.now()
      game.chat.push({ i, text: d.message.trim(), n: (game.chat.at(-1)?.n || 0) + 1 })
      game.chat = game.chat.slice(-40)
    } else {
      check(d.version === game.version, 'Board changed. Try again.')
      if (op === 'scene') {
        check(i === 0 && !game.state, 'Host only, before the game')
        check(Number.isInteger(d.scene) && d.scene >= 0 && d.scene < SCENE_COUNT, 'Unknown world')
        game.scene = d.scene
      } else if (op === 'boardStyle') {
        check(i === 0 && !game.state, 'Host only, before the game')
        check(BOARD_STYLES.includes(d.boardStyle), 'Unknown board style')
        game.boardStyle = d.boardStyle
      } else if (op === 'start') {
        check(i === 0 && !game.state, 'Host only')
        const env = d.environment !== undefined ? d.environment : (game.environment || 'sea')
        check(Object.hasOwn(engine.MAP_ENVIRONMENTS, env), 'Unknown environment')
        if (d.supplyRelay !== undefined) check(typeof d.supplyRelay === 'boolean', 'Invalid Supply Relay')
        game.environment = env
        if (d.soloTest && game.players.length < 3) {
          while (game.players.length < 3) addBotSeat(game, 'medium')
          game.events.unshift('Started in solo test mode with bots')
        }
        const normalized = engine.normalizeRules(game.rules || {}, game.players.length)
        if (d.supplyRelay !== undefined) normalized.supplyRelay = d.supplyRelay
        game.state = engine.createGame(game.players.map(p => p.name), {
          environment: env,
          victoryPoints: game.victoryPoints || 10,
          teams: game.players.map(p => p.team),
          ...normalized,
        })
        resetTurnClock(game)
      } else {
        check(game.state, 'Start the game first')
        const prevTurn = game.state.turn, prevPhase = game.state.phase
        engine.act(game.state, i, d)
        if (game.state.phase === 'finished' || game.state.turn !== prevTurn || (prevPhase === 'setupRoad' && game.state.phase === 'roll')) {
          resetTurnClock(game)
        }
      }
    }
  }
  game.version++; game.time = Date.now()
  scheduleSave()
  for (const send of game.listeners || []) send()
  if (game.state && op !== 'chat') scheduleBotStep(game)
  return snapshot(game, i, key)
}

// Idle lobby cleanup + Blackjack timer-forfeit check
setInterval(() => {
  const now = Date.now()
  let changed = false
  for (const [key, g] of rooms) {
    const limit = g.state ? GAME_TTL_MS : hosting ? 60*60000 : LOBBY_IDLE_MS
    if (now - g.time > limit) { clearTimeout(g._botTimer); rooms.delete(key); changed = true; continue }
    if (g.state?.bj?.status === 'playing' && g.turnEndsAt && now >= g.turnEndsAt) {
      try {
        engine.act(g.state, g.state.bj.player, { op: 'bjForfeit' })
        g.version++; g.time = now; changed = true
        for (const send of g.listeners || []) send()
        scheduleBotStep(g)
      } catch {}
    }
  }
  if (changed) scheduleSave()
}, 5000).unref()

const assets = {
  '/blackjack-table.jpg': 'image/jpeg',
  '/blackjack-vfx-sheet.png': 'image/png',
  '/card-back.png': 'image/png',
  '/cards-sheet.png': 'image/png',
  '/casino-icons-sheet.png': 'image/png',
  '/crown-shimmer-sheet.png': 'image/png',
  '/harbor-pier.png': 'image/png',
  '/rule-tokens-sheet.png': 'image/png',
  '/team-frames-sheet.png': 'image/png',
  '/alpine_highland_5x6.png': 'image/png',
  '/arctic_glacial_5x6.png': 'image/png',
  '/desert_mirage_5x6.png': 'image/png',
  '/jungle_canopy_5x6.png': 'image/png',
  '/mycelium_abyss_5x6.png': 'image/png',
  '/sea_maritime_5x6.png': 'image/png',
  '/solarpunk_zenith_5x6.png': 'image/png',
  '/space_orbital_5x6.png': 'image/png',
  '/steampunk_brass_5x6.png': 'image/png',
  '/volcanic_forge_5x6.png': 'image/png',
  '/world_06_misty_fjords.png': 'image/png',
  '/world_07_autumn_harbor.png': 'image/png',
  '/world_08_storm_coast.png': 'image/png',
  '/world_09_tropical_lagoon.png': 'image/png',
  '/world_10_bioluminescent_shore.png': 'image/png',
  '/world_11_volcanic_caldera.png': 'image/png',
  '/world_12_snowy_port.png': 'image/png',
  '/world_13_desert_oasis.png': 'image/png',
  '/world_14_mangrove_delta.png': 'image/png',
  '/world_15_moonlit_cliffs.png': 'image/png',
  '/world_16_emerald_archipelago.png': 'image/png',
  '/world_17_sunken_ruins.png': 'image/png',
  '/world_18_amber_savanna_coast.png': 'image/png',
  '/world_19_cherry_blossom_strait.png': 'image/png',
  '/world_20_aurora_cove.png': 'image/png',
  '/world_21_basalt_columns.png': 'image/png',
  '/world_22_misty_bamboo_bay.png': 'image/png',
  '/world_23_salt_flats.png': 'image/png',
  '/world_24_redwood_inlet.png': 'image/png',
  '/world_25_copper_canyon.png': 'image/png',
  '/world_26_lavender_fjord.png': 'image/png',
  '/world_27_frozen_lighthouse.png': 'image/png',
  '/world_28_lantern_harbor.png': 'image/png',
  '/world_29_jade_terraces.png': 'image/png',
  '/world_30_starlight_atoll.png': 'image/png',
  '/dice_classic_ivory.png': 'image/png',
  '/dice_coral_reef.png': 'image/png',
  '/dice_emerald_jade.png': 'image/png',
  '/dice_glacier_frost.png': 'image/png',
  '/dice_midnight_obsidian.png': 'image/png',
  '/dice_royal_amethyst.png': 'image/png',
  '/dice_sea_glass_teal.png': 'image/png',
  '/dice_starlight_chrome.png': 'image/png',
  '/dice_sunlit_gold.png': 'image/png',
  '/dice_volcanic_ember.png': 'image/png',
  '/style_better_colony_painterly.png': 'image/png',
  '/style_cartographers_ink.png': 'image/png',
  '/style_coastal_linen.png': 'image/png',
  '/style_midnight_brass.png': 'image/png',
  '/style_nordic_ceramic.png': 'image/png',
  '/style_solarpunk_glass.png': 'image/png',

  '/captain.js': 'text/javascript;charset=utf-8',
  '/harbor.webp': 'image/webp',
  '/worlds.webp': 'image/webp',
  '/terrain.webp': 'image/webp',
  '/terrain-catan.png': 'image/png',
  '/terrain-variants.jpg': 'image/jpeg',
  '/extensions-concept.jpg': 'image/jpeg',
  '/worlds-pack-1.jpg': 'image/jpeg',
  '/worlds-pack-2.jpg': 'image/jpeg',
  '/worlds-pack-3.jpg': 'image/jpeg',
  '/worlds-pack-4.jpg': 'image/jpeg',
  '/world-starlight.jpg': 'image/jpeg',
}

const server = http.createServer((req,res) => handle(req,res,false))
function createGuestServer() {
  return http.createServer((req,res) => handle(req,res,true))
}
async function handle(req, res, guest) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Frame-Options','DENY')
  res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; form-action 'self'")
  if (guest || hosting) {
    const origin = guest ? hosting?.publicURL : hosting.local
    if (!origin || req.headers.host !== new URL(origin).host ||
        (req.headers.origin && req.headers.origin !== origin)) {
      res.writeHead(403); return res.end('Access denied')
    }
    if (!guest && req.url === '/setup' && req.method === 'GET') {
      res.setHeader('Content-Type','text/html;charset=utf-8')
      return res.end(fs.readFileSync(path.join(__dirname,'host-setup.html')))
    }
  }
  if (req.method === 'GET' && req.url === '/ping') {
    res.setHeader('Content-Type', 'application/json')
    return res.end(JSON.stringify({ t: Date.now() }))
  }
  if (guest && /^\/join\/[a-f0-9]{40}$/.test(req.url)) req.url = '/'
  if (req.method === 'GET' && (req.url === '/' || Object.hasOwn(assets,req.url))) {
    const file = path.join(__dirname, req.url === '/' ? 'index.html' : req.url.slice(1))
    if (!fs.existsSync(file)) { res.statusCode = 404; return res.end('Not found') }
    res.setHeader('Content-Type', req.url === '/' ? 'text/html;charset=utf-8' : assets[req.url])
    if (hosting && req.url === '/') {
      const mode = guest ? 'guest' : 'host'
      return res.end(fs.readFileSync(file, 'utf8').replace('<html lang=en>', '<html lang=en data-hosting="' + mode + '">'))
    }
    return fs.createReadStream(file).pipe(res)
  }
  if (req.method === 'GET' && req.url === '/lobbies') {
    res.setHeader('Content-Type', 'application/json')
    return res.end(JSON.stringify({ lobbies: publicLobbies() }))
  }
  if (req.method === 'GET' && /^\/portrait\/[a-f0-9]{40}$/.test(req.url)) {
    for (const g of rooms.values()) {
      const image = g.art.get(req.url.slice(10))
      if (image) {
        res.setHeader('Content-Type', 'image/png')
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
        return res.end(image)
      }
    }
    res.statusCode = 404; return res.end()
  }
  res.setHeader('Content-Type', 'application/json')
  try {
    const setup = !guest && hosting && req.url === '/setup'
    check(req.method === 'POST' && (setup || ['/game', '/live'].includes(req.url)) && req.headers['content-type'] === 'application/json', 'Unknown endpoint')
    let body = ''
    for await (const part of req) { body += part; check(body.length < 24000, 'Request too large') }
    const d = JSON.parse(body)
    check(d && typeof d === 'object' && !Array.isArray(d), 'Invalid request')
    if (setup) {
      check(d.hostKey === hosting.secret, 'Reopen the private setup link')
      return res.end(JSON.stringify(await hosting.setup(d)))
    }
    if (hosting && !guest) check(d.op !== 'join', 'Use the email-protected invite link')
    if (guest) {
      check(d.op !== 'create' && !d.hostKey, 'Only the host PC can create tables')
      const table = rooms.get(d.room)
      check(table && table.keys[0] !== d.key, 'Use the private invitation link')
    }
    if (req.url === '/live') {
      const game = findRoomByIdOrCode(d.room), i = game?.keys.indexOf(d.key)
      check(game && i >= 0, 'Invalid seat')
      game.listeners ??= new Set(); check(game.listeners.size < 30, 'Too many open tabs')
      game.liveCounts ??= {}; game.liveCounts[i] = (game.liveCounts[i] || 0) + 1
      game.lastSeen ??= {}; game.lastSeen[i] = Date.now()
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' })
      const send = (payload) => {
        if (res.writableEnded) return
        if (res.destroyed || res.writableLength > 262144) return res.destroy()
        if (payload?.disbanded) { res.write(JSON.stringify(payload) + '\n'); return res.end() }
        const seat = game.keys.indexOf(d.key)
        if (seat < 0) return res.end(JSON.stringify({disbanded:true, reason:'You are no longer in this lobby.'}) + '\n')
        res.write(JSON.stringify(snapshot(game, seat, d.key)) + '\n')
      }
      game.listeners.add(send)
      const timer = setInterval(() => {
        if (!rooms.has(game.room)) res.end()
        else if (!res.destroyed && game.keys.includes(d.key)) { game.lastSeen[game.keys.indexOf(d.key)] = Date.now(); res.write('\n') }
      }, 15000)
      res.on('close', () => {
        clearInterval(timer); game.listeners.delete(send)
        const seat = game.keys.indexOf(d.key)
        if (seat >= 0 && game.liveCounts[seat] > 0) game.liveCounts[seat]--
        for (const fn of game.listeners) fn()
      })
      for (const fn of game.listeners) fn()
      return
    }
    res.end(JSON.stringify(play(d)))
  } catch (e) {
    res.statusCode = 400
    res.end(JSON.stringify({ error: e.message }))
  }
}
if (require.main === module) {
  loadState()
  server.listen(process.env.PORT || 3030, process.env.HOST || '127.0.0.1')
}

module.exports = { server, createGuestServer, configureHosting, play, dice: engine.dice, SCENE_COUNT, BOARD_STYLES, DICE_STYLES, TURN_TIMERS, VP_TARGETS, LOBBY_IDLE_MS, publicLobbies }
