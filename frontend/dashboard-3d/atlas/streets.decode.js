// Coordinates and elevations are local metres, XY east/north, Z up.
import { clamp, mix } from './geo.js'

export async function inflate(url) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`Street data HTTP ${r.status}`)
  const a = new Uint8Array(await r.arrayBuffer())
  if (a[0] !== 31 || a[1] !== 139) return a.buffer
  const stream = new Blob([a]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).arrayBuffer()
}

export function lampCells(bytes, cell) {
  const lamps = new Int32Array(bytes)
  const map = new Map()
  for (let i = 0; i < lamps.length; i += 2) {
    let x = lamps[i] / 10,
      y = lamps[i + 1] / 10
    let key = Math.round(x / cell) + '_' + Math.round(y / cell)
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(x, y)
  }
  return map
}

function geometry() {
  const verts = [],
    ids = []
  return {
    verts,
    ids,
    finish() {
      return {
        vertices: new Float32Array(verts),
        indices: verts.length < 65535 * 11 ? new Uint16Array(ids) : new Uint32Array(ids)
      }
    }
  }
}

function tangent(a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y
  const scale = 1 / Math.max(0.0001, Math.hypot(dx, dy))
  return { x: dx * scale, y: dy * scale }
}

function prepare(path, elev) {
  // Densified polylines follow terrain. Only control points carry intersection semantics.
  let previous = null
  for (const p of path) {
    p.z =
      elev(p.x, p.y) +
      (p.kind >= 8 ? 0.112 : p.kind === 6 || p.kind === 7 ? 0.227 : p.kind === 0 ? 0.146 : 0.189)
    p.beforeCross = p.mask & 1 ? 0 : previous ? Math.min(50, previous.beforeCross + p.d - previous.d) : 50
    p.junction = p.mask & 4 ? 0 : previous ? Math.min(50, previous.junction + p.d - previous.d) : 50
    previous = p
  }
  previous = null
  for (let i = path.length - 1; i >= 0; i--) {
    const p = path[i]
    if (previous) {
      p.beforeCross = Math.min(p.beforeCross, previous.beforeCross + previous.d - p.d)
      p.junction = Math.min(p.junction, previous.junction + previous.d - p.d)
    }
    const a = path[Math.max(0, i - 1)],
      b = path[Math.min(i + 1, path.length - 1)]
    const t = tangent(a, p),
      u = tangent(p, b)
    const dx = t.x + u.x,
      dy = t.y + u.y
    const scale = 1 / Math.max(0.01, Math.hypot(dx, dy))
    // Right-facing normal and limited mitre keep corners continuous.
    p.tx = dx * scale
    p.ty = dy * scale
    p.factor = 1 / Math.max(0.74, Math.abs((i === 0 ? u.x : t.x) * p.tx + (i === 0 ? u.y : t.y) * p.ty))
    // Sample the shoulders on cross-slopes. Limit banking around abrupt terrain changes.
    p.camber = 0
    if (!p.layer && p.kind < 8) {
      const r = p.width * 0.5 * p.factor
      const left = elev(p.x - p.ty * r, p.y + p.tx * r)
      const right = elev(p.x + p.ty * r, p.y - p.tx * r)
      p.camber = clamp((right - left) / (2 * r), -0.07, 0.07)
      p.z += clamp(Math.max(right - r * p.camber, left + r * p.camber) + 0.126 - p.z, 0, 0.19)
    }
    previous = p
  }
  for (let i = 0; i < path.length; i++) {
    const layer = path[i].layer
    if (!layer) continue
    let end = i
    while (end + 1 < path.length && path[end + 1].layer === layer) end++
    const first = path[i],
      last = path[end]
    const len = Math.max(1, last.d - first.d)
    const deck = layer === 5 ? elev(1961.26, 1166.5) + 11.4 : 0
    for (let n = i; n <= end; n++) {
      const p = path[n]
      const a = p.d - first.d
      if (layer === 5) {
        p.z = deck
        continue
      }
      const h = layer === 6 ? 9 : Math.min(6.1 * layer, len * 0.067)
      const eased = Math.min(1, Math.max(0, Math.min(a, len - a) / Math.max(12, h * 8)))
      // Without a deck survey, interpolate endpoint levels and gradually lift the span.
      p.z = Math.max(p.z, mix(first.z, last.z, a / len)) + h * eased
    }
    i = end
  }
}

