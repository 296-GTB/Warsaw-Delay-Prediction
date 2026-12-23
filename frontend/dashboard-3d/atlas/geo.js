export const R = Math.PI / 180,
  L = 21.00619,
  B = 52.231764,
  C = 40075016.68557849 * Math.cos(B * R)
export const MX = (L + 180) / 360,
  MY = (1 - Math.asinh(Math.tan(B * R)) / Math.PI) / 2
export const xy = (lon, lat) => [
  ((lon - L) / 360) * C,
  (MY - 0.5 + Math.asinh(Math.tan(lat * R)) / (2 * Math.PI)) * C
]
export const ll = (x, y) => [(x / C) * 360 + L, Math.atan(Math.sinh(Math.PI * (1 - 2 * (MY - y / C)))) / R]
export const tile = (x, y, z) => [Math.floor((MX + x / C) * 2 ** z), Math.floor((MY - y / C) * 2 ** z)]
export const NW = (i, j, z) => [(i / 2 ** z - MX) * C, (MY - j / 2 ** z) * C]
export const clamp = (n, m, M) => Math.max(m, Math.min(n, M))
export const mix = (a, b, t) => a + (b - a) * t
export const smooth = (x, a, b) => {
  let t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
export async function compressed(url) {
  const r = await fetch(url)
  if (!r.ok) throw Error('Missing data ' + url)
  const bytes = new Uint8Array(await r.arrayBuffer())
  return (
    bytes[0] === 31
      ? new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')))
      : new Response(bytes)
  ).json()
}
export const terrainBox = [...xy(20.3, 51.72), ...xy(21.64, 52.64)]
