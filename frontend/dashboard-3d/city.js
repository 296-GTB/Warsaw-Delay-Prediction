import * as T from "three";
export function city(scene, data) {
  const ground = new T.Mesh(
    new T.PlaneGeometry(20000, 20000),
    new T.MeshBasicMaterial({ color: 0xc0c9cd }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1;
  scene.add(ground);
  const V = T.Vector2;
  function mesh(arr, colors, type = T.Mesh) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(arr, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    const m = new type(
      g,
      type === T.Mesh
        ? new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
        : new T.LineBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.58,
          }),
    );
    scene.add(m);
    return m;
  }
  let buildings = [],
    colors = [],
    lines = [],
    lc = [],
    road = [],
    rc = [],
    lights = [];
  let seed = 942;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  function paint(out, c, n) {
    for (let i = 0; i < n; i++) out.push(c.r, c.g, c.b);
  }
  for (const [w, arr] of data.w) {
    const a = arr.map(([x, z]) => new V(x, z));
    for (const tri of T.ShapeUtils.triangulateShape(a, []))
      for (let i of tri) {
        road.push(a[i].x, -0.4, a[i].y);
        paint(rc, new T.Color(0x7dbccd), 1);
      }
  }
  for (const [w, pts] of data.r) {
    const c = new T.Color(
      w > 8 ? 0xf8fbfa : w > 4 ? 0xf6f7f4 : w > 1 ? 0xe0e5e6 : 0xd3dadb,
    );
    for (let i = 1; i < pts.length; i++) {
      const [x, z] = pts[i - 1],
        [u, v] = pts[i],
        len = Math.hypot(u - x, v - z) || 1;
      const a = ((v - z) * w * 0.55) / len,
        b = ((x - u) * w * 0.55) / len;
      road.push(
        x + a,
        0,
        z + b,
        x - a,
        0,
        z - b,
        u - a,
        0,
        v - b,
        x + a,
        0,
        z + b,
        u - a,
        0,
        v - b,
        u + a,
        0,
        v + b,
      );
      paint(rc, c, 6);
      if (w >= 5 && len > 24 && Math.abs(x) < 2700)
        for (let k = 0; k < len / 22; k++) {
          let t = rand();
          lights.push(x + t * (u - x) + a, 2, z + t * (v - z) + b);
        }
    }
  }
  const roads = mesh(road, rc);
  const lamps = new T.BufferGeometry();
  lamps.setAttribute("position", new T.Float32BufferAttribute(lights, 3));
  const dots = new T.Points(
    lamps,
    new T.PointsMaterial({
      color: 0xffcb89,
      size: 5.4,
      transparent: true,
      opacity: 0.8,
      blending: T.AdditiveBlending,
    }),
  );
  scene.add(dots);
  const c1 = new T.Color(),
    c2 = new T.Color();
  for (const [h, pts] of data.b) {
    const [x, z] = pts[0];
    if (h < 8 && Math.hypot(x, z) > 1700) continue;
    const a = pts.map(([x, z]) => new V(x, z));
    const y = h * 1.18;
    const roof = new T.Color(0xf4f5f2).multiplyScalar(
      0.82 + rand() * 0.14 + Math.min(1, h / 100) * 0.12,
    );
    for (let tri of T.ShapeUtils.triangulateShape(a, [])) {
      for (let i of tri) buildings.push(a[i].x, y, a[i].y);
      paint(colors, roof, 3);
    }
    for (let i = 0; i < a.length; i++) {
      const { x, y: z } = a[i],
        { x: u, y: v } = a[(i + 1) % a.length];
      const len = Math.hypot(u - x, v - z) || 1;
      buildings.push(x, 0, z, x, y, z, u, 0, v, u, 0, v, x, y, z, u, y, v);
      c1.set(0xa2b4be).multiplyScalar(
        0.69 + ((u - x) * 0.16 + (v - z) * 0.21) / len,
      );
      c2.copy(c1).multiplyScalar(1.65);
      paint(colors, c1, 1);
      paint(colors, c2, 1);
      paint(colors, c1, 2);
      paint(colors, c2, 2);
      if (h >= 14) {
        lines.push(x, y + 0.3, z, u, y + 0.3, v);
        paint(lc, roof.clone().multiplyScalar(2.05), 2);
      }
      if (h > 17 && len > 6 && Math.hypot(x, z) < 2000) {
        const tint = new T.Color(rand() > 0.79 ? 0xe0ebed : 0x51707c);
        for (let j = 6; j < y - 3; j += 5) {
          if (rand() < 0.19) continue;
          let t = rand() * 0.6,
            s = Math.min(0.99, t + 0.04 + rand() * 0.42);
          lines.push(
            x + (u - x) * t,
            j,
            z + (v - z) * t,
            x + (u - x) * s,
            j,
            z + (v - z) * s,
          );
          paint(lc, tint, 2);
        }
      }
    }
  }
  const blocks = mesh(buildings, colors),
    edges = mesh(lines, lc, T.LineSegments);
  edges.material.depthTest = true;
  edges.material.opacity = 0.53;
  edges.material.depthWrite = false;
  blocks.material.polygonOffset = true;
  blocks.material.polygonOffsetFactor = 1;
  blocks.material.polygonOffsetUnits = 1;
  // Single-pass projected shadows onto the pavement
  const shade = blocks.clone();
  shade.material = new T.MeshBasicMaterial({
    color: 0x152939,
    transparent: true,
    opacity: 0.18,
    depthWrite: true,
    depthFunc: T.LessDepth,
    side: T.DoubleSide,
  });
  shade.matrixAutoUpdate = false;
  shade.matrix.set(1, -0.58, 0, 0, 0, 0, 0, 0.4, 0, -0.28, 1, 0, 0, 0, 0, 1);
  shade.frustumCulled = false;
  shade.renderOrder = -2;
  scene.add(shade);
  const grid = new T.GridHelper(9000, 90, 0x899aa3, 0x93a7af);
  grid.position.y = 0.6;
  grid.material.opacity = 0.2;
  grid.material.transparent = true;
  scene.add(grid);
  // Simulated road movement, batched in one dynamic point buffer
  const lanes = data.r
    .filter(
      ([w, p]) =>
        w >= 5 &&
        p.length >= 2 &&
        Math.abs(p[0][0]) < 2100 &&
        Math.abs(p[0][1]) < 1900 &&
        Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) > 55,
    )
    .slice(0, 1200);
  const cars = new T.BufferGeometry(),
    loc = new T.Float32BufferAttribute(new Float32Array(lanes.length * 3), 3);
  cars.setAttribute("position", loc);
  const moving = new T.Points(
    cars,
    new T.PointsMaterial({ color: 0x31434d, size: 4.6 }),
  );
  moving.frustumCulled = false;
  scene.add(moving);
  dots.material.size = 2.2;
  dots.material.opacity = 0.48;
  function step(t) {
    moving.visible = dots.visible;
    shade.visible = blocks.visible;
    for (let i = 0; i < lanes.length; i++) {
      const [w, [[x, z], [a, b]]] = lanes[i],
        len = Math.hypot(a - x, b - z),
        k = ((t * (8 + (i % 6))) / len + i * 0.618) % 1;
      loc.setXYZ(
        i,
        x + (a - x) * k + ((z - b) * w * 0.2) / len,
        2,
        z + (b - z) * k + ((a - x) * w * 0.2) / len,
      );
    }
    loc.needsUpdate = true;
  }
  // Shared lighting uniforms let us change the time of day without remeshing Warsaw.
  const dusk = { value: 0 },
    sweep = { value: 1 };
  const colorsAtNight = [
    [
      blocks,
      "mix(vec3(.006,.011,.021), vec3(.092,.15,.208),diffuseColor.r*diffuseColor.r)",
    ],
    [
      roads,
      "diffuseColor.r<.4 ? vec3(.004,.045,.072) : vec3(.062,.098,.116)*diffuseColor.r",
    ],
    [
      edges,
      "diffuseColor.r>1.0 ? vec3(.15,.26,.34) : (diffuseColor.r>.52 ? vec3(1.,.61,.22) : vec3(.065,.13,.17))",
    ],
  ];
  for (const [object, color] of colorsAtNight) {
    object.material.onBeforeCompile = (shader) => {
      shader.uniforms.uDusk = dusk;
      shader.uniforms.uWave = sweep;
      shader.vertexShader =
        "uniform float uWave;varying float vSweep;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
 float front=uWave*4200.-length(position.xz);
 vSweep=1.-smoothstep(0.,90.,abs(front));
 transformed.y*=.01+.99*smoothstep(-710.,30.,front);`,
        );
      shader.fragmentShader =
        "uniform float uDusk;varying float vSweep;\n" +
        shader.fragmentShader.replace(
          "#include <color_fragment>",
          `#include <color_fragment>
 diffuseColor.rgb=mix(diffuseColor.rgb,(${color}),uDusk);
 diffuseColor.rgb+=vec3(.35,.25,.16)*vSweep;`,
        );
    };
    object.material.customProgramCacheKey = () => color;
  }
  const day = new T.Color(0xdde4e6),
    night = new T.Color(0x0d1822),
    earth = new T.Color(0xc0c9cd),
    asphalt = new T.Color(0x0d171f),
    headlights = new T.Color(0xffcc79),
    steel = new T.Color(0x31434d);
  function lighting(f, t) {
    dusk.value = f;
    sweep.value = t;
    scene.background.copy(day).lerp(night, f);
    scene.fog.color.copy(scene.background);
    ground.material.color.copy(earth).lerp(asphalt, f);
    moving.material.color.copy(steel).lerp(headlights, f);
    dots.material.size = 2.2 + f * 2.7;
    dots.material.opacity = 0.48 + 0.31 * f;
    edges.material.opacity = 0.53 + 0.21 * f;
    grid.material.opacity = 0.2 - 0.14 * f;
    shade.material.opacity = 0.18 * t;
  }
  return {
    blocks,
    edges,
    dots,
    roads,
    ground,
    shade,
    grid,
    step,
    moving,
    lighting,
  };
}
