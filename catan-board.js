'use strict'
const { randomInt } = require('node:crypto')

const shuffle = a => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const corners = [[1, 1], [0, 2], [-1, 1], [-1, -1], [0, -2], [1, -1]]
const directions = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]
const tokenOrder = [5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11]
const expansionTokens = [2, 5, 4, 6, 3, 9, 8, 11, 11, 10, 6, 3, 8, 4, 8, 10, 11, 12, 10, 5, 4, 9, 5, 9, 12, 3, 2, 6]
const ART_VARIANTS = 5

function variantDrawer() {
  const bags = new Map()
  return resource => {
    let bag = bags.get(resource)
    if (!bag || !bag.length) {
      bag = shuffle(Array.from({ length: ART_VARIANTS }, (_, i) => i))
      bags.set(resource, bag)
    }
    return bag.pop()
  }
}

// Counterclockwise rings starting from a random true outer corner, skipping barren tiles when assigning discs.
function spiral(positions, cornerPick = 0) {
  let remaining = positions.slice(), path = []
  const allKeys = new Set(positions.map(([q, r]) => q + ',' + r))
  let outerStart = null
  while (remaining.length) {
    const keys = new Set(remaining.map(([q, r]) => q + ',' + r))
    const ring = remaining.filter(([q, r]) => directions.some(([dq, dr]) => !keys.has((q + dq) + ',' + (r + dr))))
    const cx = ring.reduce((n, [q, r]) => n + 2 * q + r, 0) / ring.length
    const cy = ring.reduce((n, [q, r]) => n + 3 * r, 0) / ring.length
    ring.sort((a, b) => Math.atan2(3 * b[1] - cy, 2 * b[0] + b[1] - cx) - Math.atan2(3 * a[1] - cy, 2 * a[0] + a[1] - cx))
    let start = 0
    if (outerStart === null) {
      const trueCorners = ring
        .map((p, idx) => ({ idx, deg: directions.filter(([dq, dr]) => allKeys.has((p[0] + dq) + ',' + (p[1] + dr))).length }))
        .filter(x => x.deg === 3)
      start = trueCorners.length ? trueCorners[cornerPick % trueCorners.length].idx : 0
      outerStart = ring[start]
    } else {
      start = ring.reduce((best, p, i) =>
        Math.hypot((2 * p[0] + p[1]) - (2 * outerStart[0] + outerStart[1]), 3 * (p[1] - outerStart[1])) <
        Math.hypot((2 * ring[best][0] + ring[best][1]) - (2 * outerStart[0] + outerStart[1]), 3 * (ring[best][1] - outerStart[1]))
          ? i : best, 0)
    }
    path.push(...ring.slice(start), ...ring.slice(0, start))
    const outer = new Set(ring.map(p => p.join(',')))
    remaining = remaining.filter(p => !outer.has(p.join(',')))
  }
  return path
}

function createBoard(players = 4) {
  const expanded = players > 4, positions = []
  if (expanded) {
    for (let r = -3; r <= 3; r++) for (let q = -2; q <= 3; q++) if (q + r >= -2 && q + r <= 3) positions.push([q, r])
  } else {
    for (let q = -2; q <= 2; q++) for (let r = -2; r <= 2; r++) if (Math.abs(q + r) <= 2) positions.push([q, r])
  }
  // Keep upright pointy-top 3-4-5-4-3 / 3-4-5-6-5-4-3 silhouette while randomizing which corner starts the spiral.
  const path = spiral(positions, randomInt(6))
  const tiles = [], vertices = [], edges = [], vm = new Map(), em = new Map()
  const drawVariant = variantDrawer()

  // Locked Better Colony canonical resource IDs + barren
  const terrain = shuffle(
    ['timber', 'fiber', 'grain'].flatMap(k => Array(expanded ? 6 : 4).fill(k))
      .concat(
        ['brick', 'ore'].flatMap(k => Array(expanded ? 5 : 3).fill(k)),
        Array(expanded ? 2 : 1).fill('barren')
      )
  )

  for (const [q, r] of positions) {
    const resource = terrain.pop()
    const tile = { id: tiles.length, q, r, resource, artVariant: drawVariant(resource), number: null, vertices: [], edges: [] }
    for (const [dx, dy] of corners) {
      const x = 2 * q + r + dx, y = 3 * r + dy, key = x + ',' + y
      if (!vm.has(key)) {
        vm.set(key, vertices.length)
        vertices.push({ id: vertices.length, x, y, tiles: [], edges: [], owner: null, building: null })
      }
      const v = vertices[vm.get(key)]
      v.tiles.push(tile.id)
      tile.vertices.push(v.id)
    }
    for (let i = 0; i < 6; i++) {
      const ends = [tile.vertices[i], tile.vertices[(i + 1) % 6]].sort((a, b) => a - b)
      const key = ends.join(',')
      if (!em.has(key)) {
        em.set(key, edges.length)
        const edge = { id: edges.length, vertices: ends, tiles: [], owner: null }
        edges.push(edge)
        ends.forEach(v => vertices[v].edges.push(edge.id))
      }
      const edge = edges[em.get(key)]
      edge.tiles.push(tile.id)
      tile.edges.push(edge.id)
    }
    tiles.push(tile)
  }

  let n = 0
  const numbers = expanded ? expansionTokens : tokenOrder
  for (const [q, r] of path) {
    const t = tiles.find(t => t.q === q && t.r === r)
    if (t.resource !== 'barren') t.number = numbers[n++]
  }

  return { tiles, vertices, edges, robber: tiles.find(t => t.resource === 'barren').id }
}

module.exports = { createBoard, ART_VARIANTS }