// Paint in projected metres, following only tagged one-way lanes.
// Longitudinal distance is positive towards the stop line, lateral distance to the left.
function arrows(geom, source, elev) {
  const { verts, ids } = geom
  for (let i = 0; i < source.length; i += 4) {
    const x = source[i] * 0.1,
      y = source[i + 1] * 0.1,
      t = source[i + 2] * 0.001,
      code = source[i + 3]
    const c = Math.cos(t),
      s = Math.sin(t)
    const draw = (pts) => {
      const start = verts.length / 11
      for (const [u, v] of pts) {
        const X = x + u * c - v * s,
          Y = y + u * s + v * c
        verts.push(X, Y, elev(X, Y) + 0.257, 0, 0, 1, 14, 1, 0, 0, 0)
      }
      ids.push(start, start + 1, start + 2)
      if (pts.length > 3) ids.push(start, start + 2, start + 3)
    }
    draw([
      [-2.35, -0.118],
      [code & 1 ? 0.97 : 0.05, -0.118],
      [code & 1 ? 0.97 : 0.05, 0.118],
      [-2.35, 0.118]
    ])
    if (code & 1)
      draw([
        [0.84, 0.49],
        [0.84, -0.49],
        [2.12, 0]
      ])
    for (const side of [-1, 1])
      if (code & (side > 0 ? 2 : 4)) {
        draw([
          [-0.36, 0],
          [-0.045, 0],
          [0.58, 0.65 * side],
          [0.27, 0.65 * side]
        ])
        draw([
          [0.065, 0.51 * side],
          [0.91, 0.51 * side],
          [0.55, 1.08 * side]
        ])
      }
  }
}

// The guard beam and the edge of raised decks use a vertical profile.
// The roll-off at junctions keeps walking crossings flush with the road.
function edging(geom, path, section) {
  const { verts, ids } = geom
  const bridge = section.layer && section.layer !== 5
  const kind = bridge ? 13 : 12
  if (!bridge && (section.kind < 1 || section.kind > 4 || section.flags & 128 || section.layer === 5)) return
  const profile = bridge
    ? [
        [0, -0.85],
        [0.025, 0.5],
        [0.225, 0.5]
      ]
    : [
        [0, -0.045],
        [0.005, 0.112],
        [0.165, 0.112]
      ]
  for (const side of [-1, 1]) {
    for (let i = section.a; i <= section.b; i++) {
      const p = path[i]
      const base = verts.length / 11
      let taper = bridge ? 1 : clamp((Math.min(p.junction, p.beforeCross) - 1.9) / 3.2, 0, 1)
      for (let j = 0; j < profile.length; j++) {
        const [u, h] = profile[j]
        const d = (p.width * 0.5 + u) * p.factor * side
        verts.push(
          p.x + p.ty * d,
          p.y - p.tx * d,
          p.z + h * taper + p.camber * d,
          d,
          p.d,
          1,
          kind,
          1,
          p.junction,
          p.beforeCross,
          0
        )
        const k = base + j
        if (i > section.a && j > 0) ids.push(k - 4, k - 3, k - 1, k - 1, k - 3, k)
      }
    }
  }
}

function strip(geom, path, i, j, section, offset = 0, override = 0) {
  if (j <= i || section.layer === 5) return // The dedicated Świętokrzyski bridge mesh owns this deck.
  const { verts, ids } = geom
  const kind = override || section.kind
  for (let k = i; k <= j; k++) {
    const p = path[k]
    let width = override ? 0.88 : p.width * 0.5
    const lateral = offset * (p.width * 0.5 + 0.84)
    const t = p.d
    const z = p.z + (override ? -0.019 : 0)
    const id = verts.length / 11
    for (let side of [-1, 1]) {
      const d = (lateral + side * width) * p.factor
      verts.push(
        p.x + p.ty * d,
        p.y - p.tx * d,
        z + p.camber * d,
        side * width,
        t,
        width,
        kind,
        section.lanes,
        p.junction,
        p.beforeCross,
        section.flags
      )
    }
    if (k > i) ids.push(id - 2, id - 1, id, id, id - 1, id + 1)
  }
}

