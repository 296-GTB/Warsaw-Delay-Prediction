import * as T from 'three'
import { compressed } from './geo.js'
import { elev } from './terrain.js'
import { sculpt } from './monuments.js'
import { atm } from './shaders.js'

const metal = 0x465059,
  steel = 0x939fa1,
  oak = 0xa77853,
  ruby = 0xb6282b
function bench({ box }) {
  for (let j = 0; j < 5; j++) box(0, -0.2 + 0.102 * j, 0.47, 1.8, 0.084, 0.057, oak)
  for (let j = 0; j < 3; j++) box(0, 0.224, 0.59 + j * 0.115, 1.8, 0.055, 0.094, oak)
  for (let x of [-0.67, 0.67]) {
    box(x, 0, 0.41, 0.071, 0.512, 0.073, metal)
    box(x, 0.246, 0.45, 0.054, 0.062, 0.77, metal)
    box(x, -0.16, 0.19, 0.071, 0.071, 0.47, metal)
    box(x, 0, 0.66, 0.058, 0.47, 0.036, metal)
  }
}
function litter({ rod }) {
  rod([0, 0, 0], [0, 0, 0.84], 0.2, metal, 0, 0.23, 12)
  rod([0, 0, 0.83], [0, 0, 0.86], 0.242, steel, 0, 0.243, 12)
  rod([0, 0, 0.86], [0, 0, 0.87], 0.183, 0x151819, 0, 0.181, 12)
  rod([0.24, 0, 0], [0.24, 0, 1.02], 0.031, metal)
  rod([0, 0, 1], [0, 0, 1.06], 0.262, metal, 0, 0.215, 12)
}
function rack({ rod }) {
  for (let x of [-0.92, 0, 0.92]) {
    rod([x, -0.4, 0], [x, -0.4, 0.74], 0.035, steel)
    rod([x, -0.4, 0.74], [x, 0.4, 0.74], 0.035, steel)
    rod([x, 0.4, 0], [x, 0.4, 0.74], 0.035, steel)
  }
}
function shelter({ box, rod }) {
  box(0, 0, 2.52, 4.84, 1.71, 0.085, steel)
  for (let s of [-1, 1]) {
    box(0, s * 0.866, 2.46, 4.85, 0.069, 0.17, ruby)
    box(s * 2.4, 0, 2.46, 0.079, 1.7, 0.17, ruby)
    box(s * 2.29, 0, 1.32, 0.031, 1.33, 2.18, 0x7394a4, 9)
    for (const a of [-1, 1]) box(s * 2.31, a * 0.68, 1.25, 0.069, 0.069, 2.5, metal)
    box(s * 1.14, 0.694, 1.32, 2.25, 0.03, 2.18, 0x72939c, 9)
    box(s * 1.14, 0.681, 1.28, 2.25, 0.035, 0.057, 0xf5df92)
    box(0, s * 0.41, 2.409, 3.98, 0.068, 0.05, 0xffedcd, 10)
  }
  box(0, 0.68, 1.25, 0.069, 0.069, 2.5, metal)
  box(-1.35, 0.592, 1.45, 0.64, 0.06, 0.875, 0xe8ecde)
  for (let i = 0; i < 8; i++) box(-1.35, 0.557, 1.75 - i * 0.085, 0.525, 0.01, 0.028, 0x435463)
  box(0.41, 0.37, 0.54, 2.42, 0.4, 0.094, oak)
  for (let x of [-0.51, 1.28]) box(x, 0.35, 0.26, 0.12, 0.17, 0.51, metal)
  rod([2.68, -0.52, 0], [2.68, -0.52, 3.44], 0.052, ruby)
  box(2.68, -0.52, 3.19, 0.07, 0.63, 0.61, 0x164981)
  box(2.68, -0.52, 3.19, 0.075, 0.49, 0.35, 0xfbfbfb)
  box(2.68, -0.52, 3.19, 0.081, 0.29, 0.135, 0x232e39)
}
function pedestrian({ rod, push, box }) {
  const skin = 0xc29576,
    boot = 0x221f23,
    pants = 0x384051
  for (let side of [-1, 1]) {
    const y = side * 0.095,
      m = side === 1 ? 1 : 2
    rod([0, y, 0.845], [0.014, y, 0.436], 0.098, pants, m, 0.072)
    rod([0.014, y, 0.446], [0, y, 0.091], 0.074, pants, m + 2, 0.054)
    box(0.042, y, 0.06, 0.231, 0.125, 0.095, boot, m + 2)
    rod([0, side * 0.206, 1.38], [0.005, side * 0.232, 1.087], 0.082, metal, m + 4, 0.059)
    rod([0.005, side * 0.232, 1.1], [0.073, side * 0.24, 0.872], 0.064, metal, m + 4, 0.052)
    rod([0.073, side * 0.24, 0.89], [0.086, side * 0.24, 0.796], 0.053, skin, m + 6, 0.041)
  }
  push(new T.IcosahedronGeometry(1, 1).scale(0.15, 0.23, 0.362).translate(0, 0, 1.134), metal, 11)
  rod([0, 0, 0.81], [0, 0, 1.2], 0.173, metal, 11, 0.166)
  rod([0.021, 0, 1.392], [0.021, 0, 1.56], 0.071, skin)
  push(new T.IcosahedronGeometry(1, 1).scale(0.111, 0.104, 0.147).translate(0.037, 0, 1.609), skin)
  push(new T.IcosahedronGeometry(1, 1).scale(0.126, 0.112, 0.104).translate(0.014, 0, 1.687), 0x43332a)
  box(-0.145, 0, 1.18, 0.13, 0.271, 0.348, 0x2d303a)
}
const vs = `
 attribute vec4 paint;
 varying vec3 wp,n;
 varying vec4 colour;
 void main(){
   vec3 p=position;
   colour=paint;
   #ifdef WALKER
   float phase=instanceColor.r;
   float code=paint.w;
   float side=mod(code,2.)*2.-1.;
   float stride=side*sin(phase);
   if(code>2.5 && code<4.5){
     float a=max(0.,-side*cos(phase))*.66;
     p.xz=vec2(.014,.439)+mat2(cos(a),-sin(a),sin(a),cos(a))*(p.xz-vec2(.014,.439));
   }
   if(code>.5&&code<8.5){
    float hinge=code<4.5?.838:1.381;
    float a=code<4.5?stride*.392:-stride*.264;
    p.xz=vec2(0.,hinge)+mat2(cos(a),sin(a),-sin(a),cos(a))*(p.xz-vec2(0.,hinge));
   }
   p.z+=.035*cos(phase*2.)-.012;
   if(code>10.5||(code>4.5&&code<6.5)){
     float v=instanceColor.g;
     colour.rgb=mix(vec3(.139,.17,.22),vec3(.18,.32,.4),v);
     if(v>.64)colour.rgb=mix(vec3(.55,.21,.128),vec3(.68,.643,.52),v);
     if(v>.89)colour.rgb=vec3(.57,.118,.098);
   }
   #endif
   n=mat3(instanceMatrix)*normal;
   wp=(instanceMatrix*vec4(p,1.)).xyz;
   gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
 }`
