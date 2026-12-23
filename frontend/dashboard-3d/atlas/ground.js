import * as T from 'three'
import { elev } from './terrain.js'
import { C, NW, xy, tile, terrainBox, compressed } from './geo.js'
import { pv, ground } from './shaders.js'
export const fallback = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
fallback.needsUpdate = true
const wmts =
  'https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMTS/StandardResolution?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTOFOTOMAPA&STYLE=default&TILEMATRIXSET=EPSG:3857&TILEMATRIX=EPSG:3857:'
function remote(i, j, z) {
  return wmts + z + '&TILEROW=' + j + '&TILECOL=' + i + '&FORMAT=image/jpeg'
}
// A blank image served with HTTP 200 must not replace the parent tile.
function blank(bitmap) {
  const c = document.createElement('canvas')
  c.width = c.height = 12
  const g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(bitmap, 0, 0, 12, 12)
  const pixels = g.getImageData(1, 1, 10, 10).data
  let valid = 0
  for (let i = 0; i < pixels.length; i += 4)
    if (pixels[i + 3] && pixels[i + 1] > 3 && pixels[i + 1] < 251) valid++
  return valid < 5
}
async function geography() {
  const features = await compressed('./data/network.json.gz')
  const [x0, y0, x1, y1] = terrainBox,
    n = 4096
  const canvas = document.createElement('canvas')
  canvas.width = n
  canvas.height = n
  const ctx = canvas.getContext('2d', { alpha: false })
  ctx.fillStyle = '#001800'
  ctx.fillRect(0, 0, n, n)
  ctx.lineJoin = 'round'
  for (let k = 1; k < features.length; k++) {
    ctx.fillStyle = ['', '#000400', '#00ae00', '#0000ff'][k] || '#000'
    ctx.strokeStyle = ['', '', '', '', '#fc0000', '#b30000', '#3a0000', '#580000'][k] || '#000'
    ctx.lineWidth = k === 4 ? 1.52 : k === 5 ? 0.96 : k === 6 ? 0.63 : 0.54
    let c = 0
    ctx.beginPath()
    for (let f of features[k]) {
      for (let p = 0; p < f.length; p += 2) {
        let [x, y] = xy(f[p] / 1e5 + 21, f[p + 1] / 1e5 + 52)
        let u = (n * (x - x0)) / (x1 - x0),
          v = (n * (y1 - y)) / (y1 - y0)
        if (p === 0) ctx.moveTo(u, v)
        else ctx.lineTo(u, v)
      }
      if (k < 4) ctx.closePath()
      if (++c % 650 === 0) {
        k < 4 ? ctx.fill() : ctx.stroke()
        ctx.beginPath()
      }
    }
    k < 4 ? ctx.fill() : ctx.stroke()
  }
  return new T.CanvasTexture(canvas)
}
export class Ground {
  constructor(scene, shared, update) {
    this.scene = scene
    this.shared = shared
    this.update = update
    this.cache = new Map()
    this.pack = null
    this.geo = { value: fallback }
    this.box = { value: new T.Vector4(...terrainBox) }
    this.moving = false
    this.net = 0
    this.fail = 0
    this.queue = []
    this.visible = new Set()
    const [x0, y0, x1, y1] = terrainBox
    this.online = false
    this.base = this.makePlane(x0, y1, x1 - x0, y1 - y0, -42)
    this.scene.add(this.base)
    geography()
      .then((t) => {
        this.geo.value = t
        update()
      })
      .catch(console.warn)
    fetch('./data/ortho.json')
      .then((r) => r.json())
      .then((pack) => {
        this.pack = pack
        this.update()
      })
      .catch(() => {
        this.pack = {}
        this.update()
      })
  }
  makePlane(x, y, w, h, z, tex) {
    const u = {
      ...this.shared,
      photo: tex?.photo || { value: fallback },
      network: this.geo,
      box: this.box,
      has: tex?.has || { value: 0 }
    }
    const mat = new T.ShaderMaterial({ uniforms: u, vertexShader: pv, fragmentShader: ground })
    const cuts = !tex ? 320 : Math.max(3, Math.min(128, Math.round(w / (w < 1000 ? 6.2 : 20))))
    const geom = new T.PlaneGeometry(1, 1, cuts, cuts)
    const p = geom.attributes.position
    for (let k = 0; k < p.count; k++) p.setZ(k, elev(x + w * (0.5 + p.getX(k)), y + h * (p.getY(k) - 0.5)))
    const m = new T.Mesh(geom, mat)
    m.scale.set(w, h, 1)
    m.position.set(x + w / 2, y - h / 2, z)
    return m
  }
  get(i, j, z, priority = 0) {
    const key = z + '/' + i + '/' + j
    if (!this.cache.has(key))
      this.cache.set(key, { i, j, z, key, photo: { value: fallback }, has: { value: 0 }, t: 0 })
    const rec = this.cache.get(key)
    rec.t = this.frame
    if (
      this.shared.style.value === 0 &&
      !rec.has.value &&
      !rec.loading &&
      (!rec.delay || rec.delay < Date.now())
    ) {
      rec.priority = priority
      this.queue.push(rec)
    }
    return rec
  }
  pump() {
    while (this.net < 6 && this.queue.length) {
      const rec = this.queue.shift()
      if (rec.loading || rec.has.value || rec.t !== this.frame) continue
      const { i, j, z } = rec
      let url = remote(i, j, z)
      const m = this.pack
      const offline = m?.available?.includes(rec.key)
      if (!offline && (!this.online || this.moving || !m || (z < 15 && z >= 13 && this.localFocus && this.range < 1280)))
        continue
      if (
        !offline &&
        z > 15 &&
        z <= 17 &&
        m.available?.includes('15/' + (i >> (z - 15)) + '/' + (j >> (z - 15)))
      )
        continue
      if (offline) url = './data/ortho/' + rec.key + '.jpg'
      rec.loading = true
      this.net++
      fetch(url, { signal: AbortSignal.timeout(10500) })
        .then((r) => {
          if (!r.ok) throw Error(r.status)
          return r.blob()
        })
        .then((b) => createImageBitmap(b, { imageOrientation: 'flipY', colorSpaceConversion: 'none' }))
        .then((b) => {
          if (b.width < 120 || (!offline && blank(b))) {
            b.close()
            throw Error('image')
          }
          const t = new T.Texture(b)
          t.flipY = false
          t.anisotropy = 4
          t.needsUpdate = true
          rec.photo.value = t
          rec.has.value = 1
          this.update()
        })
        .catch(() => {
          rec.delay = Date.now() + 45000
          this.fail++
          this.update()
        })
        .finally(() => {
          rec.loading = false
          this.net--
          this.pump()
        })
    }
  }
  refresh(view, cam, frustum) {
    const { x, y, r } = view
    this.frame = (this.frame || 0) + 1
    this.queue = []
    const next = new Set()
    this.range = r
    this.localFocus = this.pack?.available?.includes('15/' + tile(x, y, 15).join('/'))
    const z0 =
      this.localFocus && r < 1280 ? 15 : Math.max(8, Math.min(15, Math.round(Math.log2(C / (1.7 * r)))))
    const limit = Math.min(19, z0 + 4)
    const sphere = new T.Sphere()
    const visit = (i, j, z) => {
      const [u, v] = NW(i, j, z),
        w = C / 2 ** z
      let a = u + w * 0.5,
        b = v - w * 0.5
      sphere.center.set(a, b, 0)
      sphere.radius = 0.712 * w
      if (!frustum.intersectsSphere(sphere)) return
      if (
        a + w / 2 < terrainBox[0] ||
        a - w / 2 > terrainBox[2] ||
        b + w / 2 < terrainBox[1] ||
        b - w / 2 > terrainBox[3]
      )
        return
      const dist = cam.position.distanceTo(sphere.center),
        dr = Math.hypot(a - x, b - y)
      if (dr > r * 4.8 + w * 0.77) return
      const local = z >= 15 && this.pack?.available?.includes('15/' + (i >> (z - 15)) + '/' + (j >> (z - 15)))
      const zoom = dist - 0.4 * w < w * 2.68 && z < limit && (!local || r < 435)
      const priority =
        (z - z0) * 1.5 + dr / r + (z === 15 && this.pack?.available?.includes(z + '/' + i + '/' + j) ? -8 : 0)
      let item = this.get(i, j, z, priority)
      if (!item.has.value && !item.mesh && z === z0) {
        // Retain a terrain-following surface for vector rendering without internet.
        item.mesh = this.makePlane(u, v, w, w, (z - 18) * 0.116 - (z < 13 ? (13 - z) * 2 : 0), item)
      }
      if (zoom) for (let k = 0; k < 4; k++) visit(i * 2 + (k % 2), j * 2 + (k >> 1), z + 1)
      if (item.has.value || (z === z0 && item.mesh)) {
        if (!item.mesh)
          item.mesh = this.makePlane(u, v, w, w, (z - 18) * 0.116 - (z < 13 ? (13 - z) * 2 : 0), item)
        next.add(item)
        if (!this.visible.has(item)) this.scene.add(item.mesh)
      }
    }
    let [i, j] = tile(x, y, z0)
    for (let dx = -5; dx <= 5; dx++) for (let dy = -5; dy <= 5; dy++) visit(i + dx, j + dy, z0)
    for (let old of this.visible) if (!next.has(old)) this.scene.remove(old.mesh)
    this.visible = next
    this.queue.sort((a, b) => a.priority - b.priority)
    this.pump()
    if (this.cache.size > 130)
      for (let [key, t] of this.cache) {
        if (this.cache.size <= 106) break
        if (!t.loading && this.frame - t.t > 4 && !t.lock) {
          if (t.mesh) {
            t.mesh.material.dispose()
            t.mesh.geometry.dispose()
          }
          if (t.has.value) {
            t.photo.value.image?.close()
            t.photo.value.dispose()
          }
          this.cache.delete(key)
        }
      }
  }
}
