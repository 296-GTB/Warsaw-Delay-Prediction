import "./style.css";
import * as T from "three";
import { city } from "./city.js";
import { vehicle } from "./rolling.js";
import {
  createIcons,
  Route,
  Radar,
  ChartNoAxesCombined,
  Maximize,
  ChevronsUpDown,
  Info,
  ArrowUpRight,
  Scan,
  Layers,
  Plus,
  Minus,
  LocateFixed,
  Play,
  Pause,
  TramFront,
  BusFront,
  X,
  Navigation,
  Moon,
  Sun,
  Expand,
  ChevronDown,
  Orbit,
  Video,
} from "lucide";
const $ = (id) => document.getElementById(id);
const icons = () =>
  createIcons({
    icons: {
      Route,
      Radar,
      ChartNoAxesCombined,
      Maximize,
      ChevronsUpDown,
      Info,
      ArrowUpRight,
      Scan,
      Layers,
      Layers3: Layers,
      Plus,
      Minus,
      LocateFixed,
      Play,
      Pause,
      TramFront,
      BusFront,
      X,
      Navigation,
      Moon,
      Sun,
      Expand,
      ChevronDown,
      Orbit,
      Video,
    },
  });
const routes = [
  {
    no: "9",
    end: "Gocławek",
    from: "P+R Al. Krakowska",
    names: [
      "Pl. Zawiszy",
      "Pl. Starynkiewicza",
      "Dw. Centralny",
      "Centrum",
      "Muzeum Narodowe",
      "Most Poniatowskiego",
      "Rondo Waszyngtona",
    ],
    pts: [
      [-1540, 566],
      [-1100, 383],
      [-654, 244],
      [0, 20],
      [625, -202],
      [1540, -538],
      [2830, -1002],
    ],
    color: "#ed321c",
    times: [0, 3, 6, 9, 12, 16, 20],
    delays: [20, 35, 75, 120, 168, 112, 65],
  },
  {
    no: "18",
    end: "Żerań FSO",
    from: "Służewiec",
    names: [
      "Pl. Konstytucji",
      "Hoża",
      "Centrum",
      "Metro Świętokrzyska",
      "Królewska",
      "Pl. Bankowy",
    ],
    pts: [
      [567, 1090],
      [281, 586],
      [0, 20],
      [-243, -473],
      [-367, -722],
      [-496, -1420],
    ],
    color: "#624fff",
    times: [0, 3, 6, 9, 12, 16],
    delays: [10, 5, 20, 36, 90, 120],
  },
  {
    no: "175",
    end: "Pl. Piłsudskiego",
    from: "Lotnisko Chopina",
    bus: true,
    names: [
      "Pl. Zawiszy",
      "Dw. Centralny",
      "Centrum",
      "Foksal",
      "Ordynacka",
      "Uniwersytet",
      "Pl. Piłsudskiego",
    ],
    pts: [
      [-1540, 566],
      [-654, 244],
      [0, 20],
      [662, -295],
      [615, -536],
      [564, -975],
      [180, -1210],
    ],
    color: "#087588",
    times: [0, 4, 8, 11, 13, 16, 19],
    delays: [72, 120, 215, 156, 182, 121, 88],
  },
];
let route = routes[0],
  minute = 7.6,
  rate = 1,
  playing = !matchMedia("(prefers-reduced-motion: reduce)").matches,
  follow = false,
  overview = false;
