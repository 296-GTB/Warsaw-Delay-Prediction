import * as T from 'three'
import earcut from 'earcut'
import { xy } from './geo.js'
import { elev } from './terrain.js'
import { atm } from './shaders.js'
import { extent as bounds, width, height, heights } from './towersGrid.js'

// Geographic coordinates set the anchors. Mesh dimensions below are in metres.
// The skyline models share one facade program and one city-height field.
const vertex = `
attribute vec4 panel;
attribute vec3 paint;
varying vec3 worldP,worldN,tint;
varying vec4 bay;
void main(){
 worldP=(modelMatrix*vec4(position,1.)).xyz;
 worldN=mat3(modelMatrix)*normal;
 bay=panel;tint=paint;
 gl_Position=projectionMatrix*viewMatrix*vec4(worldP,1.);
}`

const fragment =
  atm +
  `
uniform sampler2D districtRoof;
uniform vec4 districtBounds;
varying vec3 worldP,worldN,tint;
varying vec4 bay;

// A ray leaving a window sees the height field of the surrounding city.
// The closest hit contributes depth, silhouette and a facade in the reflection.
vec3 cityReflection(vec3 origin,vec3 ray){
  vec3 sky=skyColor(ray);
  float distanceM=9.;
  float hit=-1.;
  vec3 q=origin;
  if(ray.z<.74){
    for(int k=0;k<33;k++){
      q=origin+ray*distanceM;
      vec2 uv=(q.xy-districtBounds.xy)/districtBounds.zw;
      if(q.z>260.||any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))break;
      float roof=texture2D(districtRoof,uv).r*255.;
      if(q.z<=roof){hit=roof;break;}
      distanceM=distanceM*1.142+1.9;
    }
  }
  vec3 col=sky;
  if(hit>0.){
    vec2 hcell=vec2(dot(q.xy,vec2(.31,.28)),q.z*.29);
    float lit=hash(floor(hcell)+hit);
    vec3 reflectedWall=mix(vec3(.103,.133,.16),vec3(.39,.405,.42),day);
    col=reflectedWall*(.74+.39*lit+.25*hash(vec2(hit,hit*.27)));
    col+=night*vec3(.47,.33,.15)*step(.81,lit);
    col=mix(col,sky,clamp(distanceM/1400.,.04,.89));
  } else if(ray.z<0.){
    float grime=noise(q.xy*.027)*.48+noise(q.xy*.2)*.19;
    vec3 ground=mix(vec3(.043,.061,.084),vec3(.34,.362,.377),day)*(.68+grime);
    ground+=vec3(.37,.19,.055)*night*smoothstep(.86,1.,noise(q.xy*.042));
    col=mix(ground,sky,smoothstep(-.24,.01,ray.z)*.69);
  } else {
    vec2 clouds=ray.xy/(.10+ray.z);
    col=mix(sky,vec3(.9,.91,.92),.33*day*smoothstep(.53,.86,noise(clouds*4.)));
  }
  return col;
}
float lineAA(float d,float halfWidth,float px){
 return 1.-smoothstep(halfWidth-px,halfWidth+px,d);
}
void main(){
 vec3 n=normalize(worldN),eye=normalize(cameraPosition-worldP);
 if(dot(n,eye)<0.)n=-n;
 float shade=shadow(worldP);
 float light=max(0.,dot(n,sun))*shade;
 vec3 diff=vec3(.108,.151,.208)+vec3(.49,.54,.575)*day
         +dusk*vec3(.186,.158,.149)+day*light*vec3(.59,.495,.387);
 vec3 c=tint*diff*(.83+.14*n.z+.05*n.y+.055*n.x);
 float kind=bay.z;
 if(kind>5.5){
   // Each roof pane is a physical triangle. Barycentric coordinates keep
   // the steel joints visible without building thousands of extra tubes.
   vec3 bary=vec3(bay.xy,1.-bay.x-bay.y);
   vec3 dx=max(fwidth(bary),vec3(.001));
   vec3 ribs=1.-smoothstep(.032-dx*.55,.032+dx*.55,bary);
   float seen=1.-smoothstep(.40,1.3,dx.x+dx.y);
   float rib=mix(.16,max(ribs.x,max(ribs.y,ribs.z)),seen);
   float rng=hash(vec2(floor(bay.w+.5),24.));
   vec3 ray=reflect(-eye,n);
   vec3 ref=cityReflection(worldP+n*3.,ray);
   float fr=pow(1.-clamp(dot(n,eye),0.,1.),3.);
   float atrium=.41+.59*noise((worldP.xy-eye.xy*5.)*.17);
   vec3 interior=mix(vec3(.09,.17,.22),vec3(.93,.68,.39)*atrium,night);
   c=mix(interior,ref*tint*(.94+.10*rng),.58+.35*fr-.24*night);
   c+=vec3(1.,.92,.76)*(.55*day+.24*dusk)*shade*pow(max(0.,dot(ray,sun)),170.);
   vec3 steel=vec3(.61,.70,.74)*diff+night*vec3(.19,.21,.23);
   c=mix(c,steel,rib*.91);
 }else if(kind<.5){
   float power=bay.w;
   if(power>2.5)power=.72+1.26*smoothstep(.75,1.,sin(moveT*3.2));
   c+=night*power*tint;
   c+=.16*day*pow(max(0.,dot(reflect(-eye,n),sun)),45.)*shade;
 } else {
   bool sail=kind>1.5&&kind<2.5;
   bool hotel=kind>2.5&&kind<3.5;
   bool spire=kind>3.5&&kind<4.5;
   bool crown=kind>4.5;
   vec2 cv=fract(bay.xy),id=floor(bay.xy);
   vec2 px=max(.56*fwidth(bay.xy),vec2(.003));
   float nearDetail=1.-smoothstep(.20,1.12,px.x+px.y);
   float rng=hash(id+bay.w*193.);
   float row=hash(vec2(id.y,bay.w*37.));
   float room=hash(vec2(floor(id.x*.25)+bay.w*23.,id.y));
   float angle=max(0.,dot(eye,n));
   vec3 tangent=normalize(vec3(-n.y,n.x,.0001));
   float parallax=dot(eye,tangent)/max(.37,angle);
   vec3 reflected=reflect(-eye,normalize(n+tangent*(rng-.5)*.021+vec3(0.,0.,(row-.5)*.014)));
   vec3 scenery=cityReflection(worldP+n*2.,reflected);
   vec3 glass=scenery*(.81+.12*rng+.094*row)*tint+vec3(.017,.041,.061)*(.75+.25*day);
   float slabDist=min(cv.y,1.-cv.y);
   float sideDist=min(cv.x,1.-cv.x);
   float slab=lineAA(slabDist,hotel?.117:sail?.099:spire?.077:.067,px.y);
   float mullion=lineAA(sideDist,hotel?.092:.034,px.x);
   float crossbar=lineAA(slabDist,.012,px.y);
   float blindHeight=.55+.65*hash(id+vec2(bay.w,51.));
   float curtain=smoothstep(blindHeight-.02,blindHeight+.02,cv.y);
   float divider=lineAA(abs(fract(.25*(bay.x+parallax*1.16))-.5),.03,px.x*.25);
   float lampStripe=lineAA(abs(fract((bay.x+parallax*.87)*.54)-.5),.091,px.x*.44)*
      smoothstep(.50,.83,cv.y)*(1.-smoothstep(.88,.96,cv.y));
   float ceiling=.69+.24*cv.y+.32*lampStripe;
   vec3 farRoom=vec3(.104,.145,.165)*(.6+row*.43)*(1.-.41*divider);
   float roomOn=hotel?step(.61,room*.63+rng*.37):sail?step(.64,room*.68+rng*.32):
     step(.587,room*.44+row*.45+rng*.11);
   vec3 warmth=mix(vec3(1.,.62,.35),vec3(1.,.86,.68),room);
   if(!sail&&!hotel)warmth=mix(warmth,vec3(.83,.933,1.),.37+.54*row);
   float luminance=(.61+.28*room+.16*rng)*mix(.13,1.,night);
   float occupancy=roomOn*luminance;
   vec3 contents=mix(farRoom,warmth*ceiling*(1.-.44*divider),occupancy);
   contents=mix(contents,vec3(.73,.71,.64)*(.14+.42*day+.35*roomOn*night),curtain*.78);
   float fresnel=pow(1.-angle,3.);
   c=mix(glass,contents,clamp((.35+.46*roomOn*night)*(1.-.88*fresnel),0.,1.));
   c+=vec3(1.,.8,.56)*shade*pow(max(0.,dot(reflected,sun)),365.)*(day+.41*dusk);
   vec3 frame=diff*vec3(.27,.317,.35);
   vec3 fascia=glass*.66+frame*.32;
   if(sail){
     vec3 silver=diff*vec3(.94,.965,.977)*(.92+.08*rng);
     float flank=step(.73,hash(vec2(floor(id.x*.55)+bay.w,id.y)))*
        step(.23,hash(vec2(floor(id.y*.36),bay.w)));
     c=mix(c,silver,flank*.87);
     frame=silver*.85;
     fascia=silver*.82;
   }
   if(hotel){
     frame=diff*vec3(.87,.86,.794);
     fascia=diff*vec3(.74,.754,.718);
     c=mix(c,frame,.10);
   }
   if(spire)fascia=mix(glass*.75,vec3(.44,.55,.69)*diff,.37);
   if(crown){
     float vents=.5+.5*cos(bay.y*83.);
     c=mix(glass,vec3(.483,.53,.57)*diff*(.7+vents*.36),.79);
   }
   c=mix(c,fascia,slab*nearDetail);
   c=mix(c,frame,(.85*mullion+.14*crossbar)*nearDetail);
   c+=vec3(.045,.054,.062)*nearDetail*lineAA(abs(slabDist-.10),.011,px.y);
   c*=.81+.19*smoothstep(.0,24.,worldP.z);
 }
 gl_FragColor=vec4(aerial(c,worldP),1.);
}`

