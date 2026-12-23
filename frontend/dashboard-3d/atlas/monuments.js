import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { atm } from './shaders.js'
import { elev } from './terrain.js'
import { xy } from './geo.js'
const V = T.Vector3,
  pi = Math.PI
const shader = `
attribute vec4 paint;
uniform float clockT;
varying vec3 wp,n;
varying vec4 col;
void main(){
 vec3 p=position;
 col=paint;
 if(paint.w<0.){
   // Each of the four clock faces has a local vertical and a horizontal axis.
   vec3 axis=abs(p.x)>abs(p.y)?vec3(sign(p.x),0.,0.):vec3(0.,sign(p.y),0.);
   vec3 right=cross(vec3(0.,0.,1.),axis);
   float angle=6.28318530718*fract(clockT/(paint.w< -1.5?1.:12.));
   float r=dot(p,right),v=p.z-152.;
   p+=right*(r*cos(angle)+v*sin(angle)-r);
   p.z=152.+v*cos(angle)-r*sin(angle);
   col.w=0.;
 }
 wp=(modelMatrix*vec4(p,1.)).xyz;n=mat3(modelMatrix)*normal;
 gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`
const frag =
  atm +
  `
varying vec3 wp,n;
varying vec4 col;
void main(){
 vec3 norm=normalize(n);
 float lambert=max(0.,dot(norm,sun));
 vec3 base=col.rgb*(vec3(.092,.149,.235)+day*vec3(.49,.53,.556)+day*lambert*shadow(wp)*vec3(.57,.48,.394)+dusk*.145);
 base*=.87+.13*norm.z+.13*norm.x+.04*hash(floor(wp.xz*4.));
 base+=night*col.w*col.rgb*(.82+.18*norm.y);
 gl_FragColor=vec4(aerial(base,wp),1.);
}`
export function sculpt() {
  const parts = []
  function push(g, color, k = 0) {
    if (g.index) {
      let prev = g
      g = g.toNonIndexed()
      prev.dispose()
    }
    let rgba = [(color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, k]
    let p = new Float32Array(g.attributes.position.count * 4)
    for (let i = 0; i < p.length; i += 4) p.set(rgba, i)
    g.setAttribute('paint', new T.BufferAttribute(p, 4))
    g.deleteAttribute('uv')
    parts.push(g)
  }
  function box(x, y, z, w, d, h, c, k = 0, rot = 0) {
    push(new T.BoxGeometry(w, d, h).rotateZ(rot).translate(x, y, z), c, k)
  }
  function rod(a, b, r, c, k = 0, r2 = r, s = 7) {
    let x = new V(...a),
      y = new V(...b),
      v = y.clone().sub(x),
      mid = x.clone().lerp(y, 0.5)
    let g = new T.CylinderGeometry(r2, r, v.length(), s)
      .applyQuaternion(new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), v.normalize()))
      .translate(...mid.toArray())
    push(g, c, k)
  }
  function sheet(a, b, c, d, co, k) {
    const tri = new T.BufferGeometry()
    tri.setAttribute('position', new T.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3))
    tri.computeVertexNormals()
    push(tri, co, k)
  }
  function finish(u) {
    const m = new T.Mesh(
      mergeGeometries(parts),
      new T.ShaderMaterial({ uniforms: u, vertexShader: shader, fragmentShader: frag, side: T.DoubleSide })
    )
    parts.forEach((p) => p.dispose())
    m.layers.enable(2)
    return m
  }
  return { box, rod, sheet, push, finish }
}
function palace(u) {
  const { box, rod, sheet, finish } = sculpt(),
    honey = 0xffd18e,
    limestone = 0xeed4b4,
    coal = 0x293449,
    gold = 0xf6a85b
  box(0, 0, 103, 41.8, 41.8, 71, limestone, 0.4)
  box(0, 0, 153, 16.9, 16.9, 30, limestone, 0.56)
  for (let [z, w, h] of [
    [66, 45, 2],
    [70, 44.4, 1.3],
    [112, 43, 0.9],
    [114, 44, 2],
    [128, 44.6, 1],
    [131, 45, 1.3],
    [136, 44, 1],
    [139, 43, 2],
    [141, 26, 2],
    [143, 22, 2],
    [165, 18.6, 2],
    [168, 19.5, 2],
    [170, 17, 1.4],
    [172, 15, 2],
    [174, 13, 2]
  ]) {
    box(0, 0, z, w, w, h, limestone, 0.59)
    box(0, 0, z + h * 0.5 + 0.14, w + 0.44, w + 0.44, 0.32, honey, 1)
  }
  for (let q = 0; q < 4; q++) {
    const a = pi * 0.5 * q
    let point = (x, d, z) => [x * Math.cos(a) - d * Math.sin(a), d * Math.cos(a) + x * Math.sin(a), z]
    const panel = (x, d, z, w, b, h, c, k) => box(...point(x, d, z), w, b, h, c, k, a)
    for (let i = -6; i <= 6; i++) {
      let x = i * 3.18
      panel(x, 21.64, 91, 0.59, 0.78, 42, limestone, 0.61)
      panel(x, 21.83, 121, 0.74, 0.98, 14, limestone, 0.76)
      panel(x, 21.84, 127.6, 1.4, 1, 0.8, honey, 0.88)
      for (let j = 0; j < 9; j++)
        panel(x + 1.57, 21.56, 72.3 + j * 4.63, 1.49, 0.18, 2.93, coal, j % 3 === 0 ? 0.37 : 0)
      panel(x + 1.57, 21.38, 121, 2.13, 0.37, 11, coal, 0.14)
      panel(x, 21.24, 134.5, 1.22, 1.3, 4.7, limestone, 0.54)
    }
    for (let x of [-19.37, 19.37]) {
      panel(x, 19.4, 141, 3.8, 3.8, 7.8, limestone, 0.63)
      rod(point(x, 19.4, 144.3), point(x, 19.4, 153), 2.6, honey, 0.74, 0.05, 4)
    }
    for (let x = -7.6; x <= 8; x += 1.9) panel(x, 8.5, 160, 0.43, 0.65, 9.5, honey, 0.78)
    rod(point(0, 8.58, 152), point(0, 8.82, 152), 3.7, coal, 0.15, 3.7, 48)
    rod(point(0, 8.83, 152), point(0, 8.89, 152), 3.2, 0xfff0cc, 1.85, 3.2, 48)
    for (let k = 0; k < 12; k++) {
      let v = (k * pi) / 6
      rod(
        point(2.57 * Math.cos(v), 8.94, 152 + 2.57 * Math.sin(v)),
        point(3.12 * Math.cos(v), 8.94, 152 + 3.12 * Math.sin(v)),
        0.098,
        coal,
        0
      )
    }
    rod(point(0, 9.07, 152), point(0, 9.07, 153.85), 0.17, coal, -1)
    rod(point(0, 9.16, 152), point(0, 9.16, 154.6), 0.112, coal, -2)
    let P = (x, d, z) => point(x, d, z)
    sheet(P(-6.3, 6.3, 174), P(6.3, 6.3, 174), P(1.4, 1.4, 200), P(-1.4, 1.4, 200), 0x6f8079, 0.44)
    rod(point(6.3, 6.3, 174), point(1.4, 1.4, 200), 0.245, gold, 0.99, 0.14)
  }
  rod([0, 0, 196], [0, 0, 213], 1.85, limestone, 0.74, 0.82, 14)
  rod([0, 0, 213], [0, 0, 237], 0.71, honey, 1.22, 0.13)
  for (let z of [201, 206, 210, 215, 221]) {
    rod([0, 0, z], [0, 0, z + 0.63], z < 211 ? 2.16 : 1.04, honey, 1.3)
  }
  rod([0, 0, 236], [0, 0, 237.4], 0.58, 0xff2b10, 2.5)
  const mesh = finish(u)
  mesh.rotation.z = 0.345
  return mesh
}
function stadium(u) {
  const { box, rod, sheet, finish } = sculpt()
  let white = 0xe3e1d9,
    steel = 0xa9abae
  const ring = (m, d, z) => [155 * d * Math.cos((m * pi) / 36), 132 * d * Math.sin((m * pi) / 36), z]
  // The roof opening follows the rounded rectangle visible on the GUGiK sheet.
  const rim = (i, d, z) => {
    const t = (i * pi) / 36,
      c = Math.cos(t),
      s = Math.sin(t)
    const r = 1 / Math.pow(Math.abs(c) ** 3.65 + Math.abs(s) ** 3.65, 1 / 3.65)
    return [73 * d * r * c, 51 * d * r * s, z]
  }
  box(0, 0, 2, 145, 100, 3, 0x35463c, 0.31)
  for (let i = 0; i < 14; i++) box((i - 6.5) * 7.5, 0, 3.55, 7.5, 68, 0.1, i % 2 ? 0x418434 : 0x54943b, 0.8)
  const line = (a, b) => rod([a[0], a[1], 3.72], [b[0], b[1], 3.72], 0.13, white, 1)
  line([0, -34], [0, 34])
  for (let side of [-1, 1]) {
    line([-52.5, side * 34], [52.5, side * 34])
    line([side * 52.5, -34], [side * 52.5, 34])
    for (const [x, y] of [
      [36, 20.15],
      [47, 9.16]
    ]) {
      line([x * side, -y], [x * side, y])
      for (let dir of [-1, 1]) line([x * side, dir * y], [52.5 * side, dir * y])
    }
    for (let d of [-3.66, 3.66]) rod([side * 52.5, d, 3.7], [side * 52.5, d, 6.14], 0.13, white, 0.84)
    rod([side * 52.5, -3.66, 6.14], [side * 52.5, 3.66, 6.14], 0.13, white, 0.84)
  }
  const circle = (i) => [9.15 * Math.sin((i * pi) / 18), 9.15 * Math.cos((i * pi) / 18)]
  for (let i = 0; i < 36; i++) line(circle(i), circle(i + 1))
  for (let i = 0; i < 72; i++) {
    let a = (d, z) => ring(i, d, z),
      b = (d, z) => ring(i + 1, d, z)
    for (let k = 0; k < 7; k++) {
      let z = 9 + k * 5,
        r = 0.88 + k * 0.015
      let c = ((Math.floor(i / 4) + Math.floor(k / 3)) % 2 === 0 ? k === 2 : k !== 4) ? 0xce203b : white
      sheet(a(r, z), b(r, z), b(r + 0.015, z + 4.78), a(r + 0.015, z + 4.78), c, 0.74)
    }
    const r1 = rim(i, 1, 51),
      r2 = rim(i + 1, 1, 51)
    for (let j = 0; j < 17; j++) {
      const d = 0.45 + 0.022 * j,
        z = 4 + 1.98 * j
      const color = j === 7 || j === 8 ? 0x474b4d : (i + j) % 7 === 0 ? 0xc7b5af : j % 2 ? 0xad152f : 0xe32a35
      sheet(a(d, z), b(d, z), b(d + 0.022, z + 1.98), a(d + 0.022, z + 1.98), color, 0.52)
    }
    sheet(a(0.99, 44), b(0.99, 44), r2, r1, i % 3 === 0 ? 0xc0c7ca : 0xd9d8d1, 0.43)
    sheet(a(0.88, 9), b(0.88, 9), b(0.88, 0.4), a(0.88, 0.4), i % 4 ? 0x686f75 : 0x353942, 0.38)
    rod(a(0.964, 0), a(1.06, 72), 0.78, steel, 0.49, 0.42)
    rod(a(1.06, 72), r1, 0.21, white, 0.82)
    rod(r1, r2, 0.56, white, 1.3)
    rod(a(1, 44), b(1, 44), 0.69, white, 0.87)
    rod(a(1, 44.4), [r1[0], r1[1], 51.4], 0.34, steel, 0.36)
    if (i % 3 === 0) rod(r1, [0, 0, 80], 0.15, white, 0.67)
  }
  rod([0, 0, 36], [0, 0, 107], 1.3, white, 0.88, 0.57)
  box(0, 0, 36, 16, 16, 7, 0x1d333e, 0.6)
  let g = finish(u)
  g.rotation.z = -1.033
  g.position.set(...xy(21.045716, 52.239473), elev(...xy(21.045716, 52.239473)))
  return g
}
export function landmarks(u) {
  let root = new T.Group()
  root.add(palace(u), stadium(u), bridge(u))
  return root
}

