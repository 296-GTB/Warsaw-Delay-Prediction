import * as T from 'three'

// Purpose-built, metre-scale geometry. X is forward, Y is left, Z is up.
// A single material serves painted bodywork, glass, tyres, displays and lamps.
const tyre = 0x171b22,
  alloy = 0xb3b6b6,
  glass = 0x233440,
  amber = 0xffb338
const red = 0xbe2030,
  yellow = 0xf4b921,
  white = 0xe4e2d9

class Body {
  constructor() {
    this.xyz = []
    this.paint = []
    this.axle = []
    this.axis = [0, 0]
  }
  tri(a, b, c, hex, mode = 0) {
    this.xyz.push(...a, ...b, ...c)
    const col = [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255, mode]
    this.paint.push(...col, ...col, ...col)
    this.axle.push(...this.axis, ...this.axis, ...this.axis)
  }
  quad(a, b, c, d, hex, m) {
    this.tri(a, b, c, hex, m)
    this.tri(a, c, d, hex, m)
  }
  // Chamfered footprint rings form the sill line, belt, windshield and roof.
  band(bottom, top, col, k = 0, cap = false) {
    function outline([x0, x1, half, z, c]) {
      const v = []
      for (let edge = 0; edge < 4; edge++) {
        for (let i = 0; i < 5; i++) {
          let theta = (edge - 1 + i / 4) * Math.PI * 0.5
          let x = (edge < 2 ? x1 - c : x0 + c) + c * Math.cos(theta)
          let y = (edge === 1 || edge === 2 ? 1 : -1) * (half - c) + c * Math.sin(theta)
          v.push([x, y, z])
        }
      }
      return v
    }
    const a = outline(bottom),
      b = outline(top)
    for (let i = 0; i < a.length; i++) {
      let j = (i + 1) % a.length
      this.quad(a[i], a[j], b[j], b[i], col, k)
    }
    if (cap) for (let i = 1; i < b.length - 1; i++) this.tri(b[0], b[i], b[i + 1], col, k)
  }
  box(x, y, z, l, w, h, col, k = 0) {
    const a = x - l / 2,
      b = x + l / 2,
      c = y - w / 2,
      d = y + w / 2,
      e = z - h / 2,
      f = z + h / 2
    this.quad([a, c, f], [b, c, f], [b, d, f], [a, d, f], col, k)
    this.quad([a, d, e], [b, d, e], [b, c, e], [a, c, e], col, k)
    this.quad([a, c, e], [b, c, e], [b, c, f], [a, c, f], col, k)
    this.quad([b, c, e], [b, d, e], [b, d, f], [b, c, f], col, k)
    this.quad([b, d, e], [a, d, e], [a, d, f], [b, d, f], col, k)
    this.quad([a, d, e], [a, c, e], [a, c, f], [a, d, f], col, k)
  }
  wheel(x, y, r) {
    this.axis = [x, r]
    const sign = Math.sign(y)
    const ring = (i, w, offset) => {
      const a = (i * Math.PI) / 6
      return [x + Math.cos(a) * w, y + offset * sign, r + Math.sin(a) * w]
    }
    for (let i = 0; i < 12; i++) {
      const a = ring(i, r, 0.02),
        b = ring(i + 1, r, 0.02)
      this.quad(a, b, ring(i + 1, r, -0.18), ring(i, r, -0.18), tyre)
      this.quad(a, b, ring(i + 1, r * 0.59, 0.025), ring(i, r * 0.59, 0.025), tyre)
      this.tri(
        ring(i, r * 0.59, 0.025),
        ring(i + 1, r * 0.59, 0.025),
        [x, y + sign * 0.055, r],
        i % 2 ? 0x767c83 : alloy
      )
    }
    this.axis = [0, 0]
  }
  finish() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3))
    g.setAttribute('paint', new T.Float32BufferAttribute(this.paint, 4))
    g.setAttribute('axle', new T.Float32BufferAttribute(this.axle, 2))
    g.computeVertexNormals()
    return g
  }
}
function car(type) {
  const b = new Body(),
    high = type !== 'distant',
    wagon = type === 'estate'
  const roof = wagon ? 1.67 : 1.47
  const width = wagon ? 0.932 : 0.89
  const belt = [-2.2, 2.18, width, 0.83, 0.143]
  if (!high) {
    b.box(0, 0, 0.49, 4.36, 1.81, 0.8, white, 1)
    b.box(-0.19, 0, 1.11, 2.76, 1.64, 0.52, glass, 2)
    b.box(-0.21, 0, 1.41, 2.04, 1.61, 0.14, white, 1)
  } else {
    b.band([-2.07, 2.02, 0.79, 0.19, 0.12], [-2.23, 2.21, width, 0.37, 0.14], tyre)
    b.band([-2.23, 2.21, width, 0.37, 0.14], [-2.246, 2.211, width + 0.013, 0.538, 0.168], white, 1)
    b.band([-2.246, 2.211, width + 0.013, 0.538, 0.168], belt, white, 1, true)
    b.box(2.215, 0, 0.643, 0.047, 0.615, 0.108, tyre)
    b.box(2.241, 0, 0.664, 0.014, 0.595, 0.017, alloy)
    b.box(2.256, 0, 0.641, 0.012, 0.084, 0.06, alloy)
    b.box(-2.218, 0, 0.737, 0.054, 1.34, 0.026, alloy)
    b.box(-2.239, 0, 0.386, 0.034, 1.413, 0.054, tyre)
    b.box(-2.258, 0, 0.491, 0.014, 0.45, 0.029, tyre)
    for (let k = 0; k < 6; k++) b.box(-2.253, 0.14 - k * 0.054, 0.557, 0.006, 0.02, 0.057, 0x535763)
    for (let y of [-0.58, 0.58]) b.box(-2.21, y, 0.336, 0.093, 0.119, 0.052, alloy)
    const top = [wagon ? -1.94 : -1.37, 0.64, width - 0.174, roof - 0.08, 0.127]
    b.band([wagon ? -2.13 : -1.965, 1.414, width - 0.035, 0.86, 0.075], top, glass, 2)
    b.band(top, [top[0] + 0.13, 0.53, width - 0.21, roof, 0.105], white, 1, true)
    if (wagon) for (let sign of [-1, 1]) b.box(-0.61, sign * 0.616, roof + 0.022, 1.92, 0.042, 0.053, alloy)
    for (let sign of [-1, 1]) {
      for (let x of [-0.24, 1.05]) b.box(x, sign * (width + 0.009), 0.597, 0.017, 0.007, 0.41, 0x3e4144)
      b.box(0.02, sign * (width + 0.014), 0.437, 2.14, 0.015, 0.029, alloy)
      b.box(0.041, sign * (width - 0.015), 0.85, 2.39, 0.024, 0.046, alloy)
      b.box(2.234, sign * 0.58, 0.681, 0.016, 0.305, 0.066, white, 3)
      b.box(-2.259, sign * 0.59, 0.701, 0.018, 0.32, 0.022, 0xff7963, 4)
      b.quad(
        [1.414, sign * (width - 0.034), 0.86],
        [1.353, sign * (width - 0.034), 0.86],
        [0.51, sign * (width - 0.165), roof - 0.06],
        [0.563, sign * (width - 0.165), roof - 0.06],
        white,
        1
      )
    }
    b.box(1.76, 0, 0.848, 0.75, 1.53, 0.042, white, 1)
    b.box(2.218, 0, 0.501, 0.049, 0.76, 0.19, tyre)
    b.box(2.249, 0, 0.51, 0.025, 0.5, 0.097, 0xffffff)
    b.box(-2.234, 0, 0.557, 0.035, 0.48, 0.108, 0xe4e8e4)
    for (const s of [-1, 1]) {
      for (const x of [-1.4, 1.36]) b.wheel(x, s * (width - 0.003), 0.339)
      for (const x of [-0.244, ...(wagon ? [-1.28] : [])]) {
        const f = width - 0.027,
          g = width - 0.149
        b.quad(
          [x - 0.056, s * f, 0.85],
          [x + 0.056, s * f, 0.85],
          [x + 0.056, s * g, roof - 0.07],
          [x - 0.056, s * g, roof - 0.07],
          tyre
        )
      }
      b.box(0.96, s * (width + 0.043), 1.005, 0.177, 0.224, 0.103, white, 1)
      b.box(0.02, s * (width + 0.004), 0.786, 0.153, 0.026, 0.032, alloy)
      b.box(-1.04, s * (width + 0.004), 0.786, 0.153, 0.026, 0.032, alloy)
    }
  }
  for (const s of [-1, 1]) {
    b.box(2.207, s * 0.55, 0.682, 0.068, 0.466, 0.131, 0xfdffeb, 3)
    b.box(-2.227, s * 0.566, 0.681, 0.071, 0.42, 0.15, 0xee210d, 4)
  }
  return b.finish()
}