const TAU = Math.PI * 2
const { sin, cos, hypot } = Math
const nv = (x) => new T.Vector3(...x)
const point = (p, z) => [p[0], p[1], z]
const length = (p, q) => hypot(p[0] - q[0], p[1] - q[1])
const rgb = (hex) => [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]
const colorCache = new Map()
const shades = (hex) => {
  if (!colorCache.has(hex)) colorCache.set(hex, rgb(hex))
  return colorCache.get(hex)
}
const interval = (a, b, t) => a + (b - a) * t
const loc = (a, b, t) => a.map((x, i) => interval(x, b[i], t))

class Model {
  constructor() {
    this.pos = []
    this.attrib = []
    this.tint = []
  }
  put(p, paint, type, seed, u, v) {
    this.pos.push(...p)
    this.attrib.push(u, v, type, seed)
    this.tint.push(...shades(paint))
  }
  face(a, b, c, d, paint, seed = 0, type = 0, u0 = 0, u1 = 1, v0 = 0, v1 = 1) {
    this.put(a, paint, type, seed, u0, v0)
    this.put(b, paint, type, seed, u1, v0)
    this.put(c, paint, type, seed, u1, v1)
    this.put(a, paint, type, seed, u0, v0)
    this.put(c, paint, type, seed, u1, v1)
    this.put(d, paint, type, seed, u0, v1)
  }
  slab(loop, z, paint, emission = 0) {
    const indices = earcut(loop.flat())
    for (let id of indices) this.put(point(loop[id], z), paint, 0, emission, 0, 0)
  }
  walls(loop, lo, hi, paint, type = 0, seed = 0, cols = 1.5, pitch = 4.1, offset = 0) {
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i],
        b = loop[(i + 1) % loop.length]
      const count = Math.max(1, Math.round(length(a, b) / cols))
      this.face(
        point(a, lo),
        point(b, lo),
        point(b, hi),
        point(a, hi),
        paint,
        type ? seed + i * 0.11 : seed,
        type,
        0,
        count,
        (lo - offset) / pitch,
        (hi - offset) / pitch
      )
    }
  }
  prism(loop, lo, hi, paint, type = 0, seed = 0, cols = 1.5, pitch = 4.1, offset = 0, roof = 0x788087) {
    this.walls(loop, lo, hi, paint, type, seed, cols, pitch, offset)
    this.slab(loop, hi, type ? roof : paint)
    if (lo > 0) this.slab(loop, lo, type ? 0x464e54 : paint)
  }
  block(x, y, z, w, d, h, paint, emission = 0, rotation = 0) {
    const loop = [
      [-w, -d],
      [w, -d],
      [w, d],
      [-w, d]
    ].map(([u, v]) => [
      x + (u * cos(rotation) - v * sin(rotation)) / 2,
      y + (u * sin(rotation) + v * cos(rotation)) / 2
    ])
    this.prism(loop, z - h * 0.5, z + h * 0.5, paint, 0, emission)
  }
  tube(a, b, r, paint, emission = 0, rt = r, count = 5) {
    const v = nv(b).sub(nv(a)).normalize()
    const s = new T.Vector3(-v.y, v.x, 0)
    if (s.lengthSq() < 0.0001) s.set(1, 0, 0)
    s.normalize()
    const t = v.clone().cross(s)
    const circle = (p, r, i) =>
      nv(p)
        .addScaledVector(s, r * cos((i * TAU) / count))
        .addScaledVector(t, r * sin((i * TAU) / count))
        .toArray()
    let p = circle(a, r, 0),
      q = circle(b, rt, 0)
    for (let i = 1; i <= count; i++) {
      const p2 = circle(a, r, i),
        q2 = circle(b, rt, i)
      this.face(p, p2, q2, q, paint, emission)
      if (i > 1 && i < count) {
        for (const pt of [circle(b, rt, 0), q, q2]) this.put(pt, paint, 0, emission, 0, 0)
      }
      p = p2
      q = q2
    }
  }
  rail(loop, z, r, paint, emission = 0) {
    for (let i = 0; i < loop.length; i++)
      this.tube(point(loop[i], z), point(loop[(i + 1) % loop.length], z), r, paint, emission, r, 4)
  }
  finish(material, lon, lat, rotation, poiId, name) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
    geo.setAttribute('panel', new T.Float32BufferAttribute(this.attrib, 4))
    geo.setAttribute('paint', new T.Float32BufferAttribute(this.tint, 3))
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
    const mesh = new T.Mesh(geo, material)
    const p = xy(lon, lat)
    mesh.position.set(...p, elev(...p))
    mesh.rotation.z = rotation
    mesh.userData.poiId = poiId
    mesh.name = name
    mesh.layers.enable(2)
    return mesh
  }
}