export function decode(buffer, ix, iy, cell, elev, lamps = [], directions = []) {
  const v = new DataView(buffer)
  const primary = geometry(),
    fine = geometry()
  const flow = [],
    signals = [],
    posts = [],
    supports = [],
    wires = []
  let cursor = 0
  const u32 = () => {
    const n = v.getUint32(cursor, true)
    cursor += 4
    return n
  }
  const u16 = () => {
    const n = v.getUint16(cursor, true)
    cursor += 2
    return n
  }
  const s16 = () => {
    const n = v.getInt16(cursor, true)
    cursor += 2
    return n
  }
  const byte = () => v.getUint8(cursor++)
  while (cursor < buffer.byteLength) {
    const uid = u32(),
      n = u16(),
      path = [],
      sections = []
    let dist = 0,
      prev = null,
      rail = false,
      motor = false,
      bus = false,
      accessible = true
    for (let s = 0; s < n; s++) {
      const count = u16(),
        kind = byte(),
        width = byte() / 10,
        lanes = byte(),
        flags = byte(),
        speed = byte(),
        layer = byte()
      const a = Math.max(0, path.length - 1)
      if (kind === 6) rail = true
      if (kind >= 1 && kind <= 5) motor = true
      if ((flags & 2) !== 0) bus = true
      if ((flags & 8) !== 0) accessible = false
      const detailed = kind === 0 || kind >= 8
      for (let j = 0; j < count; j++) {
        const x = ix * cell + s16() * 0.1,
          y = iy * cell + s16() * 0.1,
          mask = byte()
        if (prev) {
          const l = Math.hypot(x - prev.x, y - prev.y)
          if (l < 0.09) {
            prev.mask |= mask
            prev.width = (prev.width + width) * 0.5
            if (layer) prev.layer = layer
            continue
          }
          const split = Math.max(Math.ceil(l / (detailed ? 14 : 9)), (mask | prev.mask) & 5 && l > 7 ? 2 : 1)
          for (let m = 1; m < split; m++) {
            const t = m / split
            path.push({
              x: mix(prev.x, x, t),
              y: mix(prev.y, y, t),
              d: dist + l * t,
              width: mix(prev.width, width, t),
              kind,
              mask: 0,
              layer,
              lanes,
              speed
            })
          }
          dist += l
        }
        prev = { x, y, d: dist, width, kind, mask, layer, lanes, speed }
        path.push(prev)
      }
      sections.push({ a, b: path.length - 1, kind, width, lanes, flags, speed, layer })
    }
    if (path.length < 2) continue
    prepare(path, elev)
    for (const s of sections) {
      const road = s.kind >= 1 && s.kind <= 5
      strip(road || s.kind === 6 || s.kind === 7 ? primary : fine, path, s.a, s.b, s)
      if (road || s.kind === 6 || s.kind === 7) edging(s.layer ? primary : fine, path, s)
      if (road && s.flags & 16) strip(fine, path, s.a, s.b, s, -1, 8)
      if (road && s.flags & 32) strip(fine, path, s.a, s.b, s, 1, 8)
    }
    if (motor || rail) {
      let lastSignal = -1e6,
        nextWire = 0,
        nextSupport = -1e6
      for (let i = 0; i < path.length; i++) {
        const p = path[i],
          a = path[i - 1]
        if (motor && p.mask & 2 && p.d - lastSignal > 15) {
          lastSignal = p.d
          const d = p.width * 0.5 + 0.65
          signals.push(p.x + p.ty * d, p.y - p.tx * d, p.z + p.camber * d, Math.atan2(p.ty, p.tx), p.d)
        }
        if (rail && a) {
          wires.push(a.x, a.y, a.z + 5.62, p.x, p.y, p.z + 5.62)
          if (p.d >= nextWire && dist > 40) {
            supports.push(p.x + p.ty * 1.95, p.y - p.tx * 1.95, p.z, Math.atan2(p.ty, p.tx), 6.18)
            nextWire = p.d + 31
          }
        }
        if (p.layer && !rail && p.layer !== 5 && p.z - elev(p.x, p.y) > 3.6 && p.d - nextSupport > 38) {
          supports.push(p.x, p.y, p.z, Math.atan2(p.ty, p.tx), -Math.min(p.width, 10))
          nextSupport = p.d
        }
      }
    }
    if ((rail || motor) && accessible && dist > (rail ? 110 : 52)) {
      const sample = new Float32Array(path.length * 8)
      const camber = new Float32Array(path.length)
      let maxKind = 0
      for (let i = 0; i < path.length; i++) {
        const p = path[i]
        maxKind = Math.max(maxKind, p.kind)
        camber[i] = p.camber
        sample.set([p.x, p.y, p.z, p.d, p.width, p.lanes, p.speed, p.mask], i * 8)
      }
      flow.push({
        uid,
        rail,
        bus,
        oneway: !!(sections[0].flags & 1),
        kind: maxKind,
        len: dist,
        sample,
        camber
      })
    }
  }
  arrows(fine, directions, elev)
  for (let i = 0; i < lamps.length; i += 2) {
    const x = lamps[i],
      y = lamps[i + 1]
    posts.push(x, y, elev(x, y))
  }
  return {
    primary: primary.finish(),
    fine: fine.finish(),
    flow,
    signals: new Float32Array(signals),
    posts: new Float32Array(posts),
    supports: new Float32Array(supports),
    wires: new Float32Array(wires)
  }
}