function transit(type) {
  const bus = type === 'bus',
    tail = type === 'trailer',
    middle = type === 'articulated' || type === 'collector'
  const l = bus ? 5.93 : 2.86,
    w = bus ? 1.244 : 1.18
  const b = new Body()
  b.box(0, 0, 0.552, l * 2, w * 2, 0.611, red)
  b.box(0, 0, 1.047, l * 2, w * 2, 0.395, yellow)
  b.box(0, 0, 1.862, l * 2 - 0.037, w * 2 - 0.011, 1.245, glass, 2)
  b.box(0, 0, 2.713, l * 2, w * 2, 0.45, bus ? yellow : red)
  b.box(0, 0, 2.987, l * 2 - 0.15, w * 2 - 0.16, 0.11, 0xdfdeda)
  b.box(0.12, 0, 3.126, bus ? 4.71 : 2.44, 1.63, 0.18, 0xa6a7a9)
  b.box(0.2, 0, 3.244, 1.44, 0.891, 0.07, 0x64686a)
  for (let j = 0; j < 12; j++) b.box(-0.43 + j * 0.114, 0, 3.291, 0.046, 0.83, 0.021, tyre)
  for (let side of [-1, 1]) {
    b.box(0, side * (w - 0.036), 3.037, 2 * l - 0.23, 0.052, 0.09, alloy)
    b.box(0, side * (w + 0.006), 0.44, 2 * l - 0.16, 0.041, 0.067, 0x5d1a26)
    b.box(0, side * (w + 0.006), 1.223, 2 * l - 0.16, 0.032, 0.048, tyre)
    if (!bus)
      for (let n = 0; n < 6; n++)
        b.box(
          -l + 0.026 + n * 0.057,
          side * (w + 0.014),
          1.56,
          0.028,
          0.045,
          2.57,
          n % 2 ? 0x292a30 : 0x535251
        )
  }
  for (const s of [-1, 1]) {
    for (let x = -l + 0.31; x < l; x += 1.38) b.box(x, s * w, 1.87, 0.084, 0.047, 1.22, tyre)
    b.box(0, s * w, 2.24, 2 * l, 0.036, 0.043, tyre)
    if (bus) {
      b.wheel(-3.59, s * w, 0.451)
      b.wheel(3.83, s * w, 0.451)
    } else {
      b.box(-l + 0.1, 0, 1.506, 0.22, 2.16, 2.713, tyre)
      b.box(-1.01, s * (w - 0.226), 0.247, 1.76, 0.18, 0.435, tyre)
    }
  }
  for (const x of bus ? [-4.82, 0.12, 4.977] : [0.34]) {
    b.box(x, -w - 0.034, 1.47, 1.142, 0.044, 2.052, tyre)
    for (const d of [-1, 1]) b.box(x + d * 0.262, -w - 0.064, 1.49, 0.414, 0.034, 1.68, glass, 2)
  }
  if (!middle) {
    const s = tail ? -1 : 1
    b.box(s * l, 0, 1.842, 0.074, w * 1.78, 1.386, glass, 2)
    b.box(s * l, 0, 2.608, 0.08, 1.88, 0.313, tyre)
    // Generic transport emblem. Never invent a service number for a simulated vehicle.
    const glyphs = [
      '10101111101111110',
      '10101001001001001',
      '10101001001011110',
      '10101001001010000',
      '01010001001010000'
    ]
    for (let row = 0; row < 5; row++)
      for (let col = 0; col < 17; col++)
        if (glyphs[row][col] === '1')
          b.box(s * (l + 0.058), s * (8 - col) * 0.044, 2.69 - row * 0.044, 0.021, 0.036, 0.034, amber, 6)
    b.box(s * (l + 0.044), 0, 1.075, 0.064, w * 1.98, 0.202, tyre)
    b.box(s * (l + 0.089), 0, 0.473, 0.058, 1.812, 0.089, 0x252731)
    b.box(s * (l + 0.072), 0, 0.772, 0.049, 0.428, 0.114, alloy)
    for (let q of [-1, 1]) {
      b.box(s * (l + 0.045), q * (w - 0.132), 1.82, 0.095, 0.152, 1.68, tyre)
      b.box(s * (l + 0.095), q * 0.735, 0.814, 0.045, 0.477, 0.043, white, tail ? 4 : 3)
      b.box(s * (l + 0.052), q * 0.5, 1.248, 0.021, 0.537, 0.033, tyre)
      b.box(s * (l + 0.078), q * 0.658, 1.376, 0.024, 0.032, 0.324, tyre)
    }
    for (const d of [-1, 1])
      b.box(s * (l + 0.055), d * 0.748, 0.82, 0.072, 0.417, 0.212, tail ? 0xff1a10 : 0xfcffed, tail ? 4 : 3)
  }
  if (bus) {
    b.box(-l - 0.031, 0, 1.871, 0.074, 2.289, 0.864, glass, 2)
    for (const s of [-1, 1]) b.box(-l - 0.043, s * 0.924, 0.86, 0.101, 0.224, 0.666, 0xf71f0d, 4)
  } else if (type === 'collector') {
    // Folded collector. Its shoe follows the contact line at the track centre.
    for (const s of [-1, 1]) {
      const p = (x, z) => [x, s * 0.31, z]
      b.quad(p(-1.1, 3.26), p(-1, 3.26), p(0.99, 4.44), p(0.87, 4.44), tyre)
      b.quad(p(0.87, 4.44), p(0.99, 4.44), p(0.03, 5.62), p(-0.12, 5.62), tyre)
    }
    b.box(0, 0, 5.6, 0.207, 1.51, 0.066, tyre)
  }
  return b.finish()
}

