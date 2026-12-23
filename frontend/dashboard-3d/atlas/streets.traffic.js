import * as T from 'three'
import { clamp, mix } from './geo.js'

const palette = [
  0xe9e9e5, 0xc3c5c6, 0xc6cbcf, 0x535e66, 0x2a3139, 0x192230, 0xe6e1d8, 0x15233c, 0x6a6e71, 0x323539,
  0xedece8, 0x41586c, 0x9c2324, 0x145276, 0x526554, 0x747676, 0x222228, 0x801f22
]
const phases = [0, 5.75, 11.5, 17.25, 23]
const sets = ['tram', 'articulated', 'collector', 'articulated', 'trailer']
const limits = {
  sedan: 115,
  estate: 87,
  distant: 1050,
  bus: 65,
  tram: 38,
  articulated: 76,
  collector: 38,
  trailer: 38,
  contact: 1100
}
function seeded(uid) {
  let x = (uid ^ 0x7f6a63) | 0
  return () => {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    return (x >>> 0) / 4294967296
  }
}

function laneFlow(f, dir, lane, rand) {
  const s = f.sample,
    stops = []
  const spacing = f.rail ? 840 : f.kind >= 5 ? 72 : f.kind >= 3 ? 49 : f.kind === 2 ? 68 : 159
  const count = Math.floor(f.len / spacing + rand())
  if (count === 0) return null
  const actors = []
  let last = -1e6
  for (let i = dir === 1 ? 0 : s.length - 8; dir === 1 ? i < s.length : i >= 0; i += 8 * dir) {
    const flags = s[i + 7]
    if (!(flags & 10)) continue
    const j = i === 0 ? 8 : i - 8
    const d = dir === 1 ? s[i + 3] : f.len - s[i + 3]
    if (d < 9 || d > f.len - 6 || d - last < 18) continue
    const vertical = Math.abs(s[i] - s[j]) < Math.abs(s[i + 1] - s[j + 1])
    const stop = (flags & 8) !== 0
    if (flags & 2 || (stop && (f.rail || f.bus))) {
      stops.push({ d, vertical, stop, signal: (flags & 2) !== 0 })
      last = d
    }
  }
  const phase = 0.12 + 0.76 * rand()
  let prevBus = -1e6
  for (let k = 0; k < count; k++) {
    const d = ((k + phase + 0.22 * (rand() - 0.5)) * f.len) / count
    const bus = !f.rail && f.bus && lane === 0 && d - prevBus > 272 && rand() < 0.11 && f.len > 136
    if (bus) prevBus = d
    const type = f.rail ? 'tram' : bus ? 'bus' : rand() < 0.29 ? 'estate' : 'sedan'
    const l = f.rail ? 28.7 : bus ? 11.9 : 4.48
    actors.push({
      d,
      v: 0,
      ratio: 0.7 + 0.23 * rand(),
      l,
      type,
      bus,
      colour: palette[Math.floor(rand() * palette.length)],
      offset: null,
      dwell: 0,
      lastStop: null,
      initial: true
    })
  }
  return { dir, lane, stops, actors, oneway: f.oneway }
}

export function prepareFlows(raw) {
  const paths = []
  for (let f of raw) {
    const rand = seeded(f.uid)
    if (f.rail && f.len < 250) continue
    let lanes = 7
    const s = f.sample
    let x0 = 1e8,
      y0 = 1e8,
      x1 = -1e8,
      y1 = -1e8
    for (let i = 0; i < s.length; i += 8) {
      lanes = Math.min(lanes, s[i + 5])
      x0 = Math.min(x0, s[i])
      x1 = Math.max(x1, s[i])
      y0 = Math.min(y0, s[i + 1])
      y1 = Math.max(y1, s[i + 1])
    }
    const tracks = []
    const n = f.rail ? 1 : Math.max(1, Math.min(f.oneway ? lanes : Math.floor(lanes / 2), 3))
    for (let dir of f.oneway ? [1] : [1, -1]) {
      for (let j = 0; j < n; j++) {
        const t = laneFlow(f, dir, j, rand)
        if (t) tracks.push(t)
      }
    }
    if (tracks.length) {
      const sphere = new T.Sphere(
        new T.Vector3((x0 + x1) / 2, (y0 + y1) / 2, s[2]),
        Math.hypot(x1 - x0, y1 - y0) / 2 + 42
      )
      paths.push({ tracks, s, len: f.len, rail: f.rail, sphere, camber: f.camber })
    }
  }
  return paths
}

