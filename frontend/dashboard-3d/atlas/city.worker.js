import earcut from 'earcut'
import { C, NW, xy, tile, clamp, compressed } from './geo.js'

const Z = 15,
  D = C / 2 ** Z
let flora
let archive,
  trees = new Map()
const random = (n) => {
  let a = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return a - Math.floor(a)
}
const palettes = [
  [0.87, 0.82, 0.735],
  [0.86, 0.795, 0.7],
  [0.64, 0.625, 0.577],
  [0.91, 0.893, 0.85],
  [0.66, 0.657, 0.61],
  [0.66, 0.55, 0.49],
  [0.84, 0.814, 0.759],
  [0.749, 0.704, 0.649],
  [0.764, 0.755, 0.696],
  [0.724, 0.624, 0.49],
  [0.855, 0.829, 0.764],
  [0.82, 0.819, 0.797]
]
const landmarks = [[21.000156,52.228657],[21.00244,52.23122],[21.00247105,52.2323492],[20.98409,52.232177]].map(([x,y])=>xy(x,y))
let archives
function entries(base, name) {
  return fetch(new URL(name + '/index.json', base))
    .then((r) => (r.ok ? r.json() : {}))
    .then((d) => new Set(d.tiles || []))
    .catch(() => new Set())
}
async function tileDetails(key) {
  const { base, older, recent } = await archives
  const load = async (name) => compressed(new URL(name + '/' + key + '.json.gz', base))
  return Promise.all([older.has(key) ? load('roofmesh') : {}, recent.has(key) ? load('survey') : {}])
}
function rgb(s, d) {
  if (!s || !/^#[0-9a-f]{6}$/i.test(s)) return d
  let v = parseInt(s.slice(1), 16)
  return [(v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]
}
async function loadTrees(url) {
  let data = await compressed(url)
  for (let [lon, lat, k] of data) {
    let [x, y] = xy(lon, lat),
      key = tile(x, y, Z).join('/')
    if (!trees.has(key)) trees.set(key, [])
    trees.get(key).push(x, y, k)
  }
  self.postMessage({ vegetation: true })
}
self.onmessage = async ({ data }) => {
  if (data.url) {
    archive = entries(new URL('./', data.trees), 'buildings')
    const base = new URL('./', data.trees)
    archives = Promise.all([new Set(), entries(base, 'survey')]).then(([older, recent]) => ({
      base,
      older,
      recent
    }))
    flora = loadTrees(data.trees)
    return
  }
  let { i, j, key, treesOnly } = data
  try {
    if (treesOnly) {
      const tree = new Float32Array(trees.get(key) || [])
      self.postMessage({ key, tree }, [tree.buffer])
      return
    }
    const [keys, [older,recent]] = await Promise.all([archive, tileDetails(key), flora])
    const rows = keys.has(key) ? await compressed(new URL('buildings/'+key+'.json.gz',(await archives).base)) : []
    const layers = {building:{length:rows.length,feature(k){
      const [h,type,levels,...rings] = rows[k]
      const box = [Infinity,Infinity,-Infinity,-Infinity]
      const geometry = rings.map(r=>{
        const pts=[]
        for(let n=0;n<r.length;n+=2){
          const x=r[n],y=r[n+1]
          box[0]=Math.min(box[0],x); box[1]=Math.min(box[1],y)
          box[2]=Math.max(box[2],x); box[3]=Math.max(box[3],y)
          pts.push({x,y})
        }
        return pts
      })
      return {id: (i*32768+j)*100000+k, extent:D*10,
        properties:{type:['building',levels>2?'apartments':'house','office','industrial'][type],levels,render_height:h/10,src:'BDOT10k'},
        bbox:()=>box,loadGeometry:()=>geometry}
    }}}
    const out = build(layers, i, j, older, recent),
      transfer = Object.values(out)
        .filter((v) => v instanceof Float32Array)
        .map((v) => v.buffer)
    self.postMessage({ key, ...out }, transfer)
  } catch (e) {
    self.postMessage({ key, error: e.message })
  }
}
function build(layers, i, j, older, recent) {
  let [ox, oy] = NW(i, j, Z)
  const pts = [],
    a = [],
    b = [],
    meta = [],
    end = [],
    lights = [],
    detail = []
  function put(x, y, z, u, v, kind, c, s, nx, ny) {
    pts.push(x, y, z)
    a.push(u, v, kind, s)
    b.push(...c, nx, ny)
    detail.push(floorH, phase, facade)
  }
  let floorH = 3.1,
    phase = 0,
    facade = 0
  const beacons = new Map(),
    streets = []
  const B = layers.building
  for (let k = 0; k < (B?.length || 0); k++) {
    let ft = B.feature(k),
      p = ft.properties,
      id = ft.id || k,
      scale = D / ft.extent
    let h = Number(p.render_height) || 8,
      min = Number(p.render_min_height) || 0
    if (h <= min + 0.03 || h > 355) continue
    let bb = ft.bbox(),
      cx = ox + ((bb[0] + bb[2]) * scale) / 2,
      cy = oy - ((bb[1] + bb[3]) * scale) / 2
    // The Palace's crown and the national stadium have purpose-built shapes.
    const palace =
      cx * cx + cy * cy < 146 ** 2 && h < 240 && (p.material === 'stone' || cx * cx + cy * cy < 70 ** 2)
    if (palace && h > 130) continue
    if(h>60 && landmarks.some(([x,y])=>Math.hypot(cx-x,cy-y)<43))continue
    if (((cx - 2696) / 168) ** 2 + ((cy - 850) / 146) ** 2 < 1.08) continue
    let sampled = !palace && recent.roofs?.[id]
    if (sampled) h = sampled[0] * 0.01
    const old = !palace && older[id]
    const measured = !!(sampled?.length > 1 || old)
    const ilmet = false
    if (ilmet) h = 83
    const seed = random(p.group || id),
      glass = !palace && (p.material === 'glass' || h >= 89 || (h > 24 && p.type === 'office'))
    const kind = palace
      ? 3
      : ilmet
        ? 7
        : glass
          ? 2
          : /^(industrial|warehouse|garage|garages|shed|outbuilding|service|bridge|roof|steps|parking)$/.test(
                p.type
              )
            ? 4
            : p.type === 'apartments' && h > 10
              ? 5
              : h < 11
                ? 6
                : 1
    const desired = palace ? 4.6 : glass ? 3.77 : kind === 5 ? 2.91 : 3.26
    const stated = p.levels > 0 ? h / p.levels : 0
    floorH = stated > 2.42 && stated < 4.64 ? stated : h / Math.max(1, Math.round(h / desired))
    phase = 0
    facade = /brick/.test(p.material)
      ? 1
      : /stone|sandstone/.test(p.material)
        ? 2
        : kind === 5 && seed > 0.55
          ? 3
          : 0
    let c = palace
      ? [0.87, 0.76, 0.6]
      : rgb(
          p.colour,
          glass
            ? [0.37, 0.51, 0.63]
            : facade === 1
              ? [0.65, 0.385, 0.274]
              : palettes[Math.floor(seed * palettes.length)]
        )
    let pitched = h < 77 && p.roof_shape && p.roof_shape !== 'flat' && p.roof_shape !== 'many'
    let rh = pitched ? Math.min(h - min, Number(p.roof_height) || Math.min(h * 0.26, 3.8)) : 0
    let rc = rgb(
      p.roof_colour,
      pitched && seed < 0.52
        ? [0.59, 0.32, 0.22]
        : [0.48 + 0.18 * seed, 0.48 + 0.17 * seed, 0.465 + 0.15 * seed]
    )
    if (measured) rh = Math.min(h - min, (sampled?.length > 1 ? sampled[1] : old[0]) * 0.01)
    let inferredRoof = false
    let start = pts.length
    for (let rings of [ft.loadGeometry()]) {
      let outline = [],
        holes = []
      for (const ring of rings) {
        if (ring.length < 4) continue
        if (outline.length) holes.push(outline.length / 2)
        for (let n = 0; n < ring.length - 1; n++) outline.push(ox + ring[n].x * scale, oy - ring[n].y * scale)
      }
      if (outline.length < 6) continue
      if (
        !measured &&
        !sampled &&
        !p.group &&
        !p.roof_shape &&
        !p.roof_height &&
        !min &&
        h > 4.5 &&
        h < 12 &&
        outline.length === 8 &&
        /^(detached|semidetached_house|house|bungalow)$/.test(p.type)
      ) {
        const width = Math.hypot(outline[2] - outline[0], outline[3] - outline[1])
        const depth = Math.hypot(outline[4] - outline[2], outline[5] - outline[3])
        const dot =
          (outline[2] - outline[0]) * (outline[4] - outline[2]) +
          (outline[3] - outline[1]) * (outline[5] - outline[3])
        if (
          Math.abs(dot) < 0.095 * width * depth &&
          Math.min(width, depth) > 4.4 &&
          Math.max(width, depth) < 25
        ) {
          rh = Math.min(0.27 * h, Math.min(width, depth) * 0.24)
          inferredRoof = true
          floorH = (h - rh) / Math.max(1, Math.round((h - rh) / 3.12))
        }
      }
      const bottom = !measured && holes.length ? h : h - rh,
        high = min === 0 ? -0.3 : min
      let long = 0,
        dx = 0,
        dy = 0
      const stops = [0, ...holes, outline.length / 2]
      for (let f = 1; f < stops.length; f++) {
        for (let m = stops[f - 1]; m < stops[f]; m++) {
          const n = m + 1 === stops[f] ? stops[f - 1] : m + 1
          let x = outline[m * 2],
            y = outline[m * 2 + 1],
            xx = outline[n * 2],
            yy = outline[n * 2 + 1]
          let l = Math.hypot(xx - x, yy - y)
          if (l < 0.04) continue
          let nx = (y - yy) / l,
            ny = (xx - x) / l
          if (l > long) {
            long = l
            dx = nx
            dy = ny
          }
          phase = kind === 2 ? x * ny - y * nx : 0
          const push = (x, y, z, u) => put(x, y, z, u, bottom, kind, c, seed, nx, ny)
          push(x, y, high, 0)
          push(xx, yy, high, l)
          push(x, y, bottom, 0)
          push(x, y, bottom, 0)
          push(xx, yy, high, l)
          push(xx, yy, bottom, l)
        }
      }
      if (measured) continue
      let idx = earcut(outline, holes)
      for (let f = 0; f < idx.length; f += 3) {
        for (let z = 0; z < 3; z++) {
          let ii = idx[f + z] * 2,
            x = outline[ii],
            y = outline[ii + 1]
          put(x, y, bottom, (x - ox) / D, 1 + (y - oy) / D, 0, rc, seed, 0, 0)
        }
      }
      if (rh > 0.2 && !holes.length) {
        if (p.roof_orientation === 'across') [dx, dy] = [-dy, dx]
        else if (p.roof_direction != null && isFinite(+p.roof_direction)) {
          const angle = (+p.roof_direction * Math.PI) / 180
          dx = Math.sin(angle)
          dy = Math.cos(angle)
        }
        let shape = p.roof_shape,
          lines = [],
          hi = -Infinity,
          lo = Infinity
        for (let k = 0; k < stops[1]; k++) {
          let x = outline[k * 2] - cx,
            y = outline[k * 2 + 1] - cy,
            u = x * dy - y * dx
          hi = Math.max(u, hi)
          lo = Math.min(u, lo)
          lines.push(u)
        }
        const inset = shape === 'gabled' ? 0 : rh
        const ridge = (f) => {
          let a =
            shape === 'pyramidal' || shape === 'dome' || hi - lo < rh * 2
              ? 0
              : clamp(lines[f], lo + inset, hi - inset)
          return [cx + dy * a, cy - dx * a, h]
        }
        for (let m = 0; m < stops[1]; m++) {
          const n = (m + 1) % stops[1],
            l1 = [outline[2 * m], outline[2 * m + 1], bottom],
            l2 = [outline[2 * n], outline[2 * n + 1], bottom],
            r1 = ridge(m),
            r2 = ridge(n)
          for (let [x, y, z] of [l1, l2, r1, l2, r1, r2])
            put(x, y, z, (x - ox) / D, 1 + (y - oy) / D, -1, rc, seed, 0, 0)
        }
      }
    }
    if (measured) {
      const surface = (u, v, drop, kind) => {
        let x = ox + u * scale,
          y = oy - v * scale
        put(x, y, h - 0.01 * drop, u / ft.extent, 1 - v / ft.extent, kind, kind === -2 ? c : rc, seed, 0, 0)
      }
      if (sampled?.length > 1) {
        let [, depth, points, indices, border] = sampled
        const emit = (k, kind = -1, drop = points[k * 3 + 2]) =>
          surface(points[k * 3], points[k * 3 + 1], drop, kind)
        for (let k of indices) emit(k)
        for (let k = 0; k < border.length; k += 2) {
          const l = border[k],
            r = border[k + 1]
          emit(l, -2)
          emit(r, -2)
          emit(l, -2, depth)
          emit(r, -2)
          emit(r, -2, depth)
          emit(l, -2, depth)
        }
      } else {
        for (let m of [1, 2])
          for (let f = 0; f < old[m].length; f += 3) surface(old[m][f], old[m][f + 1], old[m][f + 2], -m)
      }
    }
    if (pts.length > start) {
      meta.push([
        id,
        p.name || '',
        p.address || '',
        p.type,
        h,
        ilmet ? 'work' : sampled ? 'scan' : p.src || '',
        cx,
        cy,
        min,
        sampled?.length > 1 ? 2025 : old ? 2012 : 0,
        p.survey_year || 0,
        p.levels || 0,
        inferredRoof
      ])
      end.push(pts.length / 9)
      if (h > 84 && seed > 0.16) {
        let group = p.group || id
        if (!beacons.has(group) || beacons.get(group)[2] < h) beacons.set(group, [cx, cy, h + 1, 3.3, 2])
      }
    }
  }
  for (let v of beacons.values()) lights.push(...v)
  const roads = layers.road
  for (let k = 0; k < (roads?.length || 0); k++) {
    let f = roads.feature(k),
      p = f.properties,
      scale = D / f.extent
    let klass = p.class || '',
      major = /motorway|trunk|primary|secondary/.test(klass)
    if (klass === 'service') continue
    let power = major ? 1 : /tertiary/.test(klass) ? 0.68 : 0.33
    for (let line of f.loadGeometry()) {
      for (let m = 1; m < line.length; m++) {
        const v = line[m - 1],
          w = line[m],
          x = ox + v.x * scale,
          y = oy - v.y * scale,
          X = ox + w.x * scale,
          Y = oy - w.y * scale
        const l = Math.hypot(X - x, Y - y)
        if (l < 0.6) continue
        if (p.name && l > 13) streets.push([p.name, x, y, X, Y, power, p.lanes, p.bridge || 0])
      }
    }
  }
  const plants = []
  for (let n = 0; n < (recent.plants?.length || 0); n += 3) {
    plants.push(
      ox + ((recent.plants[n] + 0.5) * D) / 1024,
      oy - ((recent.plants[n + 1] + 0.5) * D) / 1024,
      recent.plants[n + 2] / 10
    )
  }
  const F = (arr) => new Float32Array(arr)
  return {
    streets,
    pts: F(pts),
    a: F(a),
    b: F(b),
    end: F(end),
    meta,
    detail: F(detail),
    plants: F(plants),
    lights: F(lights),

    tree: F(trees.get(i + '/' + j) || [])
  }
}