export function models() {
  const post = new Body(),
    signal = new Body(),
    mast = new Body(),
    pier = new Body()
  post.box(0, 0, 2.81, 0.135, 0.135, 5.72, 0x787d82)
  post.box(0, 0, 0.465, 0.237, 0.237, 0.94, 0x545c63)
  post.box(0, 0, 5.635, 0.516, 0.314, 0.161, 0xffd9a1, 5)
  signal.box(0, 0, 1.61, 0.156, 0.156, 3.411, 0x899096)
  signal.box(0, 0, 3.724, 0.421, 0.463, 1.217, tyre)
  for (const [z, c, m] of [
    [4.089, 0xf72519, 8],
    [3.717, 0xff9918, 9],
    [3.345, 0x2def8d, 7]
  ]) {
    signal.box(-0.219, 0, z, 0.037, 0.24, 0.221, c, m)
    signal.box(-0.304, 0, z + 0.147, 0.211, 0.292, 0.034, tyre)
  }
  mast.box(0, 0, 3.014, 0.178, 0.178, 6.42, 0x656969)
  mast.box(0, 1.09, 6.032, 0.094, 2.39, 0.103, 0x636466)
  mast.box(0, 1.95, 5.832, 0.092, 0.093, 0.422, tyre)
  pier.box(0, 0, -0.52, 2.08, 0.87, 0.94, 0x8e8f91)
  pier.box(0, 0, -0.053, 3.25, 0.98, 0.109, 0xa0a39d)
  const shadows = new T.PlaneGeometry(1, 1)
  return {
    sedan: car('sedan'),
    estate: car('estate'),
    distant: car('distant'),
    bus: transit('bus'),
    tram: transit('tram'),
    articulated: transit('articulated'),
    collector: transit('collector'),
    trailer: transit('trailer'),
    post: post.finish(),
    signal: signal.finish(),
    mast: mast.finish(),
    contact: shadows,
    pier: pier.finish()
  }
}
