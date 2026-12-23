import { Group } from 'three'
import { sculpt } from './monuments.js'
import { elev } from './terrain.js'
import { POIS } from './presets.js'
// Interpretations of active works. Dimensions of unfinished parts are approximate.
export function projects(u) {
  const group = new Group()
  function place(id, fn, angle = 0.355) {
    const { x, y } = POIS[id]
    const parts = sculpt()
    fn(parts)
    const obj = parts.finish(u)
    obj.position.set(x, y, elev(x, y))
    obj.rotation.z = angle
    obj.userData.poiId = id
    group.add(obj)
  }
  const glass = 0x638497,
    concrete = 0xf3f2ea,
    frame = 0xabb7bb,
    slab = 0x858580,
    brass = 0xd4a567
  place(19, ({ box, rod }) => {
    box(0, 0, 2.4, 34, 98, 8, glass, 0.72)
    for (let i = -48; i <= 48; i += 2) {
      for (let s of [-1, 1]) {
        box(17 * s, i, 3, 0.18, 0.12, 6, frame)
        if (i % 8 === 0) box(18 * s, i, 3, 1, 0.75, 7.5, concrete)
        if (i % 4 === 0) box(18 * s, i, 6.38, 1.9, 0.13, 0.25, 0xffccb3, 1.6)
      }
    }
    for (let x = -16; x <= 16; x += 2) for (let s of [-1, 1]) box(x, s * 49, 3, 0.13, 0.14, 7, frame)
    box(0, 0, 10.8, 40.5, 104, 9, concrete)
    box(0, 0, 16.9, 39.6, 103.1, 3.2, 0x405e6b, 0.54)
    for (let i = -51; i <= 51; i += 1.5)
      for (let s of [-1, 1]) box(s * 19.84, i, 16.9, 0.12, 0.092, 3.3, frame)
    box(0, 0, 21.94, 40.5, 104, 6.89, concrete)
    box(0, 0, 25.39, 39.6, 103.1, 0.16, 0xa9a7a3)
    for (const s of [-1, 1]) {
      box(s * 20, 0, 25.67, 0.42, 104, 0.82, concrete)
      box(0, s * 51.75, 25.67, 40, 0.44, 0.82, concrete)
      box(0, s * 46.5, 17, 40.5, 11, 4, concrete)
      box(0, s * 29, 25.63, 26, 34, 0.5, 0xb7c2c1)
      for (let j = 0; j <= 11; j++) box(0, s * (12 + 3 * j), 26, 26, 0.17, 0.45, concrete)
      for (let x = -13; x <= 13; x += 2) box(x, s * 29, 26, 0.14, 34, 0.48, concrete)
      for (let i = -48; i < 52; i += 4)
        for (let h of [10.8, 21.94]) box(s * 20.255, i, h, 0.025, 0.02, h > 18 ? 6.85 : 8.95, 0xc0c0b9)
    }
    box(0, 0, 26, 17, 18, 1.4, 0xc9c9c4)
  })
  function crane({ rod, box }, x, y, z, theta) {
    const gold = 0xef9d35,
      end = (d, h = 0) => [x + Math.cos(theta) * d, y + Math.sin(theta) * d, z + h]
    for (const s of [-1, 1])
      for (const t of [-1, 1]) {
        rod([x + s, y + t, 0], [x + s, y + t, z], 0.13, gold)
        for (let h = 0; h < z - 2; h += 4) rod([x + s, y + t, h], [x - s, y + t, h + 4], 0.092, gold)
      }
    for (const h of [0, 1.45]) rod(end(-13, h), end(51, h), 0.23, gold)
    for (let i = -13; i < 50; i += 2) rod(end(i), end(i + 2, 1.45), 0.12, gold)
    rod(end(0), end(0, 9), 0.43, gold)
    for (const d of [-12, 19, 44]) rod(end(0, 9), end(d, 1.5), 0.09, slab)
    box(...end(-11, -0.62), 5, 3, 2, slab, 0, theta)
    box(...end(3, -0.6), 2.6, 2.7, 2.6, concrete, 0, theta)
    rod(end(28), end(28, -15), 0.049, 0x272525)
    box(...end(28, -15), 0.66, 0.66, 1, gold)
  }
  place(
    20,
    (p) => {
      const { box } = p
      for (const [w, d, y, n] of [
        [43, 43, 0, 34],
        [44, 35, 54, 15]
      ]) {
        const f = n === 34 ? 131.5 / 34 : 55 / 15
        box(0, y, n * f * 0.5, 17, 16, n * f, 0xababa5)
        for (let j = 0; j < n; j++) {
          const z = f * j,
            built = j < n - 1
          box(0, y, z, w, d, 0.38, built ? 0x4d565f : 0xc2bdb2)
          if (built) box(0, y, z + f / 2, w - 0.44, d - 0.44, f - 0.36, j % 4 ? glass : 0x5b7687, 0.25)
          for (const s of [-1, 1]) {
            for (let i = -w / 2 + 1; i < w / 2; i += built ? 2.12 : 6.36)
              box(i, y + s * (d / 2 - 0.16), z + f * 0.5, built ? 0.16 : 0.52, 0.48, f, built ? brass : slab)
            for (let i = -d / 2 + 1; i < d / 2; i += built ? 2.12 : 6.36)
              box(s * (w / 2 - 0.16), y + i, z + f * 0.5, 0.48, built ? 0.16 : 0.52, f, built ? brass : slab)
          }
        }
        box(0, y, n * f, w, d, 0.45, slab)
      }
      crane(p, -22, 14, 144, 0.6)
    },
    0.25
  )
  place(24, (p) => {
    const { box } = p
    box(0, 0, 0.32, 78, 76, 0.6, 0x88847b)
    for (let s of [-1, 1]) {
      box(39 * s, 0, 1.5, 0.32, 76, 3, 0xdee2e0)
      box(0, 38 * s, 1.5, 78, 0.32, 3, 0xdee2e0)
      for (let d = -37; d <= 37; d += 3) {
        box(39 * s, d, 1.5, 0.55, 0.18, 3, 0x6a7579)
        box(d, 38 * s, 1.5, 0.18, 0.55, 3, 0x6a7579)
      }
      for (let j = 0; j < 4; j++) box(31 * s, -25 + j * 9, 2, 3, 7, 3, j === 2 ? 0xa35d49 : 0x6e8799)
      box(25 * s, 0, 1.25, 1.4, 58, 1.5, slab)
    }
    for (let j = -27; j <= 27; j += 9) box(0, j, 1.32, 49, 0.92, 1.4, 0xc0baa8)
    // December 2026 reports place the concrete frame at +2 with openings on the west.
    const precast = 0xbebbb2,
      steel = 0x725742,
      safety = 0xe69238
    for (const z of [5.1, 9.85]) {
      box(11, 0, z, 28, 58, 0.38, precast)
      for (const side of [-1, 1]) {
        box(-14, side * 22.5, z, 22, 13, 0.4, precast)
        for (let col = -24; col <= 24; col += 6) box(col, 28 * side, z - 2.27, 0.62, 0.62, 4.78, precast)
        for (let y = -26; y < 27; y += 6) box(24 * side, y, z - 2.26, 0.66, 0.72, 4.76, precast)
        box(24.2 * side, 0, z + 0.62, 0.1, 56, 0.14, safety)
        box(0, 28.6 * side, z + 0.62, 49, 0.09, 0.13, safety)
      }
      for (let i = 0; i < 4; i++)
        for (let j = -24; j <= 24; j += 8) box(1 + i * 6, j, z - 2.28, 0.6, 0.6, 4.75, precast)
    }
    for (let s of [-1, 1]) {
      box(-24.4, s * 21.75, 5.78, 0.9, 14.4, 11.38, precast)
      box(-12, s * 15.3, 5.7, 23.8, 0.87, 11.1, precast)
      for (let x = -22; x < 0; x += 0.71) box(x, s * 15.3, 11.91, 0.068, 0.07, 1.4, steel)
    }
    box(-24.4, 0, 5.42, 1.2, 2, 10.15, precast)
    box(-24.4, 0, 10.63, 0.98, 30.4, 1.61, precast)
    box(11, -8, 11.2, 6, 9, 2.4, slab)
    crane(p, -28, -22, 33, 1.26)
  })
  return group
}
