import { terrainBox, clamp, mix, MX, MY, C, smooth } from './geo.js'
const [l, b, r, t] = terrainBox
let local
let grid = null,
  width = 0,
  height = 0,
  datum = 0
export async function terrain(base = './data/') {
  const [info, file] = await Promise.all([
    fetch(base + 'elevation.json').then((r) => r.json()),
    fetch(base + 'elevation.bin.gz').then((r) => r.blob())
  ])
  const a = new Uint8Array(await file.arrayBuffer())
  const bytes =
    a[0] === 31
      ? await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      : a.buffer
  if (bytes.byteLength !== info.width * info.height * 2) throw new Error('Incomplete elevation grid')
  width = info.width
  height = info.height
  grid = new Int16Array(bytes)
  try {
    const f = await fetch(base + 'survey/terrain.gz')
    if (f.ok) {
      let b = new Uint8Array(await f.arrayBuffer())
      let a =
        b[0] === 31
          ? await new Response(
              new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))
            ).arrayBuffer()
          : b.buffer
      if (a.byteLength === 1792 * 2304 * 2) local = new Uint16Array(a)
    }
  } catch (e) {
    console.warn(e)
  }
  datum = elev(0, 0)
}
export function elev(x, y) {
  if (!grid) return 0
  let u = clamp(((x - l) / (r - l)) * (width - 1), 0, width - 1.00001),
    v = clamp(((t - y) / (t - b)) * (height - 1), 0, height - 1.00001)
  let i = u | 0,
    j = v | 0,
    p = j * width + i
  let z = 0.1 * mix(mix(grid[p], grid[p + 1], u - i), mix(grid[p + width], grid[p + width + 1], u - i), v - j)
  if (local) {
    let a = ((MX + x / C) * 32768 - 18292) * 256 - 0.25,
      b = ((MY - y / C) * 32768 - 10785) * 256 - 0.25
    let i = a | 0,
      j = b | 0,
      p = i + j * 1792
    if (
      i >= 40 &&
      j >= 40 &&
      i < 1752 &&
      j < 2264 &&
      local[p] &&
      local[p + 1] &&
      local[p + 1792] &&
      local[p + 1793]
    ) {
      let m =
        0.1 * mix(mix(local[p], local[p + 1], a - i), mix(local[p + 1792], local[p + 1793], a - i), b - j)
      let t = 1
      for (let q = 1; q <= 4; q++) {
        const d = q * 10
        if (!local[p + d] || !local[p - d] || !local[p + d * 1792] || !local[p - d * 1792]) {
          t = (q - 1) * 0.25
          break
        }
      }
      z = mix(z, m, t)
    }
  }
  return z - datum
}
export const altitude = (x, y) => datum + elev(x, y)
export function adjust(d) {
  let base = 0
  const level = new Float32Array(d.pts.length / 3)
  for (let k = 0; k < d.end.length; k++) {
    const m = d.meta[k],
      z = elev(m[6], m[7])
    for (let n = base; n < d.end[k] * 3; n++) {
      if (d.pts[n * 3 + 2] < 0) d.pts[n * 3 + 2] -= 5
      d.pts[n * 3 + 2] += z
      level[n] = z
    }
    base = d.end[k] * 3
  }
  for (let i = 0; i < d.lights.length; i += 5) d.lights[i + 2] += elev(d.lights[i], d.lights[i + 1])
  return level
}
