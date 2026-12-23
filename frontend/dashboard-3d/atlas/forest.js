import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { elev } from './terrain.js'
import { atm } from './shaders.js'

// Two levels share one instance buffer per tile. The crown dimensions use measured heights where possible.
function botanical(detailed) {
  const pieces = []
  function add(g, k) {
    if (g.index) g = g.toNonIndexed()
    g.deleteAttribute('uv')
    g.setAttribute('plant', new T.BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1))
    pieces.push(g)
  }
  add(new T.CylinderGeometry(0.01, 0.022, 0.56, 5).rotateX(Math.PI / 2).translate(0, 0, 0.28), 0)
  if (!detailed) add(new T.IcosahedronGeometry(1, 0).scale(0.39, 0.39, 0.39).translate(0, 0, 0.648), 1)
  else {
    for (let i = 0; i < 8; i++) {
      let t = i * 2.39,
        r = i < 5 ? 0.19 : i < 7 ? 0.124 : 0
      let x = Math.cos(t) * r,
        y = Math.sin(t) * r
      let z = i < 5 ? 0.53 + 0.03 * i : i < 7 ? 0.757 : 0.83
      let rad = i < 5 ? 0.204 : 0.18
      let g = new T.IcosahedronGeometry(1, 0)
        .rotateX(i * 0.63)
        .scale(rad, rad, 0.224)
        .translate(x, y, z)
      add(g, 1 + 0.11 * Math.sin(t))
      if (i < 5) {
        const v = new T.Vector3(x, y, z - 0.24)
        add(
          new T.CylinderGeometry(0.005, 0.013, v.length(), 3)
            .applyQuaternion(
              new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.clone().normalize())
            )
            .translate(x * 0.5, y * 0.5, (z + 0.24) * 0.5),
          0
        )
      }
    }
  }
  const g = mergeGeometries(pieces)
  for (let p of pieces) p.dispose()
  return g
}
const vertex =
  atm +
  `
uniform float season;
attribute float plant;
varying vec3 world,base;
varying float seed,sunward,leaf;
void main(){
 seed=instanceColor.r;
 leaf=plant;
 vec3 p=position;
 vec4 q=instanceMatrix*vec4(p,1.);
 world=q.xyz;
 world.xy+=.053*sin(moveT*1.35+seed*22.+p.z*2.)*plant*p.z;
 sunward=.28+.64*max(0.,dot(normalize(mat3(instanceMatrix)*normal),sun))+.18*p.z;
 vec3 bark=vec3(.27,.214,.162);
 vec3 green=mix(vec3(.151,.213,.117),vec3(.422,.459,.246),seed);
 float deciduous=step(.16,seed);
 float winter=deciduous*(1.-smoothstep(2.4,4.6,season)+smoothstep(9.9,11.3,season));
 float autumn=deciduous*smoothstep(8.35,9.64,season)*(1.-winter);
 green=mix(green,vec3(.39+.32*seed,.253+.17*seed,.074),autumn);
 green=mix(green,vec3(.281,.237,.194)*(.92+seed*.42),winter);
 leaf+=winter*2.;
 base=plant<.5?bark:green*plant;
 gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`
const fragment =
  atm +
  `
varying vec3 world,base;
varying float seed,sunward,leaf;
void main(){
 vec2 uv=world.xy+world.z*vec2(.673,.92);
 float raw=noise(uv*4.)*.52+noise(uv*1.17)*.48;
 if(leaf>.5&&raw<.24+.28*smoothstep(1.2,2.95,leaf))discard;
 float lit=shadow(world);
 vec3 light=mix(vec3(.073,.112,.187),vec3(.451,.553,.665)+vec3(.752,.65,.518)*sunward*smoothstep(.57,1.,lit),day);
 vec3 color=base*light*(.54+.94*raw);
 gl_FragColor=vec4(aerial(color,world),1.);
}`
export class Forest {
  constructor(u) {
    this.low = botanical(false)
    this.high = botanical(true)
    this.mat = new T.ShaderMaterial({
      uniforms: u,
      vertexShader: vertex,
      fragmentShader: fragment,
      side: T.DoubleSide
    })
  }
  append(ch, mappedTrees, plants) {
    const tree = [],
      lamps = [],
      seen = new Set()
    const key = (x, y) => Math.floor(x / 4) * 100000 + Math.floor(y / 4)
    for (let i = 0; i < mappedTrees.length; i += 3) {
      const x = mappedTrees[i],
        y = mappedTrees[i + 1],
        s = Math.abs((x * 74.183 - y * 6.112) % 1)
      if (mappedTrees[i + 2]) {
        seen.add(key(x, y))
        tree.push([x, y, 6.1 + 8.1 * s])
      } else lamps.push(x, y, elev(x, y) + 5.86, 2.4, s > 0.76 ? 1 : 0)
    }
    for (let i = 0; i < plants.length; i += 3) {
      const x = plants[i],
        y = plants[i + 1]
      if (!seen.has(key(x, y))) tree.push([x, y, plants[i + 2]])
    }
    if (tree.length) {
      const mesh = new T.InstancedMesh(this.low, this.mat, tree.length)
      const obj = new T.Object3D()
      for (let i = 0; i < tree.length; i++) {
        const [x, y, h] = tree[i],
          s = Math.abs((x * 2.638 - y * 33.22) % 1)
        const w = Math.min(14, h * (0.78 + 0.38 * s))
        obj.scale.set(w, w * (0.78 + 0.3 * s), h)
        obj.position.set(x, y, elev(x, y) - 0.15)
        obj.rotation.z = 6.28 * s
        obj.updateMatrix()
        mesh.setMatrixAt(i, obj.matrix)
        mesh.setColorAt(i, new T.Color(s, 0, 0))
      }
      mesh.layers.enable(2)
      ch.trees = mesh
      ch.add(mesh)
    }
    return lamps
  }
}

// Live aerial imagery is used in memory only. Find coarse, textured clusters of green.
// Never treat these estimated crowns as measured trees or export them as map data.
export function canopy(bitmap, west, south, size, mappedTrees) {
  if (!bitmap || bitmap.width !== 256) return []
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const g = canvas.getContext('2d', { willReadFrequently: true })
  g.drawImage(bitmap, 0, 0)
  const pixels = g.getImageData(0, 0, 256, 256).data,
    step = size / 256
  const used = new Set()
  const key = (x, y) => Math.floor(x / 7) * 100000 + Math.floor(y / 7)
  for (let i = 0; i < mappedTrees.length; i += 3) if (mappedTrees[i + 2]) used.add(key(mappedTrees[i], mappedTrees[i + 1]))
  const points = []
  for (let j = 2; j < 254; j += 3)
    for (let i = 2; i < 254; i += 3) {
      let count = 0,
        min = 255,
        max = 0
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const p = ((j + dy) * 256 + i + dx) * 4,
            r = pixels[p],
            green = pixels[p + 1],
            b = pixels[p + 2]
          if (green > r + 2 && green > b + 8 && green < 178 && green > 35) count++
          min = Math.min(min, green)
          max = Math.max(max, green)
        }
      if (count < 6 || max - min < 19 || min > 133) continue
      const x = west + step * (i + 0.5),
        y = south + step * (j + 0.5)
      const s = Math.abs((x * 74.183 - y * 6.112) % 1)
      if (used.has(key(x, y))) continue
      points.push(x + 1.6 * (s - 0.5), y + 1.9 * (((s * 9) % 1) - 0.5), 7.8 + 7.64 * s)
    }
  return points
}