// Apply the same phase at successive intersections on a corridor. The
// opposing orientation starts half a cycle later. Phases are illustrative.
function proceed(st, time) {
  return (time + (st.vertical ? 18 : 0)) % 36 < 18
}
function step(path, track, c, leader, gap, speed, dt, time) {
  let room = gap,
    stopNow = null
  for (const st of track.stops) {
    if (st.d < c.d - 0.5) continue
    const transit = st.stop && (c.bus || path.rail) && c.lastStop !== st
    const signal = st.signal && !proceed(st, time)
    if (!signal && !transit) continue
    const target = st.d - (signal ? 3.68 : 0) - c.l * 0.5
    if (target < c.d - 0.22) continue
    if (target - c.d < room) {
      room = target - c.d
      if (transit) stopNow = st
    }
    break
  }
  if (stopNow && room <= 0.17) {
    c.dwell += dt
    if (c.dwell > (path.rail ? 7 : 4)) {
      c.lastStop = stopNow
      c.dwell = 0
    }
  }
  const vmax = (speed * c.ratio) / 3.6
  const braking = path.rail ? 1.18 : c.bus ? 1.72 : 3.0
  const cruise = Math.max(0, room === gap ? Math.min(vmax, (gap - 0.56) * 0.74 + leader.v * 0.36) : vmax)
  const desired = Math.min(cruise, Math.sqrt(Math.max(0, 2 * braking * room)))
  if (c.initial) {
    c.v = desired
    c.initial = false
  }
  c.braking = c.v < 0.6 || desired < c.v - 0.32
  c.v += clamp(desired - c.v, -braking * 1.35 * dt, (c.bus || path.rail ? 0.97 : 2.1) * dt)
  c.d += Math.max(0, Math.min(c.v * dt, room))
  if (c.d >= path.len) {
    c.d -= path.len
    c.lastStop = null
    c.dwell = 0
  }
}

function point(path, track, dest, out) {
  const s = path.s
  const d = clamp(track.dir === 1 ? dest : path.len - dest, 0, path.len)
  let a = 0,
    b = s.length / 8 - 1
  while (b - a > 1) {
    const mid = (a + b) >> 1
    if (s[mid * 8 + 3] < d) a = mid
    else b = mid
  }
  a *= 8
  b *= 8
  const frac = clamp((d - s[a + 3]) / (s[b + 3] - s[a + 3]), 0, 1)
  out[0] = mix(s[a], s[b], frac)
  out[1] = mix(s[a + 1], s[b + 1], frac)
  out[2] = mix(s[a + 2], s[b + 2], frac)
  out[3] = mix(s[a + 4], s[b + 4], frac)
  out[4] = mix(s[a + 5], s[b + 5], frac)
  out[5] = mix(s[a + 6], s[b + 6], frac)
  out[6] = mix(path.camber[a / 8], path.camber[b / 8], frac) * track.dir
}

function write(batch, x, y, z, yaw, pitch, l, w, h, colour, fade, state = 0, distance = 0) {
  const i = batch.count
  if (i >= batch.instanceMatrix.count) return
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    a = Math.cos(pitch),
    b = Math.sin(pitch)
  const m = batch.instanceMatrix.array
  let k = i * 16
  m[k] = c * l * a
  m[k + 1] = s * l * a
  m[k + 2] = l * b
  // The custom shaders project XYZ only. Three spare row entries carry per-instance animation.
  m[k + 3] = fade
  m[k + 4] = -s * w
  m[k + 5] = c * w
  m[k + 6] = 0
  m[k + 7] = state
  m[k + 8] = -c * b * h
  m[k + 9] = -s * b * h
  m[k + 10] = a * h
  m[k + 11] = distance
  m[k + 12] = x
  m[k + 13] = y
  m[k + 14] = z
  m[k + 15] = 1
  if (batch.instanceColor) {
    const v = batch.instanceColor.array
    v[i * 3] = (colour >> 16) / 255
    v[i * 3 + 1] = ((colour >> 8) & 255) / 255
    v[i * 3 + 2] = (colour & 255) / 255
  }
  batch.count++
}