const steel = 0xa7b0b4,
  graphite = 0x323d46,
  silver = 0xe1e7e8,
  limestone = 0xcecabe,
  red = 0xff371d
function deckGarden(g, x, y, h, s) {
  const stem = 1.84 + 0.5 * sin(s * 4.8)
  const size = 1.19 + 0.23 * cos(s * 5.2)
  g.tube([x, y, h], [x, y, h + stem], 0.113, 0x645749, 0, 0.084)
  const mid = [x + 0.09 * sin(s), y + 0.08 * cos(s), h + stem + 0.84]
  const green = [0x3f5841, 0x5d783e, 0x506942, 0x627743][s % 4]
  g.tube([x, y, h + stem - 0.91], mid, 0.57, green, 0.096, size, 7)
  g.tube(mid, [x + 0.22 * sin(s), y, h + stem + 2.01], size, green, 0.096, 0.57, 7)
}

// Stylised stepped tower and sky terraces.
function varso(material) {
  const g = new Model()
  const plan = (x,y,w,d) => [[x-w,y-d+4],[x-w+5,y-d],[x+w-4,y-d],[x+w,y-d+6],[x+w,y+d-5],[x+w-6,y+d],[x-w+4,y+d],[x-w,y+d-5]]
  for (const [x,y,w,d,z,Z] of [[0,0,31,23,-2,16],[0,0,26,19,16,177],[5,-1,21,17,177,205],[11,1,15,14,205,230]]) {
    const loop = plan(x,y,w,d)
    g.prism(loop,z,Z,0x9ec5df,1,1.04,1.48,4.11,0.26,0x839da0)
    for (let i=0;i<loop.length;i++) {
      const a=loop[i], b=loop[(i+1)%loop.length]
      g.tube([...a,z],[...a,Z+1],0.26,steel,0.5)
      g.tube([...a,Z+1],[...b,Z+1],0.38,steel,0.7)
    }
  }
  for(const [z,Z,r] of [[230,253,1.43],[253,278,1.05],[278,309,.62],[309,310,.68]])g.tube([10,1,z],[10,1,Z],r,z===309?0xff4034:steel,z===309?3:0.65)
  return g.finish(material,21.000156,52.228657,0.335,1,'Varso Tower')
}