const fs =
  atm +
  `
 varying vec3 wp,n;
 varying vec4 colour;
 void main(){
   vec3 N=normalize(n);
   vec3 light=mix(vec3(.195,.238,.323),vec3(.62,.67,.729)+max(0.,dot(N,sun))*vec3(.55,.465,.362)*shadow(wp),day);
   vec3 c=colour.rgb*light*(.946+.161*N.z+.068*N.x);
   float alpha=1.;
   if(abs(colour.w-9.)<.1)alpha=.3;
   if(abs(colour.w-10.)<.1)c+=night*vec3(.96,.85,.63);
   gl_FragColor=vec4(aerial(c,wp),alpha);
 }`
export class PublicSpace {
  constructor(scene, u, update) {
    this.meshes = [null]
    this.walkers = []
    this.tmp = new T.Object3D()
    const counts = [0, 520, 450, 235, 106, 210]
    for (const [j, draw] of [bench, litter, rack, shelter, pedestrian].entries()) {
      const k = j + 1,
        g = sculpt()
      draw(g)
      const part = g.finish(u)
      part.material.dispose()
      const mat = new T.ShaderMaterial({
        uniforms: u,
        vertexShader: vs,
        fragmentShader: fs,
        defines: k === 5 ? { WALKER: 1 } : {},
        side: T.DoubleSide,
        transparent: k === 4
      })
      const mesh = new T.InstancedMesh(part.geometry, mat, counts[k])
      if (k === 5) mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(counts[k] * 3), 3)
      mesh.frustumCulled = false
      mesh.visible = false
      mesh.count = 0
      scene.add(mesh)
      this.meshes.push(mesh)
    }
    compressed('./data/streets/public.json.gz')
      .then((data) => {
        this.data = data
        update()
      })
      .catch(console.warn)
  }
  refresh(view, cam, flags) {
    const show = flags.roads && view.r < 650 && !!this.data
    const { x, y } = cam.position
    const key = [Math.round(x / 40), Math.round(y / 40), show, flags.traffic].join()
    if (key === this.last) return
    this.last = key
    for (const mesh of this.meshes.slice(1)) {
      mesh.count = 0
      mesh.visible = false
    }
    this.walkers.length = 0
    if (!show) return
    const points = []
    for (let i = Math.round(x / 400) - 2; i <= Math.round(x / 400) + 2; i++) {
      for (let j = Math.round(y / 400) - 2; j <= Math.round(y / 400) + 2; j++) {
        const data = this.data[i + '_' + j] || []
        for (let p = 0; p < data.length; p += 5) {
          const u = data[p] / 10,
            v = data[p + 1] / 10,
            k = data[p + 2],
            a = data[p + 3] * 0.001,
            width = data[p + 4] / 10
          const dist = Math.hypot(u - x, v - y)
          if (dist > (k === 5 ? 345 : 580)) continue
          points.push({ x: u, y: v, k, a, width, dist })
        }
      }
    }
    const obj = this.tmp
    for (const p of points.sort((a, b) => a.dist - b.dist)) {
      const { x, y, k, a, width } = p,
        mesh = this.meshes[k]
      if (mesh.count >= mesh.instanceMatrix.count) continue
      if (k === 5) {
        if (!flags.traffic || this.walkers.length >= mesh.instanceMatrix.count) continue
        const seed = Math.abs(Math.sin(x * 0.72 + y * 0.22) * 753.18) % 1
        if (seed < 0.25) continue
        this.walkers.push({ ...p, seed, speed: 1.03 + 0.482 * seed, span: width * 0.414 })
      } else {
        obj.position.set(x, y, elev(x, y) + 0.118)
        obj.rotation.z = a
        obj.scale.set(k === 4 && width > 3 ? Math.min(1.9, width / 4.84) : 1, 1, 1)
        obj.updateMatrix()
        mesh.setMatrixAt(mesh.count++, obj.matrix)
      }
    }
    for (const mesh of this.meshes.slice(1, 5)) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.visible = mesh.count > 0
    }
  }
  animate(t) {
    if (!this.walkers.length) return
    const obj = this.tmp,
      mesh = this.meshes[5]
    mesh.visible = true
    mesh.count = this.walkers.length
    for (let i = 0; i < mesh.count; i++) {
      const { x, y, a, speed, span, seed } = this.walkers[i]
      const d = (t * speed + seed * 4 * span) % (4 * span)
      const s = d < 2 * span ? d - span : 3 * span - d
      const u = x + Math.cos(a) * s,
        v = y + Math.sin(a) * s
      obj.position.set(u, v, elev(u, v) + 0.188)
      obj.rotation.z = a + (d > 2 * span ? Math.PI : 0)
      obj.scale.setScalar(0.91 + 0.14 * ((seed * 3) % 1))
      obj.updateMatrix()
      mesh.setMatrixAt(i, obj.matrix)
      mesh.instanceColor.setXYZ(i, t * speed * 4.68 + seed * 34, (seed * 43) % 1, 0)
    }
    mesh.instanceColor.needsUpdate = mesh.instanceMatrix.needsUpdate = true
  }
}
