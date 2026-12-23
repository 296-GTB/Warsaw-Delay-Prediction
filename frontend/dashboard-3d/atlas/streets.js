import * as T from 'three'
import { elev } from './terrain.js'
import { createMaterials } from './streets.materials.js'
import { models } from './streets.models.js'
import { Traffic, prepareFlows } from './streets.traffic.js'

function ribbon(data, material) {
  if (!data.vertices.length) return
  const g = new T.BufferGeometry()
  const b = new T.InterleavedBuffer(data.vertices, 11)
  g.setAttribute('position', new T.InterleavedBufferAttribute(b, 3, 0))
  g.setAttribute('strip', new T.InterleavedBufferAttribute(b, 4, 3))
  g.setAttribute('data', new T.InterleavedBufferAttribute(b, 4, 7))
  g.setIndex(new T.BufferAttribute(data.indices, 1))
  const mesh = new T.Mesh(g, material)
  mesh.renderOrder = -2
  return mesh
}

const mtx = new T.Matrix4()
function streetFurniture(g, mat, list, stride, kind) {
  if (!list.length) return
  const obj = new T.InstancedMesh(g, mat, list.length / stride)
  let count = 0
  for (let i = 0; i < list.length; i += stride) {
    const x = list[i],
      y = list[i + 1],
      z = list[i + 2]
    const yaw = stride === 3 ? 0 : list[i + 3]
    mtx.makeRotationZ(yaw)
    if (kind === 'pier' || kind === 'mast') {
      const span = list[i + 4]
      if (span < 0 !== (kind === 'pier')) continue
      if (span < 0) mtx.scale(new T.Vector3(1, -span, z - elev(x, y) + 0.65))
    }
    mtx.setPosition(x, y, z)
    obj.setMatrixAt(count++, mtx)
  }
  if (!count) {
    obj.dispose()
    return
  }
  obj.count = count
  if (kind === 'pier' || kind === 'signal') obj.layers.enable(2)
  return obj
}

class Cell {
  constructor(d, scene, models, mat) {
    this.key = d.key
    this.root = new T.Group()
    this.paths = prepareFlows(d.flow)
    this.floor = ribbon(d.primary, mat.road)
    this.small = ribbon(d.fine, mat.road)
    this.posts = streetFurniture(models.post, mat.object, d.posts, 3, 'post')
    this.signals = streetFurniture(models.signal, mat.object, d.signals, 5, 'signal')
    this.masts = streetFurniture(models.mast, mat.object, d.supports, 5, 'mast')
    this.piers = streetFurniture(models.pier, mat.object, d.supports, 5, 'pier')
    if (d.wires.length) {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.BufferAttribute(d.wires, 3))
      this.catenary = new T.LineSegments(g, mat.wire)
    }
    for (const item of [
      this.floor,
      this.small,
      this.posts,
      this.signals,
      this.masts,
      this.piers,
      this.catenary
    ])
      if (item) this.root.add(item)
    scene.add(this.root)
    this.root.visible = false
  }
  show(distance) {
    this.root.visible = true
    if (this.small) this.small.visible = distance < 2480
    if (this.posts) this.posts.visible = distance < 1970
    if (this.signals) this.signals.visible = distance < 2100
    if (this.masts) this.masts.visible = distance < 1910
    if (this.catenary) this.catenary.visible = distance < 1630
  }
  release() {
    this.root.removeFromParent()
    for (const child of this.root.children) {
      if (child.isInstancedMesh) child.dispose()
      else child.geometry.dispose()
    }
  }
}

export class Streets {
  constructor(scene, shared, update) {
    this.scene = scene
    this.update = update
    this.ready = new Map()
    this.pending = new Set()
    this.suppressed = new Set()
    this.required = new Set()
    this.material = createMaterials(shared)
    this.models = models()
    this.traffic = new Traffic(scene, this.models, this.material)
    this.worker = new Worker(new URL('./streets.worker.js', import.meta.url), { type: 'module' })
    this.worker.onmessage = ({ data }) => this.receive(data)
    this.worker.onerror = (event) => console.warn('Street worker', event.message)
    this.queue = []
    const base = new URL('./data/', location.href).href
    fetch(base + 'streets/index.json')
      .then((r) => r.json())
      .then((index) => {
        this.cell = index.cell
        this.keys = new Set(index.files)
        this.worker.postMessage({ base, cell: index.cell })
        update()
      })
      .catch((e) => console.warn('Street index', e))
  }
  pump() {
    while (this.pending.size < 2 && this.queue.length) {
      const request = this.queue.shift()
      const key = request.key
      if (this.ready.has(key) || this.pending.has(key) || this.suppressed.has(key)) continue
      this.pending.add(key)
      this.worker.postMessage(request)
    }
  }
  receive(data) {
    const { key } = data
    this.pending.delete(key)
    if (data.error) {
      this.suppressed.add(key)
      console.warn('Street cell', key, data.error)
    } else if (this.required.has(key)) {
      this.ready.set(key, new Cell(data, this.scene, this.models, this.material))
      this.update(true)
    }
    this.pump()
  }
  refresh(view, cam, frustum, settings) {
    const { x, y, r } = view
    const files = []
    const compact = innerWidth < 700
    if (this.keys && settings.roads !== false && r < 4800) {
      const cell = this.cell
      const radius = Math.min(4450, r * 2.85 + 520)
      const range = Math.ceil(radius / cell) + 1
      const ox = Math.round(x / cell),
        oy = Math.round(y / cell)
      const box = new T.Box3()
      // A street can span up to 1760 m across its owner cell boundary.
      const margin = cell * 0.5 + 890
      for (let ix = ox - range; ix <= ox + range; ix++)
        for (let iy = oy - range; iy <= oy + range; iy++) {
          const key = ix + '_' + iy
          if (!this.keys.has(key)) continue
          const u = ix * cell,
            v = iy * cell
          box.min.set(u - margin, v - margin, -64)
          box.max.set(u + margin, v + margin, 135)
          if (!frustum.intersectsBox(box)) continue
          const dist = Math.hypot(u - x, v - y)
          if (dist > radius + margin) continue
          const eye = cam.position.distanceTo(new T.Vector3(u, v, 0))
          files.push({ ix, iy, key, dist, eye, weight: 0.76 * dist + 0.24 * eye })
        }
    }
    const wants = files.sort((a, b) => a.weight - b.weight).slice(0, compact ? 9 : 15)
    this.queue = wants.slice()
    this.required = new Set(wants.map((w) => w.key))
    const visible = []
    for (const [key, ch] of this.ready) {
      if (!this.required.has(key)) ch.root.visible = false
    }
    for (const w of wants) {
      const ch = this.ready.get(w.key)
      if (!ch) continue
      ch.show(w.eye)
      visible.push(ch)
      this.ready.delete(w.key)
      this.ready.set(w.key, ch)
    }
    while (this.ready.size > (compact ? 12 : 21)) {
      const [key, ch] = this.ready.entries().next().value
      ch.release()
      this.ready.delete(key)
    }
    this.traffic.setVisible(visible, cam, frustum, !!settings.traffic && r < 3400)
    this.pump()
  }
  animate(seconds) {
    this.traffic.render(seconds)
  }
}
