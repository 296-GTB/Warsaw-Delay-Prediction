import { Forest, canopy } from './forest.js'
import * as T from 'three'
import { elev, adjust } from './terrain.js'
import * as S from './shaders.js'
import { C, NW, tile } from './geo.js'
export const Z = 15,
  D = C / 2 ** Z
const geo = (p, step = 3, more = {}) => {
  let g = new T.BufferGeometry()
  if (step === 3) g.setAttribute('position', new T.BufferAttribute(p, 3))
  else {
    let b = new T.InterleavedBuffer(p, step)
    g.setAttribute('position', new T.InterleavedBufferAttribute(b, 3, 0))
    for (let [k, [size, offset]] of Object.entries(more))
      g.setAttribute(k, new T.InterleavedBufferAttribute(b, size, offset))
  }
  return g
}
export class City {
  constructor(scene, shared, ground, update) {
    this.scene = scene
    this.shared = shared
    this.ground = ground
    this.update = update
    this.worker = new Worker(new URL('./city.worker.js', import.meta.url), { type: 'module' })
    this.worker.onmessage = ({ data }) => this.receive(data)
    this.worker.onerror = console.error
    this.worker.postMessage({
      url: new URL('./data/buildings/index.json', location.href).href,
      trees: new URL('./data/trees.json.gz', location.href).href
    })
    this.ready = new Map()
    this.loading = new Set()
    this.queue = []
    this.required = new Set()
    this.forest = new Forest(shared)
    const glow = {
      uniforms: shared,
      vertexShader: S.starV,
      fragmentShader: S.starF,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending
    }
    this.pointM = new T.ShaderMaterial(glow)
    this.frame = 0
  }
  pump() {
    while (this.loading.size < 4 && this.queue.length) {
      let a = this.queue.shift()
      if (!this.ready.has(a.key) && !this.loading.has(a.key)) {
        this.loading.add(a.key)
        this.worker.postMessage(a)
      }
    }
  }
  trees(chunk, t, plants = []) {
    const lights = this.forest.append(chunk, t, plants)
    chunk.lamps = new T.Points(geo(new Float32Array(lights), 5, { props: [2, 3] }), this.pointM)
    chunk.lamps.renderOrder = 3
    chunk.add(chunk.lamps)
  }
  receive(d) {
    if (d.vegetation) {
      // Initial tiles await the same vegetation promise in the worker.
      return
    }
    const { key } = d
    if (!d.pts && d.tree) {
      let ch = this.ready.get(key)
      if (ch && !ch.trees) this.trees(ch, d.tree)
      this.update()
      return
    }
    this.loading.delete(key)
    this.pump()
    if (d.error) {
      console.warn('City tile', key, d.error)
      this.error = d.error
      return
    }
    if (!this.required.has(key)) return
    const [i, j] = key.split('/').map(Number)
    const ch = new T.Group()
    ch.i = i
    ch.j = j
    ch.used = this.frame
    ch.streets = d.streets
    let tex = this.ground.get(i, j, 15, 4)
    tex.lock = true
    ch.tex = tex
    let mat = new T.ShaderMaterial({
      uniforms: { ...this.shared, photo: tex.photo, has: tex.has },
      vertexShader: S.cityVertex,
      fragmentShader: S.cityFragment,
      side: T.DoubleSide
    })
    let offsets = adjust(d)
    let g = geo(d.pts)
    g.setAttribute('detail', new T.BufferAttribute(d.detail, 3))
    g.setAttribute('alt', new T.BufferAttribute(offsets, 1))
    g.setAttribute('info', new T.BufferAttribute(d.a, 4))
    let b = new T.InterleavedBuffer(d.b, 5)
    g.setAttribute('tint', new T.InterleavedBufferAttribute(b, 3, 0))
    g.setAttribute('axis', new T.InterleavedBufferAttribute(b, 2, 3))
    ch.shell = new T.Mesh(g, mat)
    ch.shell.userData = { meta: d.meta, end: d.end }
    ch.shell.layers.enable(2)
    ch.lights = new T.Points(geo(d.lights, 5, { props: [2, 3] }), this.pointM)
    ch.lights.renderOrder = 3
    ch.add(ch.shell, ch.lights)
    this.trees(ch, d.tree, d.plants)
    if (!d.plants?.length) ch.plantSamples = d.tree
    this.ready.set(key, ch)
    this.scene.add(ch)
    this.update(true)
  }
  refresh(view, cam, frustum, settings) {
    let { x, y, r } = view,
      [i, j] = tile(x, y, Z)
    let want = [],
      s = new T.Sphere()
    this.frame++
    if (r < 8400 && (settings.buildings || settings.trees)) {
      let rad = Math.min(9, Math.ceil((r * 3.3) / D) + 1)
      for (let a = i - rad; a <= i + rad; a++)
        for (let b = j - rad; b <= j + rad; b++) {
          let [u, v] = NW(a, b, Z)
          s.center.set(u + D / 2, v - D / 2, 36)
          s.radius = D * 0.89
          let dist = s.center.distanceTo(cam.position)
          let d = Math.hypot(s.center.x - x, s.center.y - y)
          if (!frustum.intersectsSphere(s) || d > r * 4 + 960) continue
          want.push({ i: a, j: b, key: a + '/' + b, score: d * 0.78 + dist * 0.22 })
        }
    }
    this.queue = want.sort((a, b) => a.score - b.score).slice(0, window.innerWidth < 700 ? 24 : 46)
    this.required = new Set(this.queue.map((x) => x.key))
    for (let [key, ch] of this.ready) {
      ch.visible = this.required.has(key)
      if (!ch.visible) {
        if (this.frame - ch.used > 12 || this.ready.size > 55) {
          ch.tex.lock = false
          this.scene.remove(ch)
          ch.traverse((o) => (o.isInstancedMesh ? o.dispose() : o.geometry?.dispose()))
          ch.shell.material.dispose()
          this.ready.delete(key)
        }
      } else {
        ch.used = this.frame
        ch.shell.visible = settings.buildings
        if (
          ch.plantSamples &&
          settings.trees &&
          settings.photo &&
          r < 2400 &&
          ch.tex.has.value &&
          Math.hypot(ch.i - i, ch.j - j) < 2.78
        ) {
          const [west, north] = NW(ch.i, ch.j, Z)
          const estimates = canopy(ch.tex.photo.value.image, west, north - D, D, ch.plantSamples)
          if (estimates.length) {
            if (ch.trees) {
              ch.remove(ch.trees)
              ch.trees.dispose()
            }
            this.forest.append(ch, ch.plantSamples, estimates)
            this.update(true)
          }
          ch.plantSamples = null
        }
        ch.lights.visible = settings.buildings && this.shared.night.value > 0.01
        if (ch.trees) {
          ch.trees.visible = settings.trees && r < 3550
          ch.trees.geometry =
            r < 1500 && Math.hypot(ch.i - i, ch.j - j) < 1.9 ? this.forest.high : this.forest.low
        }
        if (ch.lamps) ch.lamps.visible = settings.roads && this.shared.night.value > 0.01
        if (!ch.tex.has.value && r < 3400 && Math.hypot(ch.i - i, ch.j - j) < 2.9)
          this.ground.get(ch.i, ch.j, 15, 7)
      }
    }
    this.pump()
  }
  find(ray) {
    let list = []
    for (let ch of this.ready.values()) if (ch.visible) list.push(ch.shell)
    let hit = ray.intersectObjects(list, false)[0]
    if (!hit) return
    const { end, meta } = hit.object.userData
    const k = end.findIndex((x) => x > hit.faceIndex)
    return { data: meta[k], point: hit.point }
  }
}