export class Traffic {
  constructor(scene, geometry, mat) {
    this.batches = {}
    this.active = []
    this.tmp = new T.Vector3()
    this.p0 = new Float64Array(7)
    this.p1 = new Float64Array(7)
    this.p = new Float64Array(7)
    for (const [type, cap] of Object.entries(limits)) {
      const m = new T.InstancedMesh(geometry[type], type === 'contact' ? mat.contact : mat.object, cap)
      m.frustumCulled = false
      m.instanceMatrix.setUsage(T.DynamicDrawUsage)
      if (type === 'contact') m.renderOrder = 1
      else
        m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(
          T.DynamicDrawUsage
        )
      m.count = 0
      m.visible = false
      scene.add(m)
      this.batches[type] = m
    }
  }
  setVisible(chunks, cam, frustum, enabled) {
    this.active.length = 0
    this.cam = cam
    this.frustum = frustum
    if (!enabled) return
    for (const ch of chunks)
      for (const path of ch.paths) {
        if (path.sphere.distanceToPoint(cam.position) < 2480 && frustum.intersectsSphere(path.sphere))
          this.active.push(path)
      }
  }
  render(time) {
    let dt = clamp(time - (this.prev ?? time), 0, 0.1)
    this.prev = time
    for (let m of Object.values(this.batches)) m.count = 0
    const cam = this.cam,
      frustum = this.frustum,
      p = this.p,
      p0 = this.p0,
      p1 = this.p1
    for (const path of this.active)
      for (const track of path.tracks) {
        const list = track.actors
        for (let i = 0; i < list.length; i++) {
          const c = list[i],
            leader = list[(i + 1) % list.length]
          const gap =
            (leader.d > c.d ? leader.d - c.d : leader.d - c.d + path.len) - 0.5 * (leader.l + c.l) - 2.5
          point(path, track, c.d, p)
          step(path, track, c, leader, gap, p[5], dt, time)
          this.tmp.set(p[0], p[1], p[2])
          if (!frustum.containsPoint(this.tmp)) continue
          const dist = this.tmp.distanceTo(cam.position)
          if (dist > 2420) continue
          const transit = path.rail || c.bus
          const l = path.rail ? 5.7 : c.l
          for (let k = 0; k < (path.rail ? 5 : 1); k++) {
            const along = c.d + (path.rail ? 11.5 - phases[k] : 0)
            if (along <= 0 || along >= path.len) continue
            const fade =
              Math.min(
                1,
                Math.min(along, path.len - along, c.d, path.len - c.d) / Math.min(14, path.len * 0.12)
              ) * clamp((2420 - dist) / 420, 0, 1)
            if (fade < 0.06) continue
            point(path, track, along, p)
            point(path, track, along - l * 0.36, p0)
            point(path, track, along + l * 0.36, p1)
            const dx = p1[0] - p0[0],
              dy = p1[1] - p0[1]
            const len = Math.max(0.08, Math.hypot(dx, dy))
            const yaw = Math.atan2(dy, dx)
            const pitch = clamp(Math.atan2(p1[2] - p0[2], len), -0.15, 0.15)
            const lane =
              p[4] < 1.5 && p[3] > 4.46 && !track.oneway ? 0.91 : p[3] * (0.5 - (track.lane + 0.5) / p[4])
            if (c.offset === null || dt === 0) c.offset = lane
            else c.offset += clamp(lane - c.offset, -1.47 * dt, 1.47 * dt)
            const shift = path.rail ? 0 : c.offset
            const x = p[0] + (shift * dy) / len,
              y = p[1] - (shift * dx) / len,
              z = p[2] + 0.035 + shift * p[6]
            const type = path.rail ? sets[k] : transit ? c.type : dist > 255 ? 'distant' : c.type
            write(this.batches[type], x, y, z, yaw, pitch, 1, 1, 1, c.colour, fade, +c.braking, c.d)
            if (dist < 950)
              write(
                this.batches.contact,
                x,
                y,
                z + 0.055,
                yaw,
                pitch,
                l + 1.15,
                transit ? 3.55 : 2.92,
                1,
                0,
                fade,
                !path.rail ? 3 : k === 0 ? 1 : k === 4 ? 2 : 0,
                +c.braking
              )
          }
        }
      }
    for (const m of Object.values(this.batches)) {
      m.visible = m.count > 0
      if (!m.visible) continue
      for (let b of [m.instanceMatrix, m.instanceColor]) {
        if (!b) continue
        b.clearUpdateRanges()
        b.addUpdateRange(0, b.itemSize * m.count)
        b.needsUpdate = true
      }
    }
  }
}

// Ride an actual actor so acceleration, junction waits and curves agree with the rendered tram.
export function tramCamera(paths, origin) {
  let best,
    score = Infinity
  const p = new Float64Array(7),
    back = new Float64Array(7),
    lead = new Float64Array(7)
  for (const path of paths) {
    if (!path.rail) continue
    for (const track of path.tracks)
      for (const actor of track.actors) {
        if (actor.d < 58 || actor.d > path.len - 128) continue
        point(path, track, actor.d, p)
        const dist = Math.hypot(p[0] - origin.x, p[1] - origin.y)
        const rank = dist + Math.max(0, 480 - (path.len - actor.d)) * 0.84 + (actor.v < 1 ? 125 : 0)
        if (rank < score) {
          score = rank
          best = { path, track, actor }
        }
      }
  }
  if (!best) return
  const { path, track, actor } = best
  return () => {
    if (actor.d > path.len - 28 || actor.d < 45) return
    point(path, track, actor.d, p)
    point(path, track, actor.d - 44, back)
    point(path, track, actor.d + 11, lead)
    const yaw = (Math.atan2(lead[0] - back[0], lead[1] - back[1]) * 180) / Math.PI
    return { x: p[0], y: p[1], z: 2.08, yaw: yaw - 6, tilt: 73, r: 46 }
  }
}