function zlota(material) {
  const g = new Model()
  const podium = [
    [-26.6, -19.9],
    [-26.5, 18.7],
    [30.2, 18.9],
    [25.6, -19.9]
  ]
  const upper = [
    [-26.5, -19.9],
    [-26.5, 18.7],
    [13, 18.1],
    [18.8, -19.8]
  ]
  g.prism(podium, -2.5, 28, 0xc4d8da, 2, 0.56, 1.56, 3.54)
  g.prism(upper, 28, 32, 0xc6d8dd, 2, 0.65, 1.57, 3.54)
  for (const h of [5.4, 8.9, 12.4, 15.9, 19.4, 22.9, 26.4, 27.92]) g.rail(podium, h, 0.12, silver, 0.16)
  g.rail(upper, 32, 0.21, silver, 0.21)
  for (const x of [9.5, 14.4, 19.3, 24.2]) g.block(x, -21.5, 6.6, 4.7, 3.5, 0.27, 0xd5dadd, 0.24)
  const glass = 0xb3d5db
  const rear = [
    [-26.5, -19.9],
    [-26.5, 18.7],
    [-5.5, 17.4],
    [0.4, 15.65],
    [-2.2, -19.9]
  ]
  g.prism(rear, 32, 178.7, glass, 2, 2.1, 1.44, 3.26, 32, 0x828786)
  g.rail(rear, 178.8, 0.22, silver, 0.38)
  g.block(-15, -2.4, 181.85, 7.53, 14.15, 6.3, 0x787e85, 0.19)
  for (let i = 0; i < 5; i++) g.block(-15, -8.6 + 3 * i, 185.1, 6.5, 1.8, 0.58, 0xbec5c8, 0.27)
  // The 2012 laser-derived levels constrain how the unwrapped sail meets the roof.
  const south = (t) => 192 - 9.76 * t - 15.31 * t * t
  const wing = (u, v) => {
    const z = interval(32, south(u), v)
    const belt = Math.min(1, Math.max(0, (z - 32) / 160))
    const arc = 4.1 * Math.sin(Math.PI * belt)
    const x = -0.13 + u * 2.35 + u * u * 3.13 + arc + 1.55 * belt - 6.1 * u * belt * belt
    const y = -22.25 + u * 39.4 - belt * 1.28 + u * belt * 1.16
    return [x, y, z]
  }
  const frame = (u, v) => [...wing(u, v)]
  const segments = 19,
    levels = 49
  for (let k = 0; k < segments; k++) {
    let u = k / segments,
      U = (k + 1) / segments
    for (let j = 0; j < levels; j++) {
      let v = j / levels,
        V = (j + 1) / levels
      const a = wing(u, v),
        b = wing(U, v),
        c = wing(U, V),
        d = wing(u, V)
      g.face(a, b, c, d, 0xbfdfeb, 1.031, 2, u * 29, U * 29, (a[2] - 32) / 3.26, (d[2] - 32) / 3.26)
      if (j % 7 === 0) g.tube(a, b, 0.055, silver, 0.19, 0.055, 4)
      if (k === 0 || k === segments - 1) {
        const left = k === 0,
          edge = left ? a : b,
          top = left ? d : c
        const x = left ? -19.46 : -6
        const y = left ? -21.54 : 17.44
        const lo = [x, y, edge[2]],
          hi = [x, y, top[2]]
        const setback = [x, left ? -19.89 : 16.05, edge[2]],
          rise = [x, left ? -19.89 : 16.05, top[2]]
        g.face(
          lo,
          edge,
          top,
          hi,
          glass,
          0.874,
          2,
          0,
          left ? 15 : 9,
          (edge[2] - 32) / 3.26,
          (top[2] - 32) / 3.26
        )
        g.face(lo, hi, rise, setback, 0xe4e7e4, 0.19)
        g.tube(edge, top, 0.238, silver, 0.82, 0.238, 5)
        if (left) g.tube(lo, hi, 0.18, silver, 0.63, 0.18, 4)
      }
    }
    const a = frame(u, 1),
      b = frame(U, 1)
    g.tube(a, b, 0.36, silver, 1.02, 0.36, 5)
    const c = [-19.46 + 13.46 * U, -21.54 + 38.98 * U, b[2]]
    const d = [-19.46 + 13.46 * u, -21.54 + 38.98 * u, a[2]]
    g.face(a, b, c, d, 0xc3cccc, 0.19)
    g.face(c, d, [d[0], d[1], 164], [c[0], c[1], 164], silver, 0.16)
    g.tube(c, d, 0.16, silver, 0.51, 0.16, 4)
  }
  const tip = wing(0, 1)
  g.tube([tip[0], tip[1], 191.8], [tip[0], tip[1], 192.4], 0.24, red, 3)
  for (let j = 0; j < 5; j++) {
    const h = 32 + 3.26 * j
    g.block(-26.61, 0, h, 0.28, 9.3, 0.57, silver, 0.23)
  }
  return g.finish(material, 21.00244, 52.23122, 0.335, 10, 'Złota 44')
}