let start = 17 * 60 + 32;
function time(n) {
  return [Math.floor(n / 60) % 24, Math.floor(n % 60)]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
const icon = (name) => '<i data-lucide="' + name + '"></i>';
const badge = (r) => icon(r.bus ? "bus-front" : "tram-front") + r.no;
const fmt = (n) =>
  "+" +
  Math.floor(n / 60) +
  "m " +
  String(Math.round(n % 60)).padStart(2, "0") +
  "s";
const metrics = (await (await fetch("./metrics.csv")).text())
  .trim()
  .split("\n")
  .slice(1)
  .map((row) => {
    let [name, ...values] = row.split(",");
    return { name, values: values.map(Number) };
  });
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(42, 1, 8, 15000);
scene.background = new T.Color(0xdde4e6);
scene.fog = new T.FogExp2(0xdde4e6, 0.00024);
const renderer = new T.WebGLRenderer({
  antialias: true,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(1.7, devicePixelRatio));
$("world").append(renderer.domElement);
let width,
  height,
  scale = 1,
  angle = -0.41,
  tilt = 0.95,
  tx = 0,
  tz = 0,
  x = 0,
  z = 0,
  zoom = 1,
  theta = -0.41,
  pitch = 0.95;
const mobile = () => width <= 790;
function resize() {
  width = $("world").clientWidth;
  height = $("world").clientHeight;
  renderer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
resize();
const data = await fetch("./city.json").then((r) => r.json());
const world = city(scene, data);
function lighting(scene) {
  scene.add(new T.HemisphereLight(0xeeffff, 0x899cff, 2));
  const light = new T.DirectionalLight(0xffffff, 2.1);
  light.position.set(6, 12, 7);
  scene.add(light);
}
lighting(scene);
const view = new T.Scene(),
  miniCam = new T.OrthographicCamera(-9, 9, 4, -4, 0.1, 100),
  mini = new T.WebGLRenderer({ antialias: true, alpha: true });
mini.setPixelRatio(2);
$("train").append(mini.domElement);
lighting(view);
miniCam.position.set(12, 6, 22);
miniCam.lookAt(0, 1.3, 0);
function sizeMini() {
  const w = $("train").clientWidth,
    h = $("train").clientHeight;
  if (!w || !h) return;
  mini.setSize(w, h);
  const size = Math.max(
    9,
    ((document.body.classList.contains("inspecting") ? 5.25 : 2.9) * w) / h,
  );
  miniCam.left = -size;
  miniCam.right = size;
  miniCam.top = (size * h) / w;
  miniCam.bottom = -miniCam.top;
  miniCam.updateProjectionMatrix();
}
sizeMini();
window.onresize = () => {
  resize();
  sizeMini();
};
function point(r, m) {
  let i = r.times.findIndex((t) => t >= m);
  if (i < 1) i = i === 0 ? 1 : r.times.length - 1;
  const a = r.pts[i - 1],
    b = r.pts[i],
    f = (m - r.times[i - 1]) / (r.times[i] - r.times[i - 1]);
  return {
    i,
    x: a[0] + (b[0] - a[0]) * f,
    z: a[1] + (b[1] - a[1]) * f,
    rot: Math.atan2(a[1] - b[1], b[0] - a[0]),
  };
}
function glow() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d"),
    g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "white");
  g.addColorStop(0.26, "#ffffff8a");
  g.addColorStop(1, "#ffffff00");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(c);
}
const texture = glow(),
  labels = [];
function label(css, text, pos, fn) {
  let node = document.createElement(fn ? "button" : "div");
  node.className = css;
  node.innerHTML = text;
  if (fn) node.onclick = fn;
  $("labels").append(node);
  const entry = { node, pos, css };
  labels.push(entry);
  return entry;
}
for (const [n, a, b] of [
  ["ŚRÓDMIEŚCIE", 130, -738],
  ["POWIŚLE", 1220, -945],
  ["WOLA", -1650, -705],
  ["OCHOTA", -1390, 1060],
  ["MIRÓW", -1120, -470],
  ["SOLEC", 1160, 415],
  ["UJAZDÓW", 620, 1300],
  ["PRAGA", 2310, -1600],
])
  label("district", n, [a, 16, b]);
for (const r of routes) {
  let group = new T.Group();
  scene.add(group);
  r.group = group;
  const path = new T.CurvePath();
  r.pts
    .slice(1)
    .forEach(([x, z], i) =>
      path.add(
        new T.LineCurve3(
          new T.Vector3(r.pts[i][0], 11, r.pts[i][1]),
          new T.Vector3(x, 11, z),
        ),
      ),
    );
  r.tracks = [];
  for (const [radius, opacity] of [
    [5.7, 1],
    [10, 0.17],
    [17, 0.09],
    [27, 0.04],
  ]) {
    const mesh = new T.Mesh(
      new T.TubeGeometry(path, 140, radius, 6),
      new T.MeshBasicMaterial({
        color: r.color,
        transparent: true,
        opacity,
        depthTest: false,
        depthWrite: false,
        blending: T.NormalBlending,
      }),
    );
    mesh.renderOrder = 4;
    group.add(mesh);
    r.tracks.push(mesh);
  }
  // A vertical, scale-accurate profile above each route. One second = 1.2 map units.
  r.profile = new T.Group();
  group.add(r.profile);
  const verts = [],
    colors = [],
    outline = [],
    pins = [];
  const top = new T.Color(r.color);
  const at = (i, upper) => [
    r.pts[i][0],
    upper ? r.delays[i] * 1.2 : 0,
    r.pts[i][1],
  ];
  for (let i = 0; i < r.pts.length; i++) {
    outline.push(...at(i, true));
    pins.push(...at(i, false), ...at(i, true));
    if (i === 0) continue;
    for (const [idx, upper] of [
      [i - 1, false],
      [i, true],
      [i, false],
      [i - 1, false],
      [i - 1, true],
      [i, true],
    ]) {
      verts.push(...at(idx, upper));
      colors.push(...top.toArray(), upper ? 0.57 : 0.025);
    }
  }
  function geometry(positions) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    return g;
  }
  const geo = geometry(verts);
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 4));
  const veil = new T.Mesh(
    geo,
    new T.MeshBasicMaterial({
      side: T.DoubleSide,
      vertexColors: true,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  veil.renderOrder = 5;
  r.profile.add(veil);
  for (const [arr, Kind] of [
    [outline, T.Line],
    [pins, T.LineSegments],
  ]) {
    const wire = new Kind(
      geometry(arr),
      new T.LineBasicMaterial({
        color: r.color,
        transparent: true,
        opacity: 0.94,
        depthTest: false,
        depthWrite: false,
      }),
    );
    wire.renderOrder = 6;
    r.profile.add(wire);
  }
  r.profile.position.y = 15;
  r.stops = new T.Group();
  group.add(r.stops);
  r.labels = r.pts.map(([a, b], i) => {
    for (const [radius, color] of [
      [18, r.color],
      [12, 0xffffff],
      [6, r.color],
    ]) {
      const m = new T.Mesh(
        new T.SphereGeometry(radius, 18, 12),
        new T.MeshBasicMaterial({ color, depthTest: false, transparent: true }),
      );
      m.position.set(a, 13, b);
      m.renderOrder = 28 - radius;
      r.stops.add(m);
    }
    return label("station", r.names[i], [a, 12, b], () => stopFocus(i));
  });
  r.obj = vehicle(r.bus);
  r.obj.scale.setScalar(r.bus ? 13 : 9.2);
  group.add(r.obj);
  r.obj.traverse((m) => {
    if (m.isMesh) {
      m.material.transparent = true;
      m.renderOrder = 32;
    }
  });
  r.mini = vehicle(r.bus, true);
  view.add(r.mini);
  const shine = new T.Sprite(
    new T.SpriteMaterial({
      map: texture,
      color: r.color,
      transparent: true,
      opacity: 0.14,
      depthTest: false,
      blending: T.AdditiveBlending,
    }),
  );
  group.add(shine);
  shine.renderOrder = 24;
  r.shine = shine;
  r.marker = label("marker", badge(r), [0, 0, 0], () => {
    if (overview) select(r);
    else toggleFollow();
  });
  r.marker.node.style.background = r.color;
  r.marker.node.style.setProperty("--accent", r.color);
  r.marker.node.style.borderColor = r.color;
  r.drops = Array.from({ length: 13 }, (_, i) => {
    const s = new T.Sprite(
      new T.SpriteMaterial({
        map: texture,
        color: 0xe6ffff,
        opacity: 0.92,
        blending: T.AdditiveBlending,
        depthTest: false,
      }),
    );
    s.scale.setScalar(21);
    s.renderOrder = 11;
    r.group.add(s);
    return s;
  });
}
const rings = [0, 1].map(() => {
  const ring = new T.Mesh(
    new T.RingGeometry(0.955, 1, 80),
    new T.MeshBasicMaterial({
      transparent: true,
      side: T.DoubleSide,
      depthTest: false,
      depthWrite: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.renderOrder = 6;
  scene.add(ring);
  return ring;
});
let dusk = 0,
  nightMode = false,
  reveal = playing ? 0 : 1,
  profile = 0;
let manual = false,
  mode = "aerial",
  spin = 0,
  grab = null;
function cam(name) {
  mode = name;
  for (const c of ["aerial", "orbit", "ride"])
    $(c).classList.toggle("on", c === name);
}
$("aerial").onclick = home;
$("orbit").onclick = () => {
  setFollow(true);
  cam("orbit");
  pitch = 1.07;
  scale = 1.57;
};
$("ride").onclick = () => {
  setFollow(true);
  cam("ride");
  pitch = 1.11;
  scale = 2.7;
};
$("theme").onclick = () => {
  const dark = (nightMode = document.body.classList.toggle("night"));
  $("theme").innerHTML = icon(dark ? "sun" : "moon");
  icons();
};
let separation = 0;
$("split").onclick = () => {
  const open = $("split").ariaPressed !== "true";
  $("split").ariaPressed = String(open);
  $("split").innerHTML = icon("layers") + (open ? "Assemble" : "Exploded view");
  icons();
};
function inspect() {
  const open = document.body.classList.toggle("inspecting");
  if (!open && $("split").ariaPressed === "true") $("split").click();
  if (!open) separation = 0;
  $("inspect").innerHTML = icon(open ? "x" : "expand");
  $("inspect").ariaLabel = $("inspect").title = open
    ? "Close inspection"
    : "Inspect vehicle";
  icons();
  sizeMini();
}
$("inspect").onclick = inspect;
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && document.body.classList.contains("inspecting"))
    inspect();
});
$("train").onpointerdown = (e) => {
  grab = e.clientX;
  $("train").setPointerCapture(e.pointerId);
};
$("train").onpointermove = (e) => {
  if (grab !== null) {
    spin += (e.clientX - grab) * 0.012;
    grab = e.clientX;
  }
};
$("train").onpointerup = $("train").onpointercancel = () => (grab = null);
new ResizeObserver(sizeMini).observe($("train"));

let last = "",
  elapsed = 0;
function chart() {
  $("ticks").replaceChildren(
    ...route.times.map((t, i) => {
      const b = document.createElement("button");
      b.style.left = (100 * t) / route.times.at(-1) + "%";
      b.title = route.names[i] + " · " + time(start + t);
      b.textContent = route.names[i]
        .replace("Pl. Starynkiewicza", "Starynkiewicza")
        .replace("Muzeum Narodowe", "Muzeum")
        .replace("Most Poniatowskiego", "Poniatowski")
        .replace("Rondo Waszyngtona", "Waszyngtona")
        .replace("Metro Świętokrzyska", "Świętokrzyska");
      b.onclick = () => {
        minute = t;
        setPlay(false);
        update(true);
        stopFocus(i);
      };
      return b;
    }),
  );

  const points = route.delays.map((v, i) => [
    (i * 280) / (route.delays.length - 1),
    66 - v * 0.24,
  ]);
  let d = "M" + points[0].join(",");
  for (let i = 1; i < points.length; i++) {
    let [a, b] = points[i - 1],
      [x, y] = points[i];
    d +=
      " C" + (a + 20) + " " + b + " " + (x - 20) + " " + y + " " + x + " " + y;
  }
  const frac = minute / route.times.at(-1);
  $("chart").innerHTML =
    '<svg viewBox="0 0 280 72" preserveAspectRatio="none"><defs><linearGradient id="tint" x2="0" y2="1"><stop stop-color="#ed321c" stop-opacity=".33"/><stop offset="1" stop-color="#ed321c" stop-opacity="0"/></linearGradient></defs>' +
    [14, 38, 62]
      .map(
        (y) =>
          '<path d="M0 ' +
          y +
          'H280" stroke="#738aae44" stroke-dasharray="3 5"/>',
      )
      .join("") +
    '<path d="' +
    d +
    ' V72H0Z" fill="url(#tint)"/><path d="' +
    d +
    '" stroke="#ed321c" stroke-width="2.4" fill="none"/><line id="trackline" y2="72" stroke="#ed321c" stroke-dasharray="3 3"/><circle id="trackdot" r="4" fill="#fff" stroke="#ed321c" stroke-width="2"/></svg>';
  $("chart").querySelector('path[stroke="#ed321c"]').id = "curve";
  document.querySelector(".ticks").innerHTML = [0, 1, 2, 3]
    .map(
      (i) =>
        "<span>" +
        time(start + Math.round((route.times.at(-1) * i) / 3)) +
        "</span>",
    )
    .join("");
}
function update(force = false) {
  const r = route,
    p = point(r, minute),
    i = p.i,
    delay = r.delays[i],
    end = r.times.at(-1);
  $("scrub").value = (1000 * minute) / end;
  $("scrub").style.background =
    "linear-gradient(to right,#ec321c " +
    (minute / end) * 100 +
    "%,#cdd4d5 " +
    (minute / end) * 100 +
    "%)";
  const path = $("curve");
  let a = 0,
    b = path.getTotalLength(),
    pt;
  for (let j = 0; j < 10; j++) {
    pt = path.getPointAtLength((a + b) / 2);
    if (pt.x < (280 * minute) / end) a = (a + b) / 2;
    else b = (a + b) / 2;
  }
  for (const attr of ["x1", "x2"]) $("trackline").setAttribute(attr, pt.x);
  $("trackdot").setAttribute("cx", pt.x);
  $("trackdot").setAttribute("cy", pt.y);
  $("speed").textContent =
    Math.round(
      36 *
        Math.min(
          1,
          Math.abs(minute - r.times[i - 1]) * 2,
          Math.abs(minute - r.times[i]) * 2,
        ),
    ) + " km/h";
  $("playtime").textContent = time(start + minute);
  $("until").textContent = time(start + end);
  $("clock").textContent = time(start + minute) + " WAW";
  if (!force && last === r.no + i) return;
  last = r.no + i;
  [...$("ticks").children].forEach(
    (el, j) => (el.className = j === i ? "current" : j < i ? "arrived" : ""),
  );

  $("delay").innerHTML =
    "+" +
    Math.floor(delay / 60) +
    "<span>m</span> " +
    String(delay % 60).padStart(2, "0") +
    "<span>s</span>";
  $("status").textContent = delay >= 60 ? "Delayed" : "On time";
  $("next").textContent = r.names[i];
  r.marker.node.innerHTML =
    badge(r) +
    "<small>+" +
    (delay < 60 ? delay + " s" : Math.round(delay / 60) + " min") +
    "</small>";
  let first = Math.max(0, Math.min(i - 1, r.names.length - 4));
  $("stops").innerHTML = r.names
    .map((n, j) =>
      j < first || j >= first + 4
        ? ""
        : '<button class="stop ' +
          (i === j ? "active" : i > j ? "past" : "") +
          '" data-id="' +
          j +
          '"><b></b><span>' +
          n +
          (j === i ? "<small>Next stop</small>" : "") +
          "</span><time>" +
          time(start + r.times[j] + r.delays[j] / 60) +
          "</time></button>",
    )
    .join("");
  $("stops")
    .querySelectorAll("button")
    .forEach((el) => (el.onclick = () => stopFocus(+el.dataset.id)));
  icons();
}
function styleRoutes() {
  for (const r of routes) {
    const active = r === route;
    r.group.visible = active || overview;
    r.stops.visible = active && !overview;
    r.mini.visible = active;
    r.labels.forEach((l) => (l.visible = active && !overview));
    r.marker.visible = active || overview;
    r.marker.node.innerHTML = badge(r);
  }
  for (const r of routes)
    r.labels.forEach((l, i) => {
      l.node.textContent = r.names[i];
      if ($("profile").ariaPressed === "true") {
        const value = document.createElement("b");
        value.textContent = fmt(r.delays[i]);
        value.style.color = r.color;
        l.node.append(value);
      }
    });
  $("explore").classList.toggle("selected", !overview);
  $("fleet").classList.toggle("selected", overview);
  update(true);
}
function select(r) {
  route = r;
  overview = false;
  minute = r.times[2] + 0.57 * (r.times[3] - r.times[2]);
  $("lineNo").innerHTML = badge(r);
  $("lineNo").style.background = r.color;
  $("destination").textContent = r.end;
  $("origin").textContent = "From " + r.from;
  $("mobile").innerHTML = badge(r) + " · Journey";
  $("vname").textContent =
    (r.bus ? "Bus " : "Tram ") +
    r.no +
    "  ·  " +
    (r.bus ? "5612" : r.no === "9" ? "3124" : "2841");
  chart();
  styleRoutes();
  home();
  $("modal").close();
  icons();
}
function setFollow(v) {
  follow = v;
  cam("aerial");
  $("follow").classList.toggle("locked", v);
  $("follow").innerHTML =
    icon(v ? "navigation" : "scan") +
    (v ? "Following vehicle" : "Follow vehicle");
  icons();
}
function home() {
  manual = false;
  setFollow(false);
  tx = -185;
  tz = 0;
  theta = -0.41;
  pitch = 0.95;
  scale = overview ? 0.79 : 1;
}
function toggleFollow() {
  if (follow) home();
  else {
    setFollow(true);
    pitch = 0.92;
    scale = 1.85;
    $("panel").classList.remove("open");
  }
}
function stopFocus(i) {
  manual = true;
  setFollow(false);
  [tx, tz] = route.pts[i];
  scale = 1.65;
  $("modal").close();
  $("panel").classList.remove("open");
}
function show(title, html) {
  $("heading").textContent = title;
  $("content").innerHTML = html;
  if (!$("modal").open) $("modal").showModal();
  icons();
}
$("close").onclick = () => $("modal").close();
$("modal").onclick = (e) => {
  if (e.target === $("modal")) $("modal").close();
};
document.querySelector(".line").onclick = () => {
  show(
    "Choose a line",
    '<p>Simulated journeys through central Warsaw</p><label class="departure">Departure time <input id="depart" type="time" value="' +
      time(start) +
      '"></label>' +
      routes
        .map(
          (r) =>
            '<button><span class="badge">' +
            badge(r) +
            "</span><span>" +
            r.end +
            "<p>From " +
            r.from +
            "</p></span></button>",
        )
        .join(""),
  );
  $("content")
    .querySelectorAll("button")
    .forEach(
      (b, i) =>
        (b.onclick = () => {
          const t = $("depart").value;
          if (t) {
            const [h, m] = t.split(":").map(Number);
            start = h * 60 + m;
          }
          select(routes[i]);
        }),
    );
};
$("about").onclick = $("info").onclick = () =>
  show(
    "About this simulation",
    "<p>Explore central Warsaw with three illustrative journeys. Positions, departure times, delays and vehicle IDs are simulated. The highlighted lines connect selected stops schematically.</p><p>Drag the map to move, scroll to zoom, or right-drag to rotate. Select a stop to fly there. Select a stop on the timeline to pause there. Delay profile shows the forecast at each stop as a vertical line. Taller lines indicate longer delays.</p><p>City geometry from OpenStreetMap via OpenFreeMap.</p>",
  );
function insights(index = 0) {
  const items = metrics
    .slice()
    .sort(
      (a, b) => (index === 2 ? -1 : 1) * (a.values[index] - b.values[index]),
    );
  const label = ["MAE", "RMSE", "R²"];
  const peak = Math.max(...items.map((r) => r.values[index])),
    low = Math.min(0, ...items.map((r) => r.values[index]));
  show(
    "Model insights",
    '<p>Held-out test results · Warsaw Delay Prediction</p><div id="metrics">' +
      label
        .map(
          (n, i) =>
            '<button class="' +
            (index === i ? "current" : "") +
            '">' +
            n +
            "</button>",
        )
        .join("") +
      "</div><p>" +
      [
        "Mean absolute error in seconds. Lower is better.",
        "Root mean squared error in seconds. Lower is better.",
        "Explained variance relative to the test mean. Higher is better.",
      ][index] +
      "</p>" +
      items
        .map(
          (r, j) =>
            '<div class="metric"><div>' +
            r.name +
            "<b>" +
            r.values[index].toFixed(index === 2 ? 3 : 2) +
            (index === 2 ? "" : " s") +
            '</b></div><div class="rail"><i style="left:' +
            (100 * (Math.min(0, r.values[index]) - low)) / (peak - low) +
            "%;width:" +
            (100 * Math.abs(r.values[index])) / (peak - low) +
            "%;background:" +
            (j === 0
              ? "var(--mint)"
              : r.values[index] < 0
                ? "#ed9a76"
                : "#7893d5") +
            '"></i></div></div>',
        )
        .join("") +
      '<p>GPS-derived estimates from a limited collection period. The map uses simulated journeys.</p><a class="source" href="./metrics.csv" download="test_metrics.csv">Download test metrics ↓</a>',
  );
  $("metrics")
    .querySelectorAll("button")
    .forEach((el, i) => (el.onclick = () => insights(i)));
}
$("insights").onclick = () => insights();
$("schedule").onclick = () => {
  show(
    "Stop predictions",
    '<div class="row">Stop <span>Scheduled / ETA / Delay</span></div>' +
      route.names
        .map(
          (n, i) =>
            '<button class="row">' +
            n +
            '<time style="margin-left:auto">' +
            time(start + route.times[i]) +
            " → " +
            time(start + route.times[i] + route.delays[i] / 60) +
            "</time><span>" +
            fmt(route.delays[i]) +
            "</span></button>",
        )
        .join("") +
      "<p>Times rounded down to the minute. Select a stop to locate it on the map.</p>",
  );
  $("content")
    .querySelectorAll("button")
    .forEach((b, i) => (b.onclick = () => stopFocus(i)));
};
$("fleet").onclick = () => {
  overview = true;
  styleRoutes();
  home();
};
$("explore").onclick = () => {
  overview = false;
  styleRoutes();
  home();
};
$("profile").onclick = () => {
  const enabled = $("profile").ariaPressed !== "true";
  $("profile").ariaPressed = String(enabled);
  if (enabled && pitch < 0.1) pitch = 0.91;
  styleRoutes();
};
$("follow").onclick = toggleFollow;
$("center").onclick = home;
$("mobile").onclick = () => $("panel").classList.toggle("open");
$("layers").onclick = () => ($("layerlist").hidden = !$("layerlist").hidden);
$("build").onchange = (e) =>
  (world.blocks.visible = world.edges.visible = e.target.checked);
$("traffic").onchange = (e) => (world.dots.visible = e.target.checked);
$("dimension").onclick = () => {
  setFollow(false);
  pitch = pitch > 0.1 ? 0.01 : 0.95;
  theta = pitch > 0.1 ? -0.41 : 0;
};
$("expand").onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else
    await document.documentElement
      .requestFullscreen()
      .catch(() => document.body.classList.toggle("full"));
};
function zoomBy(f) {
  scale = Math.max(0.56, Math.min(3.2, scale * f));
}
$("plus").onclick = () => zoomBy(1.3);
$("minus").onclick = () => zoomBy(1 / 1.3);
$("scrub").oninput = (e) => {
  minute = (+e.target.value / 1000) * route.times.at(-1);
  update();
};
$("rate").onclick = () => {
  rate = rate === 1 ? 4 : rate === 4 ? 12 : 1;
  $("rate").textContent = rate + "×";
};
function setPlay(v) {
  playing = v;
  $("play").innerHTML = icon(v ? "pause" : "play");
  $("play").ariaLabel = v ? "Pause simulation" : "Start simulation";
  icons();
}
$("play").onclick = () => setPlay(!playing);
const canvas = renderer.domElement;
let drag;
canvas.onwheel = (e) => {
  e.preventDefault();
  zoomBy(Math.exp(-e.deltaY * 0.0015));
};
canvas.oncontextmenu = (e) => e.preventDefault();
canvas.onpointerdown = (e) => {
  manual = true;
  drag = [e.clientX, e.clientY, e.button];
  canvas.setPointerCapture(e.pointerId);
  setFollow(false);
  $("layerlist").hidden = true;
  $("panel").classList.remove("open");
};
canvas.onpointerup = canvas.onpointercancel = () => (drag = null);
canvas.onpointermove = (e) => {
  if (!drag) return;
  const dx = e.clientX - drag[0],
    dy = e.clientY - drag[1];
  drag[0] = e.clientX;
  drag[1] = e.clientY;
  if (drag[2] === 2) {
    theta -= dx * 0.006;
    pitch = Math.min(1.19, Math.max(0.01, pitch + dy * 0.004));
    return;
  }
  const k = 3000 / width / zoom;
  tx = Math.min(
    2200,
    Math.max(
      -2200,
      tx - k * (dx * Math.cos(angle) + (dy * Math.sin(angle)) / Math.cos(tilt)),
    ),
  );
  tz = Math.min(
    1700,
    Math.max(
      -1700,
      tz -
        k * (-dx * Math.sin(angle) + (dy * Math.cos(angle)) / Math.cos(tilt)),
    ),
  );
};
select(route);
setPlay(playing);
const timer = new T.Timer();
timer.connect(document);
let prev = -1;
function render(now) {
  timer.update(now);
  const dt = Math.min(0.09, timer.getDelta()),
    smooth = 1 - Math.exp(-dt * 5.6);
  if (playing) {
    elapsed += dt;
    minute = (minute + (dt * rate) / 15) % route.times.at(-1);
  }
  if (Math.abs(prev - minute) > 0.014) {
    update();
    prev = minute;
  }
  for (const r of routes) {
    if (!r.group.visible) continue;
    const m =
        r === route ? minute : (minute + (r.bus ? 3.2 : 1.55)) % r.times.at(-1),
      p = point(r, m);
    r.obj.position.set(p.x, 17, p.z);
    r.obj.rotation.y = p.rot;
    r.shine.position.copy(r.obj.position);
    r.shine.scale.setScalar(131 + 18 * Math.sin(elapsed * 3));
    r.marker.pos = [p.x, 39, p.z];
    if (r === route && follow) {
      tx = p.x;
      tz = p.z;
    }
    if (r === route && !follow && !overview && !drag && !manual && playing) {
      const dx = p.x - tx,
        dz = p.z - tz;
      if (
        Math.abs(dx) > (mobile() ? 290 : 540) / scale ||
        Math.abs(dz) > (mobile() ? 360 : 550) / scale
      ) {
        tx += (p.x - tx) * dt * 0.65;
        tz += (p.z - tz) * dt * 0.65;
      }
    }
    r.drops.forEach((s, j) => {
      const a = point(r, ((elapsed * 0.017 + j / 13) % 1) * r.times.at(-1));
      s.position.set(a.x, 14, a.z);
    });
  }
  world.step(elapsed);
  reveal = Math.min(1, reveal + dt * 0.62);
  dusk += ((nightMode ? 1 : 0) - dusk) * smooth;
  world.lighting(dusk, reveal);
  profile += (($("profile").ariaPressed === "true" ? 1 : 0) - profile) * smooth;
  for (const r of routes) {
    r.profile.visible = profile > 0.005;
    r.profile.scale.y = profile;
  }
  const idx = point(route, minute).i;
  rings.forEach((ring, j) => {
    let f = (elapsed * 0.48 + j * 0.5) % 1;
    ring.visible = !overview;
    ring.material.color.set(route.color);
    ring.position.set(route.pts[idx][0], 9, route.pts[idx][1]);
    ring.scale.setScalar(22 + f * 87);
    ring.material.opacity = (1 - f) * 0.82;
  });
  if (mode === "orbit" && playing) theta += dt * 0.15;
  if (mode === "ride") {
    const target = point(route, minute).rot - Math.PI / 2 + 0.38;
    theta =
      angle + Math.atan2(Math.sin(target - angle), Math.cos(target - angle));
  }
  x += (tx - x) * smooth;
  z += (tz - z) * smooth;
  angle +=
    Math.atan2(Math.sin(theta - angle), Math.cos(theta - angle)) * smooth;
  tilt += (pitch - tilt) * smooth;
  zoom += (scale - zoom) * smooth;
  const dist =
    (mobile() ? 1450 : 2610) / zoom / Math.min(2.35, camera.aspect) / 0.7677;
  camera.position.set(
    x + dist * Math.sin(tilt) * Math.sin(angle),
    dist * Math.cos(tilt),
    z + dist * Math.sin(tilt) * Math.cos(angle),
  );
  camera.lookAt(x, 0, z);
  camera.setViewOffset(
    width,
    height,
    mobile() ? 0 : -Math.max(width * 0.112, 149),
    0,
    width,
    height,
  );
  scene.fog.density = 0.32 / dist;
  renderer.render(scene, camera);
  $("dimension").textContent = pitch > 0.1 ? "3D" : "2D";
  for (const l of labels) {
    const v = new T.Vector3(...l.pos).project(camera),
      a = ((v.x + 1) * width) / 2,
      b = ((1 - v.y) * height) / 2;
    let visible =
      l.visible !== false &&
      v.z < 1 &&
      v.z > -1 &&
      a > 0 &&
      a < width &&
      b > 0 &&
      b < height;
    if (l.css === "marker" && (a < 0 || a > width || b < 0 || b > height))
      visible = false;
    if (l.css !== "marker" && !$("names").checked) visible = false;
    if (l.css === "station" && b < 105 && a > width - 200) visible = false;
    if (l.css === "district" && (zoom > 1.6 || b < 78 || profile > 0.1))
      visible = false;
    if (
      l.css !== "marker" &&
      (a < 56 ||
        a > width - 68 ||
        (!mobile() &&
          a < (width <= 1130 ? 382 : Math.min(465, width * 0.24 + 85))) ||
        b < 21 ||
        b > height - 95)
    )
      visible = false;
    if (
      l.css === "station" &&
      mobile() &&
      zoom < 1.6 &&
      !l.node.textContent.startsWith($("next").textContent)
    )
      visible = false;
    l.node.hidden = !visible;
    if (visible)
      l.node.style.transform =
        "translate(" +
        a +
        "px," +
        b +
        "px) translate(-50%," +
        (l.css === "station"
          ? "18px"
          : l.css === "marker"
            ? "calc(-100% - 23px)"
            : "-50%") +
        ")";
  }
  if (!$("loading").hidden) $("loading").hidden = true;
  if (!mobile() || $("panel").classList.contains("open")) {
    separation +=
      (($("split").ariaPressed === "true" ? 1 : 0) - separation) *
      (1 - Math.exp(-dt * 4.2));
    route.mini.userData.spread(separation);
    view.rotation.y = spin + 0.13 * Math.sin(elapsed * 0.42);
    mini.render(view, miniCam);
  }
}
renderer.setAnimationLoop(render);
