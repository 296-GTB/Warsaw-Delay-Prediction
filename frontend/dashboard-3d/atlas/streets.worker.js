import { terrain, elev as surveyHeight } from './terrain.js'
import { inflate, lampCells, decode } from './streets.decode.js'
let init
self.onmessage = async ({ data }) => {
  if (data.base) {
    const base = data.base,
      cell = data.cell
    init = Promise.all([
      terrain(base),
      inflate(base + 'streets/lamps.bin.gz'),
      inflate(base + 'streets/markings.json.gz')
    ]).then(([, lamps, marks]) => ({
      cell,
      base,
      elev: surveyHeight,
      lampMap: lampCells(lamps, cell),
      marks: JSON.parse(new TextDecoder().decode(marks))
    }))
    return
  }
  const { ix, iy, key } = data
  try {
    const { cell, base, elev, lampMap, marks } = await init
    const bytes = await inflate(base + 'streets/' + key + '.bin.gz')
    const d = decode(bytes, ix, iy, cell, elev, lampMap.get(key), marks[key])
    const transfer = [
      d.primary.vertices,
      d.primary.indices,
      d.fine.vertices,
      d.fine.indices,
      d.signals,
      d.posts,
      d.supports,
      d.wires,
      ...d.flow.flatMap((f) => [f.sample, f.camber])
    ].map((v) => v.buffer)
    self.postMessage({ key, ...d }, transfer)
  } catch (e) {
    self.postMessage({ key, error: e.message })
  }
}
