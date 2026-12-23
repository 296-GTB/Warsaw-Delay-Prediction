import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const fleet = {
  tram: [
    ["Hyundai 140N", "4223"],
    ["PESA Swing", "3155"],
  ],
  bus: [
    ["Solaris Urbino 12", "1915"],
    ["MAN Lion’s City 18", "3421"],
    ["Solaris Urbino III", "1806"],
  ],
  rail: [
    ["SKM Impuls", "SKM"],
    ["Mazovia EMU", "KM"],
    ["WKD EMU", "WKD"],
  ],
  metro: [["Metro Inspiro", "M"]],
};
const V = T.Vector3;
function displayTexture(line, destination) {
  const c = document.createElement("canvas");
  c.width = 768;
  c.height = 100;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#101615";
  ctx.fillRect(0, 0, 768, 100);
  ctx.fillStyle = "#ffd280";
  ctx.font = "bold 79px monospace";
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.fillText(line + "  " + destination.toUpperCase(), 384, 54, 722);
  ctx.fillStyle = "#12151670";
  for (let i = 0; i < 768; i += 5) ctx.fillRect(i, 0, 1.3, 100);
  for (let i = 0; i < 100; i += 5) ctx.fillRect(0, i, 768, 1.3);
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}
export function dispose(root) {
  const materials = new Set();
  root.traverse((o) => {
    if (o.isMesh) {
      o.geometry.dispose();
      materials.add(o.material);
    }
  });
  for (const m of materials) {
    m.map?.dispose();
    m.dispose();
  }
  root.removeFromParent();
}
export function vehicle(mode, index, line, to, detailed) {
  const bus = mode === "bus",
    tram = mode === "tram",
    metro = mode === "metro",
    rail = !bus && !tram;
  const swing = tram && index === 1,
    artic = bus && index === 1,
    old = bus && index === 2;
  const lengths = tram
    ? swing
      ? [7, 4.35, 6.1, 4.35, 7]
      : [6.1, 5, 5.8, 5, 6.1]
    : bus
      ? artic
        ? [7.1, 10.2]
        : [11.55]
      : metro
        ? [17, 16, 16, 16, 16, 17]
        : [16.2, 15, 15, 16.2];
  const half = rail ? 1.41 : bus ? 1.255 : 1.19,
    gap = rail ? 0.74 : 0.38;
  const span = lengths.reduce((a, b) => a + b) + gap * (lengths.length - 1);
  const root = new T.Group(),
    sections = [],
    transforms = [],
    groups = new Map();
  const paint = (color, metalness = 0.2, roughness = 0.29) =>
    new T.MeshStandardMaterial({ color, metalness, roughness });
  const ink = paint(0x11151a, 0.14, 0.42),
    rubber = paint(0x202126, 0, 0.8),
    yellow = paint(0xf19a03, 0.32, 0.32),
    red = paint(0xc50817),
    alloy = paint(0xa6b1b8, 0.64),
    bone = paint(0xe4e5e3),
    steel = paint(0x485057, 0.57),
    windows = paint(0x112230, 0.49, 0.14),
    blackGlass = paint(0x08121d, 0.34, 0.11);
  const white = new T.MeshBasicMaterial({ color: 0xfff8db }),
    tail = new T.MeshBasicMaterial({ color: 0xff2217 }),
    orange = new T.MeshBasicMaterial({ color: 0xff8a15 });
  // Tinted glass with a reflected skyline, interior handrails and individual window divisions.
  for (const glass of [windows, blackGlass]) {
    glass.onBeforeCompile = (shader) => {
      shader.vertexShader =
        "varying vec3 bodyPoint;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\n bodyPoint=position;",
        );
      shader.fragmentShader =
        "varying vec3 bodyPoint;\n" +
        shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          `
   vec3 refl=reflect(-normalize(vViewPosition),normal);
   float horiz=dot(refl,vec3(0.,1.,0.))+.18;
   float col=atan(refl.x,refl.z)*9.;
   float city=fract(sin(floor(col)*73.215)*1567.25)*.31;
   float skyline=smoothstep(city-.012,city+.012,horiz);
   float streak=step(.73,fract(col*4.))*step(.46,fract(horiz*32.));
   vec3 tint=mix(vec3(.006,.016,.018)+streak*.028,vec3(.11,.19,.25),skyline);
   float fres=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
   outgoingLight=outgoingLight*.38+tint*(.27+fres*.88);
   float panel=fract((bodyPoint.x*.86+bodyPoint.z*.97+bodyPoint.y*.044)*1.13);
   float glint=smoothstep(.35,.76,panel)*(1.-smoothstep(.76,.80,panel));
   outgoingLight+=vec3(.024,.037,.046)*glint+vec3(.028,.021,.005)*step(.976,panel);
   #include <opaque_fragment>`,
        );
    };
  }
  const display = new T.MeshBasicMaterial({ map: displayTexture(line, to) });
  const base = rail ? bone : yellow,
    roof = tram || metro || old ? red : bus ? yellow : steel;
  const skirt = bus
    ? red
    : tram
      ? yellow
      : metro
        ? red
        : index === 1
          ? paint(0x63ac28)
          : index === 2
            ? paint(0x1558aa)
            : red;
  let segment,
    stage = 0;
  function add(g, m, x, y, z, rz = 0) {
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z);
    const id = m.id + ":" + (detailed ? stage : 0);
    if (!groups.has(id))
      groups.set(id, { m, stage: detailed ? stage : 0, gs: [] });
    const geo = g.index ? g.toNonIndexed() : g;
    if (!geo.attributes.uv)
      geo.setAttribute(
        "uv",
        new T.Float32BufferAttribute(
          new Float32Array(geo.attributes.position.count * 2),
          2,
        ),
      );
    groups.get(id).gs.push(geo);
  }
  function box(m, x, y, z, w, h, d, r = 0, a = 0) {
    add(
      r && (detailed || r > 0.08)
        ? new RoundedBoxGeometry(w, h, d, detailed ? 3 : 1, r)
        : new T.BoxGeometry(w, h, d),
      m,
      x,
      y,
      z,
      a,
    );
  }
  function rod(m, a, b, r) {
    const u = new V(...a),
      v = new V(...b),
      dir = v.clone().sub(u);
    const g = new T.CylinderGeometry(r, r, dir.length(), detailed ? 10 : 5);
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), dir.normalize()),
    );
    add(g, m, ...u.lerp(v, 0.5).toArray());
  }
  function disc(m, x, y, z, r, d, front = false) {
    const g = new T.CylinderGeometry(r, r, d, detailed ? 32 : 12);
    if (front) g.rotateZ(Math.PI / 2);
    else g.rotateX(Math.PI / 2);
    add(g, m, x, y, z);
  }
  function wheel(x, s) {
    stage = 3;
    const r = bus ? 0.49 : rail ? 0.39 : 0.318,
      z = s * (half - (bus ? 0.04 : 0.13));
    if (bus) disc(ink, x, r, z, 0.528, 0.174);
    disc(rubber, x, r, z, r, 0.245);
    disc(alloy, x, r, z + s * 0.125, r * 0.62, 0.026);
    disc(steel, x, r, z + s * 0.148, r * 0.45, 0.036);
    disc(bus ? red : alloy, x, r, z + s * 0.17, r * 0.24, 0.039);
    if (detailed)
      for (let k = 0; k < 10; k++) {
        let t = (k * Math.PI) / 5;
        disc(
          ink,
          x + 0.52 * r * Math.cos(t),
          r + 0.52 * r * Math.sin(t),
          z + s * 0.144,
          0.022,
          0.015,
        );
        disc(
          alloy,
          x + 0.31 * r * Math.cos(t),
          r + 0.31 * r * Math.sin(t),
          z + s * 0.17,
          0.018,
          0.024,
        );
      }
    stage = 0;
  }
  function bogie(x, s) {
    if (bus) {
      wheel(x, s);
      const arc = new T.TorusGeometry(0.541, 0.055, 7, 32, Math.PI);
      add(arc, rubber, x, 0.485, s * (half + 0.016));
    } else {
      for (let c of [-0.79, 0.79]) wheel(x + c, s);
      box(steel, x, 0.46, s * (half - 0.14), 2.36, 0.24, 0.14, 0.035);
      if (tram) {
        box(
          swing ? yellow : ink,
          x,
          0.475,
          s * (half + 0.028),
          2.65,
          0.755,
          0.08,
          0.04,
        );
        box(yellow, x, 0.502, s * (half + 0.066), 2.54, 0.668, 0.05, 0.024);
        for (let k = 0; k < 4; k++)
          box(
            swing ? steel : yellow,
            x,
            0.36 + k * 0.093,
            s * (half + 0.1),
            1.79,
            0.029,
            0.02,
          );
      }
    }
  }
  function doors(x, s, h) {
    stage = s === 1 ? 4 : 5;
    const W = rail ? 1.57 : 1.35;
    box(ink, x, h + 0.005, s * (half + 0.031), W, 2.38, 0.066, 0.028);
    for (const a of [-1, 1]) {
      const X = x + a * W * 0.249;
      box(
        rail ? skirt : steel,
        X,
        h + 0.005,
        s * (half + 0.065),
        W * 0.479,
        2.32,
        0.033,
        0.016,
      );
      box(ink, X, h + 0.005, s * (half + 0.086), W * 0.45, 2.25, 0.025);
      box(
        windows,
        X,
        h + 0.079,
        s * (half + 0.105),
        W * 0.385,
        rail ? 1.15 : 1.91,
        0.018,
      );
      if (detailed) {
        rod(
          alloy,
          [X, 0.5 + h - 1.08, s * (half + 0.12)],
          [X, h + 0.5, s * (half + 0.12)],
          0.009,
        );
        box(yellow, X, h - 1.11, s * (half + 0.119), W * 0.433, 0.019, 0.016);
      }
    }
    disc(yellow, x + W / 2 + 0.065, h, s * (half + 0.06), 0.061, 0.042);
    stage = 0;
  }
  function pantograph(x, h) {
    stage = 2;
    box(ink, x, h, 0, 2.8, 0.14, 1.1, 0.035);
    for (const s of [-1, 1]) {
      rod(
        steel,
        [x - 0.94, h + 0.05, s * 0.37],
        [x + 0.95, h + 0.84, s * 0.29],
        0.056,
      );
      rod(
        ink,
        [x + 0.95, h + 0.84, s * 0.29],
        [x - 0.58, h + 1.6, s * 0.19],
        0.04,
      );
      rod(
        ink,
        [x - 0.88, h + 0.12, s * 0.34],
        [x + 0.76, h + 0.84, s * 0.31],
        0.021,
      );
      disc(alloy, x + 0.95, h + 0.84, s * 0.31, 0.093, 0.07);
      for (let i = 0; i < 2; i++)
        rod(
          steel,
          [x - 0.78 + i * 0.34, h + 1.63, s * 0.77],
          [x - 0.78 + i * 0.34, h + 1.63, 0],
          0.035,
        );
    }
    stage = 0;
  }
  // Nose loft: actual curved glazing and variable cross sections, with rounded corners.
  function cab(a, s) {
    const rise = rail ? 0.43 : 0;
    const cap = bus ? 0.16 : swing ? 0.92 : rail ? 1.28 : 0.73;
    const frame = (y, depth, width, bend) => {
      const pts = [];
      for (let k = 0; k <= 32; k++) {
        const t = k / 16 - 1,
          edge = Math.abs(t);
        pts.push([
          s *
            (a +
              depth * cap -
              bend * (Math.pow(edge, 3) + 0.21 * Math.pow(edge, 13))),
          y + rise,
          t * width * half,
        ]);
      }
      return pts;
    };
    const rings = [
      [0.14, 0.59, 0.88, 0.13, ink],
      [0.28, 0.94, 0.964, 0.15, ink],
      [0.51, 1, 0.998, 0.16, bus ? red : swing ? ink : base],
      [0.74, 1.025, 1, 0.15, bus ? red : swing ? ink : base],
      [1.045, 1.04, 1, 0.15, base],
      [1.12, 1.033, 0.997, 0.14, base],
      [1.36, 1.01, 0.997, 0.14, blackGlass],
      [2.43, bus ? 0.96 : 0.785, 0.992, 0.145, windows],
      [2.83, bus ? 0.98 : 0.64, 0.975, 0.14, blackGlass],
      [2.94, 0.58, 0.932, 0.12, ink],
      [3.052, 0.459, 0.851, 0.103, roof],
      [3.115, 0.209, 0.68, 0.08, roof],
    ];
    let last;
    for (const [h, d, w, b, m] of rings) {
      const next = frame(h, d, w, b);
      if (!bus && !swing && h === 1.12)
        next.forEach((v, k) => (v[1] += 0.22 * Math.pow((k - 16) / 16, 2)));
      if (last) {
        const verts = [];
        for (let j = 0; j < 32; j++) {
          const f = [
            last[j],
            next[j],
            next[j + 1],
            last[j],
            next[j + 1],
            last[j + 1],
          ];
          if (s < 0) f.reverse();
          verts.push(...f.flat());
        }
        for (const k of [0, 32]) {
          const [x, y, z] = last[k],
            [u, v, w] = next[k];
          const f = [
            [s * (a - 0.05), y, z],
            [x, y, z],
            [u, v, w],
            [s * (a - 0.05), y, z],
            [u, v, w],
            [s * (a - 0.05), v, w],
          ];
          if ((k === 0) === s > 0) f.reverse();
          verts.push(...f.flat());
        }
        const g = new T.BufferGeometry();
        g.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
        g.computeVertexNormals();
        m.side = T.DoubleSide;
        add(g, m, 0, 0, 0);
      }
      last = next;
    }
    const face = (depth) => s * (a + cap * depth);
    box(
      blackGlass,
      face(0.16),
      1.96 + rise,
      0,
      cap * 0.58,
      1.89,
      half * 1.94,
      0.14,
    );
    box(base, face(0.34), 0.75 + rise, 0, cap * 1.04, 0.87, half * 1.94, 0.15);
    box(roof, face(0.13), 2.951 + rise, 0, cap * 0.64, 0.3, half * 1.82, 0.14);
    const led = new T.PlaneGeometry(half * 1.42, 0.235);
    led.rotateY((s * Math.PI) / 2);
    led.rotateZ(s * (bus ? 0 : 0.19));
    add(led, display, face(bus ? 1.12 : 0.755), 2.632 + rise, 0);
    for (const v of [-1, 1]) {
      const z = v * half;
      if (!bus && !swing) {
        rod(
          base,
          [face(0.9), 1.16 + rise, z * 0.928],
          [face(0.55), 2.62 + rise, z * 0.935],
          0.058,
        );
        rod(
          base,
          [face(0.55), 2.62 + rise, z * 0.935],
          [face(0.47), 2.83 + rise, z * 0.83],
          0.062,
        );
      }
      const bezel = new T.Shape();
      bezel.moveTo(-0.3, -0.092);
      bezel.lineTo(0.255, -0.109);
      bezel.quadraticCurveTo(0.332, -0.11, 0.34, -0.03);
      bezel.lineTo(0.34, 0.139);
      bezel.quadraticCurveTo(0.18, 0.131, -0.19, 0.075);
      bezel.quadraticCurveTo(-0.355, 0.051, -0.3, -0.092);
      const trim = new T.ExtrudeGeometry(bezel, {
        depth: 0.038,
        bevelThickness: 0.012,
        bevelSize: 0.014,
        bevelSegments: 3,
      });
      trim.translate(0, 0, -0.019);
      trim.rotateY((-v * Math.PI) / 2);
      add(trim, ink, face(1.039) + s * 0.014, 0.84 + rise, z * 0.72);

      for (let k = 0; k < 3; k++)
        disc(
          s > 0 ? (k === 2 ? orange : white) : tail,
          face(1.058) + s * 0.069,
          0.826 + 0.026 * k + rise,
          z * (0.568 + 0.123 * k),
          k === 0 ? 0.076 : 0.048,
          0.042,
          true,
        );
      if (v === 1)
        box(
          ink,
          face(1.007),
          0.431 + rise,
          0,
          0.053,
          0.141,
          half * 1.46,
          0.022,
        );
      disc(
        white,
        face(1.03) + s * 0.01,
        0.428 + rise,
        z * 0.623,
        0.052,
        0.04,
        true,
      );
      if (detailed) {
        const anchor = [
          face(1.06) + s * 0.018,
          1.16 + rise,
          z * (bus ? 0.68 : 0.16),
        ];
        if (bus || v > 0) {
          rod(
            ink,
            anchor,
            [face(0.96) + s * 0.056, 1.93 + rise, z * (bus ? 0.04 : -0.32)],
            0.018,
          );
          rod(
            rubber,
            [face(1.04) + s * 0.06, 1.43 + rise, z * (bus ? 0.37 : -0.13)],
            [
              face(bus ? 1 : 0.875) + s * 0.045,
              2.31 + rise,
              z * (bus ? -0.18 : -0.52),
            ],
            0.021,
          );
        }
        if (!rail) {
          rod(
            ink,
            [s * (a - 0.27), 2.72, z * 0.93],
            [face(0.61), 2.72, z * 1.19],
            0.027,
          );
          rod(
            ink,
            [face(0.61), 2.72, z * 1.19],
            [face(0.63), 2.35, z * 1.19],
            0.026,
          );
          box(rubber, face(0.63), 2.19, z * 1.19, 0.115, 0.41, 0.19, 0.05);
        }
      }
    }
    if (detailed) {
      const code = document.createElement("canvas");
      code.width = 256;
      code.height = 70;
      const c = code.getContext("2d");
      c.fillStyle = "#171818";
      c.textAlign = "center";
      c.font = "bold 65px sans-serif";
      c.fillText(fleet[mode][index][1], 128, 59);
      const tex = new T.CanvasTexture(code);
      tex.colorSpace = T.SRGBColorSpace;
      const number = new T.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
      });
      const g = new T.PlaneGeometry(0.57, 0.158);
      g.rotateY((s * Math.PI) / 2);
      add(g, number, face(1.052) + s * 0.014, 0.948 + rise, bus ? -0.47 : 0);
      if (bus) {
        box(steel, face(1.05) + s * 0.02, 0.776, 0, 0.026, 0.067, 0.265, 0.012);
        for (let i = 0; i < 5; i++)
          box(
            ink,
            face(1.05) + s * 0.015,
            0.34 + i * 0.028,
            0,
            0.019,
            0.016,
            1.19,
          );
      }
    }
    box(
      bus ? white : alloy,
      face(1.079),
      0.6 + rise,
      0,
      0.044,
      0.116,
      0.523,
      0.012,
    );
  }
  let cursor = -span / 2;
  for (let j = 0; j < lengths.length; j++) {
    const length = lengths[j],
      a = length / 2,
      offset = cursor + a,
      front = j === lengths.length - 1,
      rear = j === 0;
    const height = rail ? 3.56 : 3.116,
      h = rail ? 1.89 : 1.394,
      wh = bus ? 1.51 : tram ? 1.46 : 1.06;
    const cy = rail ? 2.23 : 1.922;
    segment = new T.Group();
    root.add(segment);
    segment.position.x = offset;
    sections.push({ segment, offset, length });
    cursor += length + gap;
    box(ink, 0, rail ? 0.57 : 0.325, 0, length - 0.08, 0.37, half * 1.8, 0.14);
    box(
      base,
      0,
      rail ? 2.039 : 1.592,
      0,
      length,
      height - (rail ? 0.69 : 0.29),
      half * 2,
      0.128,
    );
    box(
      skirt,
      0,
      rail ? 0.939 : 0.48,
      0,
      length + 0.01,
      rail ? 0.59 : bus ? 0.54 : 0.49,
      half * 2 + 0.008,
      0.088,
    );
    box(ink, 0, cy, 0, length + 0.008, wh + 0.1, half * 2 + 0.025, 0.07);
    box(
      roof,
      0,
      height - 0.15,
      0,
      length + 0.035,
      0.318,
      half * 2 + 0.04,
      0.153,
    );
    if (detailed) {
      for (const side of [-1, 1]) {
        for (let k = 1; k < 6; k++)
          box(
            steel,
            ((k - 3) * length) / 6,
            height - 0.138,
            side * (half + 0.024),
            0.009,
            0.24,
            0.009,
          );
        if (front) {
          const sign = new T.PlaneGeometry(1.32, 0.161);
          if (side < 0) sign.rotateY(Math.PI);
          add(sign, display, a - 2.67, cy + wh * 0.405, side * (half + 0.048));
        }
      }
    }
    if (tram && !swing)
      box(ink, 0, 2.72, 0, length, 0.265, half * 2 + 0.012, 0.05);
    const n = Math.max(3, Math.round(length / 1.2));
    for (let s of [-1, 1]) {
      for (let k = 0; k < n; k++) {
        const x = -a + ((k + 0.5) * length) / n;
        box(
          windows,
          x,
          cy,
          s * (half + 0.018),
          length / n - 0.043,
          wh,
          0.023,
          0.011,
        );
        if (detailed) {
          box(
            steel,
            x,
            cy + wh * 0.34,
            s * (half + 0.033),
            length / n - 0.04,
            0.021,
            0.015,
          );
          box(
            alloy,
            x - 0.32,
            cy - 0.008,
            s * (half + 0.032),
            0.011,
            wh - 0.026,
            0.006,
          );
          box(ink, x, 0.81, s * (half + 0.011), 0.008, 0.679, 0.02);
          box(orange, x, 0.605, s * (half + 0.018), 0.083, 0.032, 0.012);
        }
      }
      box(
        rail ? skirt : yellow,
        0,
        height - 0.305,
        s * (half + 0.018),
        length - 0.1,
        0.059,
        0.022,
      );
      box(
        alloy,
        0,
        rail ? 1.49 : 0.246,
        s * (half + 0.02),
        length - 0.19,
        0.032,
        0.021,
      );
      if (bus) {
        for (let x of [-a + 2.03, ...(front ? [a - 2.95] : [])]) bogie(x, s);
      } else if (rail) {
        for (let x of [-a + 2.54, a - 2.54]) bogie(x, s);
      } else if (j % 2 === 0) bogie(0, s);
      if (s === 1 || rail) {
        const xs = bus
          ? artic
            ? [a - 1.07, -a + 4.16]
            : [a - 1.12, -0.17, -a + 0.95]
          : rail
            ? [-3.4, 3.4]
            : j % 2
              ? [0]
              : [front ? a - 1.11 : -a + 1.11];
        for (const x of xs) doors(x, s, h);
      }
      if (detailed && bus && !artic && !old) {
        const green = paint(0x439d4d, 0.18, 0.38);
        for (let k = 0; k < 23; k++) {
          const tall =
            0.062 +
            0.24 *
              (0.5 + 0.5 * Math.sin(k * 1.78)) *
              (1 - Math.abs(k - 11) / 13);
          box(
            green,
            -2.576 + 0.072 * k,
            0.735 + tall / 2,
            s * (half + 0.036),
            0.069,
            tall,
            0.016,
          );
        }
        for (let k = 0; k < 3; k++)
          box(
            white,
            -2.62 + 0.31 * k,
            2.795,
            s * (half + 0.028),
            0.232,
            0.013,
            0.013,
          );
      }
      if (detailed && !rail && j === 0) {
        for (let k = 0; k < 3; k++)
          disc(
            k === 2 ? ink : k === 1 ? yellow : red,
            0.86,
            0.932,
            s * (half + 0.028 + k * 0.006),
            [0.158, 0.115, 0.069][k],
            0.018,
          );
      }
    }
    if (j > 0) {
      const parts = detailed ? 14 : 5;
      for (let i = 0; i < parts; i++)
        box(
          i % 2 ? steel : alloy,
          -a - (gap * (i + 0.5)) / parts,
          height * 0.517,
          0,
          gap / parts + 0.002,
          height * 0.875,
          half * (i % 2 ? 1.864 : 1.93),
          0.018,
        );
    }
    stage = 1;
    const deck = bus ? length * 0.61 : length * 0.56;
    box(bus ? bone : steel, 0, height + 0.086, 0, deck, 0.21, 1.62, 0.078);
    if (detailed)
      for (let k = 1; k < 19; k++)
        box(ink, deck * (k / 20 - 0.49), height + 0.193, 0, 0.053, 0.02, 1.31);
    stage = 0;
    if (
      (tram && j === 2) ||
      (rail && !metro && (j === 1 || j === lengths.length - 2))
    )
      pantograph(0, height + 0.205);
    if (detailed && front && tram && !swing) {
      for (const s of [-1, 1]) {
        const trim = new T.CatmullRomCurve3(
          [
            [a + 0.63, 1.26, s * 1.047],
            [a + 0.485, 2.49, s * 1.081],
            [a + 0.397, 2.764, s * 1.012],
            [a + 0.364, 2.929, s * 0.744],
            [a + 0.428, 3.012, 0],
          ].map((p) => new V(...p)),
        );
        add(
          new T.TubeGeometry(trim, 18, 0.071, 10, false),
          yellow,
          0,
          rail ? 0.43 : 0,
          0,
        );
      }
    }
    if (front) cab(a, 1);
    if (rear && !bus) cab(a, -1);
    if (bus && rear) {
      for (const s of [-1, 1]) {
        box(ink, -a - 0.026, 0.807, s * 1.07, 0.064, 0.712, 0.156, 0.032);
        for (let k = 0; k < 4; k++)
          disc(
            k === 2 ? white : k === 3 ? orange : tail,
            -a - 0.065,
            0.59 + 0.15 * k,
            s * 1.07,
            0.056,
            0.02,
            true,
          );
      }
      for (let k = 0; k < 7; k++)
        box(ink, -a - 0.022, 0.735 + k * 0.052, 0, 0.028, 0.025, 1.5);
      box(white, -a - 0.02, 0.484, 0, 0.036, 0.128, 0.531);
      const g = new T.PlaneGeometry(1.6, 0.19);
      g.rotateY(-Math.PI / 2);
      add(g, display, -a - 0.033, 2.52, 0);
    }
    for (const { m, stage: part, gs } of groups.values()) {
      const mesh = new T.Mesh(mergeGeometries(gs), m);
      segment.add(mesh);
      if (part) transforms.push([mesh, part]);
      gs.forEach((g) => g.dispose());
    }
    groups.clear();
  }
  root.userData = {
    span,
    sections,
    spread(f) {
      for (const [m, id] of transforms)
        m.position.set(
          0,
          [0, 1.18, 2.36, -1.06, 0, 0][id] * f,
          id === 4 ? 1.23 * f : id === 5 ? -1.23 * f : 0,
        );
      for (const { segment, offset } of sections)
        segment.position.x = offset * (1 + f * 0.08);
    },
  };
  return root;
}