function intercontinental(material) {
  const g = new Model()
  const base = [
    [-21.3, -21],
    [-21.1, 20.9],
    [21.5, 21],
    [21.3, -20.5]
  ]
  const lower = [
    [-11.7, -12.9],
    [-12.2, 18.7],
    [3, 19],
    [18.2, -12.3]
  ]
  const pier = [
    [20, 14.1],
    [15.2, 19.2],
    [19.9, 19.3]
  ]
  const upper = [
    [-11.7, -12.9],
    [-12.2, 18.7],
    [19.9, 19.3],
    [20.5, -11.7]
  ]
  const glass = 0xb4d5dc
  g.prism(base, -2.5, 15.25, glass, 3, 0.18, 2.44, 3.85)
  g.rail(base, 15.16, 0.41, limestone, 0.34)
  g.prism(lower, 15.25, 64.05, glass, 3, 0.99, 2.1, 3.26, 15.25)
  g.prism(pier, 15.25, 64.05, limestone, 0, 0.12)
  g.prism(upper, 64.05, 154, glass, 3, 0.99, 2.1, 3.26, 15.25)
  g.rail(upper, 64.1, 0.59, limestone, 0.35)
  g.rail(upper, 153.7, 0.45, limestone, 0.47)
  for (const [x, y] of upper) {
    g.block(x, y, 109, 0.72, 0.72, 90, limestone, 0.17)
  }
  for (let z = 18.6; z < 153; z += 6.52) g.rail(z < 64.04 ? lower : upper, z, 0.095, limestone, 0.14)
  const blade = [
    [18.2, -12.3],
    [3, 19],
    [3.58, 19],
    [18.73, -12.13]
  ]
  g.prism(blade, 15.25, 164, 0xc7c8c0, 0, 0.32)
  g.rail(blade, 164, 0.18, silver, 0.84)
  g.block(-3, 1, 156, 16.9, 18.2, 4, 0x919796, 0.13)
  for (let j = 0; j < 5; j++) g.block(-3, -6 + j * 3.5, 158.25, 15.3, 2.6, 0.6, steel, 0.14)
  for (let j = 0; j < 5; j++) g.block(-10 + 5.9 * j, -20.9, 3.5, 0.45, 0.45, 7, limestone, 0.35)
  g.block(3, -22, 5, 21, 3.5, 0.45, limestone, 0.65)
  return g.finish(material, 21.00247105, 52.2323492, 0.335, 17, 'InterContinental')
}

