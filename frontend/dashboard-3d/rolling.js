import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Build the articulated shell from elliptical, swept cross-sections.
export function vehicle(bus = false, detailed = false) {
  const root = new T.Group(),
    parts = new Map();
  let stage = 0;
  root.userData.spread = (t) => {
    for (const part of root.children) {
      const { stage } = part.userData;
      part.position.y = [0, 1.14, 2.1, -0.94, 0, 0][stage] * t;
      part.position.z = stage === 4 ? 0.94 * t : stage === 5 ? -0.94 * t : 0;
      if (stage === 5) part.position.y = 0;
    }
    root.position.y = -0.44 * t;
  };
  const enamel = (color, m = 0.16, r = 0.36) =>
    new T.MeshStandardMaterial({ color, roughness: r, metalness: m });
  const red = enamel(0xff3721),
    carbon = enamel(0x161b22),
    glass = enamel(0x203445, 0.36, 0.19),
    silver = enamel(0xdee5e5),
    trim = enamel(0x778389),
    white = new T.MeshBasicMaterial({ color: 0xffffff }),
    orange = new T.MeshBasicMaterial({ color: 0xffaf34 });
  const n = bus ? 1 : 3,
    L = bus ? 8 : 4.85;
  function add(g, m, x = 0, y = 0, z = 0, rz = 0) {
    g.rotateZ(rz);
    g.translate(x, y, z);
    const section = detailed ? stage : 0;
    const key = m.uuid + "-" + section;
    if (!parts.has(key)) parts.set(key, { m, section, gs: [] });
    parts.get(key).gs.push(g.index ? g.toNonIndexed() : g);
  }
  function box(m, x, y, z, w, h, d, r = 0, rot = 0) {
    add(
      r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d),
      m,
      x,
      y,
      z,
      rot,
    );
  }
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * (L + 0.22);
    box(carbon, x, 0.26, 0, L - 0.15, 0.37, 1.58, 0.13);
    box(silver, x, 1.15, 0, L, 1.83, 1.74, 0.19);
    box(carbon, x, 1.34, 0, L + 0.01, 1.03, 1.766, 0.1);
    box(red, x, 0.53, 0, L, 0.38, 1.775, 0.08);
    box(red, x, 1.92, 0, L, 0.16, 1.755, 0.065);
    stage = 1;
    box(trim, x, 2.053, 0, L * 0.72, 0.12, 1.33, 0.06);
    for (let j = -4; j <= 4; j++)
      box(carbon, x + j * 0.26, 2.122, 0, 0.13, 0.025, 0.97);
    stage = 0;
    for (let sign of [-1, 1]) {
      for (let j = -3; j <= 3; j++) {
        box(
          glass,
          x + (j * L) / 7,
          1.34,
          sign * 0.885,
          L / 7 - 0.052,
          0.8,
          0.025,
          0.012,
        );
        box(
          trim,
          x + (j * L) / 7,
          1.68,
          sign * 0.901,
          L / 7 - 0.062,
          0.016,
          0.012,
        );
      }
      for (let sign2 of [-1, 1]) {
        stage = sign > 0 ? 4 : 5;
        const xx = x + sign2 * L * 0.303;
        box(silver, xx, 1.1, sign * 0.904, 1.025, 1.64, 0.055, 0.022);
        box(carbon, xx, 1.1, sign * 0.936, 0.94, 1.58, 0.025);
        for (let k of [-1, 1]) {
          box(
            glass,
            xx + 0.224 * k,
            1.28,
            sign * 0.957,
            0.39,
            1.1,
            0.025,
            0.01,
          );
          box(red, xx + 0.224 * k, 0.513, sign * 0.954, 0.39, 0.31, 0.024);
        }
        for (let k of [-1, 1]) {
          stage = 3;
          const wheel = new T.CylinderGeometry(0.235, 0.235, 0.13, 14);
          wheel.rotateX(Math.PI / 2);
          add(wheel, carbon, xx + k * 0.26, 0.214, sign * 0.726);
          const hub = new T.CylinderGeometry(0.114, 0.114, 0.14, 14);
          hub.rotateX(Math.PI / 2);
          add(hub, trim, xx + k * 0.26, 0.214, sign * 0.738);
        }
      }
      stage = 0;
      box(white, x, 1.949, sign * 0.882, L - 0.3, 0.026, 0.016);
      box(trim, x, 0.76, sign * 0.89, L - 0.12, 0.04, 0.019);
    }
    if (i > 0) {
      for (let j = 0; j < 6; j++)
        box(
          j % 2 ? carbon : trim,
          x - L / 2 - 0.022 - j * 0.04,
          1.13,
          0,
          0.04,
          1.8,
          1.65,
          0.018,
        );
    }
  }
  const tip = (L * n + (n - 1) * 0.22) / 2;
  for (let sign of [-1, 1]) {
    const a = tip * sign;
    box(red, a + 0.32 * sign, 0.74, 0, 1.07, 0.89, 1.76, 0.21);
    box(
      carbon,
      a + 0.315 * sign,
      1.36,
      0,
      0.99,
      1.22,
      1.754,
      0.21,
      sign * 0.24,
    );
    box(glass, a + 0.72 * sign, 1.35, 0, 0.15, 0.87, 1.49, 0.07, sign * 0.26);
    box(carbon, a + 0.858 * sign, 0.74, 0, 0.15, 0.4, 1.67, 0.07);
    box(silver, a + 0.93 * sign, 0.62, 0, 0.03, 0.048, 1.44);
    box(orange, a + 0.71 * sign, 1.78, 0, 0.052, 0.075, 0.79);
    box(red, a + 0.095 * sign, 1.962, 0, 0.86, 0.166, 1.67, 0.08);
    for (let s of [-1, 1]) {
      box(white, a + 0.951 * sign, 0.8, s * 0.515, 0.045, 0.086, 0.455, 0.021);
      box(white, a + 0.883 * sign, 0.443, s * 0.61, 0.05, 0.058, 0.222);
      box(
        carbon,
        a + 0.47 * sign,
        1.27,
        s * 0.884,
        0.38,
        0.77,
        0.04,
        0.018,
        sign * 0.25,
      );
    }
  }
  if (!bus) {
    stage = 2;
    box(carbon, -0.74, 2.155, 0, 2.14, 0.11, 0.73);
    for (let sign of [-1, 1]) {
      box(carbon, -0.68, 2.46, 0.21 * sign, 1.73, 0.055, 0.058, 0, 0.36);
      box(carbon, -0.59, 3.012, 0.21 * sign, 1.54, 0.051, 0.056, 0, -0.335);
    }
    box(carbon, -1.34, 3.26, 0, 0.23, 0.05, 1.68);
  }
  for (const { m, gs, section } of parts.values()) {
    const mesh = new T.Mesh(mergeGeometries(gs), m);
    mesh.userData.stage = section;
    mesh.castShadow = true;
    root.add(mesh);
  }
  return root;
}
