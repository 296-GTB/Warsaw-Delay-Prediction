import { PublicSpace } from './publicSpace.js'
import { towers } from './towers.js'
import { Streets } from './streets.js'
import { projects } from './projects.js'
import * as T from 'three'
import { Lens } from './lens.js'
import { elev } from './terrain.js'
import SunCalc from 'suncalc'
import { R, xy, ll, clamp, smooth, mix } from './geo.js'
import { Ground } from './ground.js'
import { City } from './city.js'
import { landmarks } from './monuments.js'
import { skyVertex, skyFragment } from './shaders.js'
const V = T.Vector3,
  keyVal = (o) => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value }]))
export function homeView() {
  const portrait = innerWidth / innerHeight < 0.79
  return {
    x: portrait ? -33 : -116,
    y: portrait ? -22 : -107,
    r: portrait ? 990 : 922,
    tilt: 75,
    yaw: -61,
    z: 71
  }
}
const area = [...xy(20.442, 51.816), ...xy(21.508, 52.538)]
const makeDate = () => new Date(2026, 11, 22)
export class World {
  constructor(el) {
    this.el = el
    this.view = homeView()
    this.flags = {
      buildings: true,
      roads: true,
      trees: true,
      traffic: true,
      labels: true,
      network: false,
      zones: false,
      photo: true
    }
    this.hour = 10 + 35 / 60
    this.ride = null
    this.date = makeDate()
    this.play = false
    this.orbit = false
    this.dirty = true
    this.shadow = true
    this.scene = new T.Scene()
    this.cam = new T.PerspectiveCamera(42, 1, 1, 400000)
    this.cam.up.set(0, 0, 1)
    this.renderer = new T.WebGLRenderer({
      canvas: el,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true
    })
    const shadowSize = innerWidth < 700 ? 2048 : 3072
    const depth = new T.WebGLRenderTarget(shadowSize, shadowSize, {
      depthTexture: new T.DepthTexture(shadowSize, shadowSize, T.UnsignedIntType)
    })
    this.depth = depth
    this.sunCam = new T.OrthographicCamera(-1, 1, 1, -1, 1, 45000)
    this.sunCam.layers.set(2)
    this.sunCam.up.set(0, 0, 1)
    this.flat = new T.MeshBasicMaterial({ side: T.DoubleSide })
    this.u = keyVal({
      sun: new V(),
      day: 0,
      dusk: 0,
      night: 0,
      clockT: this.hour,
      moveT: 0,
      extent: 0,
      focus: new V(),
      season: 0,
      foggy: 0.66,
      resolutionShadow: shadowSize,
      shadowMat: new T.Matrix4(),
      shadowTex: depth.depthTexture,
      style: 0,
      px: 1
    })
    this.sky = new T.Mesh(
      new T.SphereGeometry(1, 32, 12),
      new T.ShaderMaterial({
        uniforms: this.u,
        side: T.BackSide,
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
        depthWrite: false,
        depthTest: false
      })
    )
    this.sky.frustumCulled = false
    this.sky.renderOrder = -9999
    this.scene.add(this.sky)
    const update = (s = false) => {
      this.dirty = true
      if (s) this.shadow = true
    }
    this.ground = new Ground(this.scene, this.u, update)
    this.city = new City(this.scene, this.u, this.ground, update)
    this.publicSpace = new PublicSpace(this.scene, this.u, update)
    this.streets = new Streets(this.scene, this.u, update)
    this.special = landmarks(this.u)
    this.special.children.forEach((m, k) => (m.userData.poiId = [0, 3, 8][k]))
    this.special.add(...towers(this.u).children.slice(), ...projects(this.u).children.slice())
    this.scene.add(this.special)
    this.frustum = new T.Frustum()
    this.ray = new T.Raycaster()
    this.lens = new Lens(this.renderer, this.u)
    this.setup()
    this.resize()
    this.sun()
    this.tick(0)
  }
  resize() {
    let w = this.el.clientWidth,
      h = this.el.clientHeight
    this.cam.setViewOffset(w,h,w>790?-Math.min(w*.175,162):0,w<=790&&this.networkOpen?h*.21:0,w,h)
    this.cam.aspect = w / h
    this.cam.updateProjectionMatrix()
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65, Math.sqrt(3050000 / (w * h))))
    this.renderer.setSize(w, h, false)
    this.u.px.value = this.el.height / (2 * Math.tan(21 * R))
    this.dirty = true
  }
  sun() {
    const m = this.date,
      h = this.hour
    const d = new Date(Date.UTC(m.getFullYear(), m.getMonth(), m.getDate(), Math.floor(h), (h % 1) * 60))
    const utc = Number(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Warsaw',
        hour: '2-digit',
        hourCycle: 'h23'
      }).format(d)
    )
    const off = (utc - d.getUTCHours() + 24) % 24
    const { altitude: a, azimuth: b } = SunCalc.getPosition(
      new Date(+d - off * 3600000),
      ...ll(this.view.x, this.view.y).reverse()
    )
    this.u.season.value = m.getMonth() + m.getDate() / 31
    this.u.sun.value.set(-Math.sin(b) * Math.cos(a), -Math.cos(b) * Math.cos(a), Math.sin(a))
    this.u.day.value = smooth(a / R, -6, 9)
    this.u.dusk.value = smooth(a / R, -11, -1) * (1 - smooth(a / R, 1, 14))
    this.u.night.value = 1 - smooth(a / R, -2.5, 4)
    this.u.clockT.value = h
    this.dirty = this.shadow = true
  }
  matrix() {
    let { x, y, z, tilt, yaw, r } = this.view
    z += elev(x, y)
    const u = this.u,
      s = Math.sin(tilt * R) * r
    this.cam.near = Math.max(0.6, r / 1250)
    this.cam.far = Math.max(50000, r * 4.5)
    this.cam.updateProjectionMatrix()
    this.cam.position.set(x - s * Math.sin(yaw * R), y - s * Math.cos(yaw * R), z + Math.cos(tilt * R) * r)
    this.cam.up.set(
      Math.sin(yaw * R) * Math.cos(tilt * R),
      Math.cos(yaw * R) * Math.cos(tilt * R),
      Math.sin(tilt * R)
    )
    this.cam.lookAt(x, y, z)
    this.cam.updateMatrixWorld()
    u.focus.value.set(x, y, z)
    u.extent.value = r
    u.style.value = +!this.flags.photo
    this.frustum.setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse)
    )
  }
  shadowPass() {
    const { x, y, r } = this.view
    if (this.u.sun.value.z < 0.025 || r > 6700) return
    const s = this.sunCam,
      w = clamp(r * 1.23, 265, 5800)
    s.left = s.bottom = -w
    s.right = s.top = w
    s.near = 2
    s.far = w * 3.4 + 1120
    s.position.set(x, y, 0).addScaledVector(this.u.sun.value, s.far * 0.5)
    s.lookAt(x, y, 0)
    s.updateProjectionMatrix()
    s.updateMatrixWorld()
    this.u.shadowMat.value.multiplyMatrices(s.projectionMatrix, s.matrixWorldInverse)
    this.renderer.setRenderTarget(this.depth)
    this.scene.overrideMaterial = this.flat
    this.renderer.render(this.scene, s)
    this.scene.overrideMaterial = null
    this.renderer.setRenderTarget(null)
    this.shadow = false
  }
  refresh() {
    this.matrix()
    const { view: v, cam: c, frustum: f, flags: g } = this
    this.special.visible = v.r < 8400 && g.buildings
    this.ground.moving = !!(this.flight || this.active)
    this.ground.refresh(v, c, f)
    this.city.refresh(v, c, f, g)
    this.streets.refresh(v, c, f, g)
    this.publicSpace.refresh(v, c, g)
  }
  set(p) {
    let v = this.view
    Object.assign(v, p)
    v.r = clamp(v.r, 25, 260000)
    v.tilt = clamp(v.tilt, 0, 87)
    v.x = clamp(v.x, area[0], area[2])
    v.y = clamp(v.y, area[1], area[3])
    v.z = clamp(v.z, 0, 270)
    this.dirty = this.shadow = true
  }
  fly(dest, duration = 1380) {
    const from = { ...this.view },
      to = { ...from, ...dest }
    this.orbit = false
    to.yaw = from.yaw + ((((to.yaw - from.yaw) % 360) + 540) % 360) - 180
    const travel = Math.hypot(to.x - from.x, to.y - from.y)
    this.flight = {
      from,
      to,
      travel,
      time: performance.now(),
      duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : duration
    }
    this.onmotion?.()
  }
  tick(t) {
    requestAnimationFrame((v) => this.tick(v))
    if (document.hidden) return
    if (t - (this.last || 0) < (this.flight || this.active ? 12 : 30)) return
    const dt = Math.min(0.09, (t - (this.last || 0)) / 1000)
    this.last = t
    this.animateTransit?.(dt,t)
    if (this.play) {
      this.hour = (this.hour + dt * 0.32) % 24
      this.sun()
    }
    if (this.ride && !this.flight) {
      const pose = this.ride()
      if (!pose) {
        this.ride = null
        this.onendride?.()
      } else {
        let d = ((((pose.yaw - this.view.yaw + 540) % 360) + 360) % 360) - 180
        pose.yaw = this.view.yaw + d * (1 - Math.exp(-dt * 5.1))
        this.set(pose)
      }
    }
    if (this.orbit) this.set({ yaw: this.view.yaw + dt * 2.35 })
    if (this.flight) {
      const { from, to, time, duration, travel } = this.flight
      let f = smooth((t - time) / duration, 0, 1)
      const obj = {}
      for (let k in to) obj[k] = mix(from[k], to[k], f)
      obj.r =
        Math.exp(mix(Math.log(from.r), Math.log(to.r), f)) +
        Math.sin(f * Math.PI) * Math.min(85000, travel * 0.46)
      this.set(obj)
      if (f === 1) {
        this.flight = null
        this.sun()
      }
    }
    if ((!this.animateTransit || this.networkOpen) && !this.dirty && !(this.flags.traffic && this.flags.roads && this.view.r < 3400)) return
    if (this.dirty) {
      this.dirty = false
      this.refresh()
      if (
        this.shadow &&
        ((!this.active && (!(this.flight || this.ride || this.orbit) || this.lastShadow + 140 < t)) ||
          this.lastShadow + 240 < t)
      ) {
        this.shadowPass()
        this.lastShadow = t
      }
      this.onframe?.()
    }
    this.drawTransit?.()
    this.u.moveT.value = t * 0.001
    this.streets.animate(t * 0.001)
    this.publicSpace.animate(t * 0.001)
    this.lens.render(this.scene, this.cam)
  }
  toScreen(x, y, z = 0) {
    const a = new V(x, y, z).project(this.cam)
    if (a.z > 1 || a.z < -1) return [-10000, -10000]
    return [((a.x + 1) * this.el.clientWidth) / 2, ((1 - a.y) * this.el.clientHeight) / 2]
  }
  point(x, y) {
    const rect=this.el.getBoundingClientRect()
    x-=rect.left; y-=rect.top
    this.ray.setFromCamera(
      new T.Vector2((x / this.el.clientWidth) * 2 - 1, 1 - (y / this.el.clientHeight) * 2),
      this.cam
    )
    const a = this.ray.ray
    if (a.direction.z >= -0.01) return null
    let p = a.at((elev(this.view.x, this.view.y) - a.origin.z) / a.direction.z, new V())
    for (let i = 0; i < 3; i++) p = a.at((elev(p.x, p.y) - a.origin.z) / a.direction.z, p)
    return p
  }
  zoom(amt, x, y) {
    const v = this.view
    let factor = clamp(v.r * amt, 25, 260000) / v.r
    const q = x === undefined ? null : this.point(x, y)
    let p = { r: v.r * factor }
    if (q && q.distanceTo(this.cam.position) < v.r * 2.8) {
      p.x = q.x + (v.x - q.x) * factor
      p.y = q.y + (v.y - q.y) * factor
    }
    p.z = Math.min(v.z, v.r * factor * 0.11)
    this.set(p)
  }
  cancel() {
    this.flight = null
    this.orbit = false
    this.onmotion?.()
  }
  setup() {
    let el = this.el,
      pts = new Map(),
      moving = false,
      previous = null
    const gesture = () => {
      const [a, b] = pts.values()
      return {
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        d: Math.hypot(a.x - b.x, a.y - b.y),
        t: Math.atan2(b.y - a.y, b.x - a.x)
      }
    }
    el.oncontextmenu = (e) => e.preventDefault()
    el.addEventListener('pointerdown', (e) => {
      this.cancel()
      this.active = true
      el.setPointerCapture(e.pointerId)
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
      moving = pts.size > 1
      if (moving) previous = gesture()
      el.classList.add('drag')
    })
    el.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return
      let old = pts.get(e.pointerId),
        x = e.clientX,
        y = e.clientY,
        dx = x - old.x,
        dy = y - old.y
      if (!moving && Math.hypot(dx, dy) < 3) return
      moving = true
      pts.set(e.pointerId, { x, y })
      const v = this.view
      if (pts.size >= 2) {
        let g = gesture()
        this.zoom(previous.d / Math.max(1, g.d))
        this.set({ tilt: v.tilt + (g.y - previous.y) * 0.18, yaw: v.yaw - (g.t - previous.t) / R })
        previous = g
      } else if (e.buttons === 2 || e.shiftKey || e.ctrlKey || e.buttons === 4) {
        this.set({ yaw: v.yaw - dx * 0.27, tilt: v.tilt + dy * 0.22 })
      } else {
        let a = this.point(old.x, old.y),
          b = this.point(x, y)
        if (a && b && a.distanceTo(b) < v.r * 0.64) this.set({ x: v.x + a.x - b.x, y: v.y + a.y - b.y })
        else this.pan(-dx, dy)
      }
    })
    const end = (e) => {
      if (!pts.has(e.pointerId)) return
      pts.delete(e.pointerId)
      if (!pts.size) {
        this.active = false
        this.dirty = true
        el.classList.remove('drag')
        if (!moving && e.button === 0 && e.type === 'pointerup') {
          const p = this.point(e.clientX, e.clientY)
          this.onpick?.(p, e.clientX, e.clientY)
        }
      }
    }
    el.addEventListener('pointerup', end)
    el.addEventListener('pointercancel', end)
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        this.cancel()
        if (e.shiftKey) this.set({ tilt: this.view.tilt + e.deltaY * 0.1 })
        else
          this.zoom(
            Math.exp(clamp(e.deltaY * (e.ctrlKey ? 0.009 : 0.0016), -0.55, 0.55)),
            e.clientX,
            e.clientY
          )
      },
      { passive: false }
    )
    el.ondblclick = (e) => this.zoom(0.6, e.clientX, e.clientY)
    window.addEventListener('resize', () => this.resize())
  }
  pan(e, n) {
    const { yaw, x, y, r } = this.view,
      s = (0.81 * r) / this.el.clientHeight
    this.set({
      x: x + s * (e * Math.cos(yaw * R) + n * Math.sin(yaw * R)),
      y: y + s * (n * Math.cos(yaw * R) - e * Math.sin(yaw * R))
    })
  }
}