// Average bearing of the two GUGiK BDOT10k SKJZ carriageways. The mast position follows the orthophoto.
function bridge(u) {
  const { box, rod, sheet, finish } = sculpt()
  const concrete = 0xc6ceca,
    steel = 0x94a9b5,
    lamp = 0xffdbac,
    wire = 0xc3e6ee
  const z = 11
  box(-64, 0, z - 1.2, 479, 30.4, 2.4, 0x71777a)
  for (const [x, end] of [
    [-303.5, -351],
    [175.5, 221]
  ]) {
    sheet([x, -15, z], [end, -15, -1], [end, 15, -1], [x, 15, z], 0x666e76, 0.06)
    for (let s of [-1, 1]) rod([x, s * 15, z + 1], [end, s * 15, 0.15], 0.32, steel, 0.48)
  }
  box(-64, 0, z + 0.12, 479, 18, 0.24, 0x484f56)
  box(-64, 0, z + 0.28, 479, 1.3, 0.55, steel, 0.23)
  for (const x of [-266, -219, -174, 0, 85, 154]) {
    box(x, 0, z - 3, 4, 26, 2, concrete)
    for (const s of [-1, 1]) box(x, s * 9, -1, 3.8, 4, 20, concrete)
  }
  for (const s of [-1, 1]) {
    const y = s * 11
    box(-64, s * 15, z + 0.45, 479, 0.33, 1.3, steel, 0.4)
    box(-64, s * 15, z + 1.18, 479, 0.22, 0.21, wire, 1.5)
    box(-64, s * 9.3, z + 0.28, 479, 0.48, 0.56, concrete, 0.4)
    for (let x = -298; x < 174; x += 9) box(x, s * 4.9, z + 0.27, 3, 0.18, 0.04, 0xf1dfc2, 0.24)
    for (let x = -291; x < 171; x += 28) {
      rod([x, y, z], [x, y, z + 8], 0.125, steel, 0.1)
      rod([x, y, z + 8], [x, s * 8, z + 8.4], 0.14, lamp, 1.55)
    }
    rod([0, s * 15, 1], [0, 0, 63], 3.02, concrete, 0.62, 2.15, 8)
    for (let k = 0; k < 12; k++) {
      let top = [0, s * 1.6, 58 + k * 2.58]
      for (const x of [-29 - k * 12.7, 24 + k * 10.9])
        rod(top, [x, s * 10, z + 0.6], 0.235, wire, 0.78, 0.181)
    }
  }
  box(0, 0, 74.5, 4.2, 4.5, 31, concrete, 0.74)
  box(0, 0, 90, 3.3, 3.5, 0.4, 0xff4332, 2)
  const g = finish(u),
    p = xy(21.034956, 52.242242)
  g.rotation.z = 0.61895
  g.position.set(...p, elev(...p))
  return g
}