// Both outer glass shells open toward the top of the courtyard. The separate
// plant deck and two antenna shafts preserve the landmark's forked silhouette.
function spire(material) {
  const g = new Model()
  const blue = 0x9ac4df
  const side = (a, z, factor = 1) => {
    const u = (z - 82) / 104
    const x = (17.85 + 2.6 * u * u) * factor * cos(a)
    const y = (28.52 + 4.4 * u * u) * factor * sin(a)
    return [x, y, z]
  }
  const total = 72
  for (let k = 0; k < total; k++) {
    let a = (k * TAU) / total,
      b = ((k + 1) * TAU) / total
    for (let j = 0; j < 20; j++) {
      let z = interval(-1, 180, j / 20),
        Z = interval(-1, 180, (j + 1) / 20)
      g.face(
        side(a, z),
        side(b, z),
        side(b, Z),
        side(a, Z),
        blue,
        0.896,
        4,
        k * 1.5,
        (k + 1) * 1.5,
        z / 3.83,
        Z / 3.83
      )
    }
    if (k % 2 === 0) g.tube(side(a, 180), side(a, 184, 0.94), 0.108, steel, 0.24)
  }
  const top = Array.from({ length: total }, (_, i) => side((i * TAU) / total, 180).slice(0, 2))
  g.slab(top, 180, 0x75818c)
  g.rail(top, 180, 0.34, silver, 0.84)
  const plant = Array.from({ length: 40 }, (_, k) => [
    13.3 * cos((k * TAU) / 40),
    22.56 * sin((k * TAU) / 40)
  ])
  g.prism(plant, 180, 190, 0xbcc7cc, 5, 1.14, 1.87, 3.8)
  g.rail(plant, 190, 0.22, silver, 0.74)
  for (const s of [-1, 1]) {
    const x = s * 5.96,
      y = 16.21
    g.tube([x, y, 190], [x, y, 220], 0.81, silver, 0.66, 0.29, 10)
    g.tube([x, y, 219.35], [x, y, 220], 0.38, red, 3)
    const surface = (k, t) => {
      const a = interval(-1.07, 1.07, k / 30) + (s < 0 ? Math.PI : 0)
      const z = 5 + (174.7 + 6.85 * (1 - Math.abs(cos(a)))) * t
      return side(a, z, 1.012 + 0.115 * t * t * t)
    }
    for (let k = 0; k < 30; k++) {
      for (let i = 0; i < 16; i++) {
        const lo = i / 16,
          hi = (i + 1) / 16
        const a = surface(k, lo),
          b = surface(k + 1, lo),
          c = surface(k + 1, hi),
          d = surface(k, hi)
        g.face(a, b, c, d, 0x9ac3e0, 0.761, 4, 1.8 * k, 1.8 * (k + 1), a[2] / 3.83, d[2] / 3.83)
        if (k === 0 || k === 29) g.tube(k === 0 ? a : b, k === 0 ? d : c, 0.37, silver, 1.16, 0.37, 4)
        if (i === 15) g.tube(d, c, 0.28, steel, 0.95, 0.28, 4)
      }
    }
  }
  return g.finish(material, 20.98409, 52.232177, -Math.PI / 8, 2, 'Warsaw Spire')
}

export function towers(u) {
  const districtRoof = new T.DataTexture(heights(), width, height, T.RedFormat)
  districtRoof.magFilter = T.NearestFilter
  districtRoof.minFilter = T.NearestFilter
  districtRoof.generateMipmaps = false
  districtRoof.needsUpdate = true
  const mat = new T.ShaderMaterial({
    uniforms: {
      ...u,
      districtRoof: { value: districtRoof },
      districtBounds: { value: new T.Vector4(...bounds) }
    },
    vertexShader: vertex,
    fragmentShader: fragment,
    side: T.DoubleSide
  })
  const group = new T.Group()
  group.name = 'Warsaw landmark towers'
  group.add(varso(mat), zlota(mat), spire(mat), intercontinental(mat))
  return group
}
