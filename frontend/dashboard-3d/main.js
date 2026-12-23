import "./style.css";
import * as T from "three";
import { World } from "./atlas/world.js";
import { terrain, elev } from "./atlas/terrain.js";
import { compressed } from "./atlas/geo.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { transitMap, fit } from "./map.js";
import { styles, sample, journey, locate } from "./rides.js";

import { vehicle, dispose, fleet } from "./rolling.js";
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
  TrainFront,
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
      TrainFront,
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
function time(n) {
  return [Math.floor(n / 60) % 24, Math.floor(n % 60)]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
const icon = (name) => '<i data-lucide="' + name + '"></i>';
const badge = (r) => icon(styles[r.mode][2]) + r.no;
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
let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches,
  minute = 0,
  start = 0,
  rate = 1,
  route,
  pose,
  model,
  spin = 0,
  grab = null,
  elapsed = 0,
  follow = false,
  dusk = 0,
  variant = 0,
  last = "",
  modelIndex = 0;
const mobile = () => window.innerWidth <= 790;
const escapeText = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const clean = (s) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("ł", "l");
const linesPromise = compressed("./journeys.json.gz");
await terrain();
const world = new World($("world"));
world.hour = 15.65;
world.date = new Date(2026, 5, 21);
world.sun();
const scene = world.scene;
const lines = (await linesPromise).sort((a, b) =>
  a.no.localeCompare(b.no, "pl", { numeric: true }),
);
const map = await transitMap(world, lines, (st) => {
  if (typeof st === "number") stopFocus(st);
  else {
    $("query").value = st.name;
    list(st.lines.split(","));
  }
});
const state = map.state;
for (const line of lines) {
  line.search = clean(
    [
      line.no,
      line.agency,
      ...new Set(line.variants.flatMap((v) => v.stops.map((s) => s[0]))),
    ].join(" "),
  );
  line.zones = new Set(
    line.variants.flatMap((v) => v.stops.flatMap((s) => s[1].split("+"))),
  );
}
const view = new T.Scene(),
  miniCam = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 500),
  mini = new T.WebGLRenderer({ antialias: true, alpha: true });
mini.setPixelRatio(Math.min(2, devicePixelRatio));
$("train").append(mini.domElement);
const env = new T.PMREMGenerator(mini);
const room = new RoomEnvironment();
view.environment = env.fromScene(room, 0.04).texture;
room.dispose();
env.dispose();
view.environmentIntensity = 0.58;
mini.toneMapping = T.ACESFilmicToneMapping;
mini.toneMappingExposure = 0.88;
function lights(target) {
  const light = new T.DirectionalLight(0xfff3e5, 2.1);
  light.position.set(6, 11, 8);
  const rim = new T.DirectionalLight(0xddeeff, 1.9);
  rim.position.set(-5, 5, -4);
  target.add(new T.HemisphereLight(0xfffafe, 0x8490ab, 1.4), light, rim);
}
lights(view);
lights(scene);
// Soft contact shadow for the rotating studio model. Do not bake it into exports.
const shadowCanvas = document.createElement("canvas");
shadowCanvas.width = 1024;
shadowCanvas.height = 128;
const shadowCtx = shadowCanvas.getContext("2d");
shadowCtx.filter = "blur(11px)";
shadowCtx.fillStyle = "#101e2b";
shadowCtx.fillRect(40, 34, 944, 60);
const shadow = new T.Mesh(
  new T.PlaneGeometry(1, 1),
  new T.MeshBasicMaterial({
    map: new T.CanvasTexture(shadowCanvas),
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  }),
);
shadow.rotation.x = -Math.PI / 2;
view.add(shadow);
miniCam.position.set(61, 20, 78);
miniCam.lookAt(0, 1.8, 0);
let tiltMini = 12,
  desiredTilt = 12,
  zoomMini = 1,
  aimZoom = 1,
  cab = 0,
  aimCab = 0,
  aimSpin = 0;
function poseMini(name) {
  const span = model.mini.userData.span;
  aimZoom = name === "cab" ? Math.max(1.58, span / 7.9) : 1;
  aimCab = name === "cab" ? span * 0.5 - 1.6 : 0;
  desiredTilt =
    name === "roof" ? 82 : name === "side" ? 2 : name === "cab" ? 7 : 12;
  aimSpin = name === "cab" ? -0.42 : name === "reset" ? 0 : 0.664;
  for (const button of $("viewOptions").children)
    button.classList.toggle(
      "on",
      button.dataset.pose === name && name !== "reset",
    );
}
for (const button of $("viewOptions").children)
  if (button.dataset.pose) button.onclick = () => poseMini(button.dataset.pose);
$("exportModel").onclick = async () => {
  const button = $("exportModel");
  button.disabled = true;
  button.textContent = "Saving…";
  const root = vehicle(route.mode, modelIndex, route.no, route.end, true);
  root.name = fleet[route.mode][modelIndex][0];
  root.userData.sections.forEach(
    ({ segment }, i) => (segment.name = "Section " + (i + 1)),
  );
  root.userData = {};
  try {
    const { GLTFExporter } =
      await import("three/addons/exporters/GLTFExporter.js");
    const data = await new GLTFExporter().parseAsync(root, { binary: true });
    const url = URL.createObjectURL(
      new Blob([data], { type: "model/gltf-binary" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = root.name + ".glb";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) {
    console.error(e);
    show("Export failed", "<p>Unable to export this model. Please retry.</p>");
  } finally {
    dispose(root);
    button.disabled = false;
    button.textContent = "Save GLB";
  }
};
$("train").onwheel = (e) => {
  if (document.body.classList.contains("inspecting")) {
    e.preventDefault();
    aimZoom = Math.min(
      14,
      Math.max(0.78, aimZoom * Math.exp(-e.deltaY * 0.0018)),
    );
  }
};
function sizeMini() {
  const w = $("train").clientWidth,
    h = $("train").clientHeight;
  if (!w || !h || !model) return;
  mini.setSize(w, h);
  const half = Math.max(
    model.mini.userData.span * 0.57 + 1.1,
    ((document.body.classList.contains("inspecting") ? 5 : 3.14) * w) / h,
  );
  miniCam.left = -half;
  miniCam.right = half;
  miniCam.top = (half * h) / w;
  miniCam.bottom = -miniCam.top;
  miniCam.updateProjectionMatrix();
}
window.onresize = () => {
  sizeMini();
  if (route) {
    chart();
    update(true);
  }
};
function setModel(i) {
  if (model) {
    dispose(model.root);
    dispose(model.mini);
  }
  modelIndex = i;
  const make = (detail) => vehicle(route.mode, i, route.no, route.end, detail);
  model = { root: make(false), mini: make(true), scale: 1 };
  scene.add(model.root);
  view.add(model.mini);
  const [type, id] = fleet[route.mode][i];
  $("vname").textContent = type + " · " + id;
  $("vehicleType").textContent =
    "Change model  " + (i + 1) + "/" + fleet[route.mode].length;
  $("vehicleType").hidden = fleet[route.mode].length < 2;
  poseMini("reset");
  sizeMini();
}
$("vehicleType").onclick = () =>
  setModel((modelIndex + 1) % fleet[route.mode].length);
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
  if (!open) {
    separation = 0;
    poseMini("reset");
  }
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
  grab = [e.clientX, e.clientY];
  $("train").setPointerCapture(e.pointerId);
};
$("train").onpointermove = (e) => {
  if (grab !== null) {
    aimSpin += (e.clientX - grab[0]) * 0.009;
    desiredTilt = Math.min(
      87,
      Math.max(-20, desiredTilt + (e.clientY - grab[1]) * 0.32),
    );
    grab = [e.clientX, e.clientY];
  }
};
$("train").onpointerup = $("train").onpointercancel = () => (grab = null);
new ResizeObserver(sizeMini).observe($("train"));

function chart() {
  $("ticks").replaceChildren(
    ...route.times.map((t, i) => {
      const b = document.createElement("button");
      b.dataset.index = i;
      b.style.left = (100 * t) / route.times.at(-1) + "%";
      b.title = route.names[i] + " · " + time(start + t);
      b.textContent = route.names[i]
        .replace("Pl. Starynkiewicza", "Starynkiewicza")
        .replace("Muzeum Narodowe", "Muzeum")
        .replace("Most Poniatowskiego", "Poniatowski")
        .replace("Rondo Waszyngtona", "Waszyngtona")
        .replace("Metro Świętokrzyska", "Świętokrzyska");
      const span = document.createElement("span");
      span.textContent = b.textContent;
      b.replaceChildren(span);
      b.onclick = () => {
        minute = t;
        setPlay(false);
        update(true);
        stopFocus(i);
      };
      return b;
    }),
  );

  const count = mobile()
    ? 2
    : Math.min(7, Math.max(2, Math.floor($("ruler").clientWidth / 146)));
  const ticks = [...$("ticks").children];
  let prev = -Infinity;
  ticks.forEach((b, i) => {
    const f = route.times[i] / route.times.at(-1);
    if (
      i !== ticks.length - 1 &&
      (f - prev < (prev === 0 ? 1.17 : 0.91) / count || 1 - f < 1.17 / count)
    )
      b.hidden = true;
    else prev = f;
  });
  const points = route.delays.map((v, i) => [
    (route.times[i] * 280) / route.times.at(-1),
    66 - v * 0.24,
  ]);
  let d = "M" + points[0].join(",");
  for (let i = 1; i < points.length; i++) {
    let [a, b] = points[i - 1],
      [x, y] = points[i];
    d +=
      " C" +
      (a + (x - a) * 0.4) +
      " " +
      b +
      " " +
      (x - (x - a) * 0.4) +
      " " +
      y +
      " " +
      x +
      " " +
      y;
  }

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
    p = locate(r, minute),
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
  $("speed").textContent = Math.round(p.speed) + " km/h";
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
          escapeText(n) +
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
            escapeText(n) +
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
    "Journey timetable",
    '<div class="row">Stop <span>Scheduled / ETA / Delay</span></div>' +
      route.names
        .map(
          (n, i) =>
            '<button class="row">' +
            escapeText(n) +
            '<time style="margin-left:auto">' +
            time(start + route.times[i]) +
            " → " +
            time(start + route.times[i] + route.delays[i] / 60) +
            "</time><span>" +
            fmt(route.delays[i]) +
            "</span></button>",
        )
        .join("") +
      "<p>Simulated delays. Times rounded down to the minute. Select a stop to locate it on the map.</p>",
  );
  $("content")
    .querySelectorAll("button")
    .forEach((b, i) => (b.onclick = () => stopFocus(i)));
};
$("expand").onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else
    await document.documentElement
      .requestFullscreen()
      .catch(() => document.body.classList.toggle("full"));
};
$("scrub").oninput = (e) => {
  minute = (+e.target.value / 1000) * route.times.at(-1);
  update();
  if (!state.network) {
    pose = locate(route, minute);
    world.flight = null;
    world.set({ x: pose.x, y: pose.y });
  }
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
function list(ids) {
  const query = clean($("query").value.trim());
  const found = lines.filter(
    (l) =>
      (!ids || ids.includes(l.no)) &&
      (state.filter === "all" || l.mode === state.filter) &&
      (state.region === "all" || l.zones.has(state.region)) &&
      (!query || l.search.includes(query)),
  );
  found.sort(
    (a, b) =>
      Number(b.no.toLowerCase() === query) -
      Number(a.no.toLowerCase() === query),
  );
  world.dirty = true;
  state.visibleLines = new Set(found.map((l) => l.no));
  const platforms = new Set();
  for (const l of found)
    if (l.agency === "WTP")
      for (const v of l.variants)
        for (const s of v.stops)
          if (state.region === "all" || s[1].includes(state.region))
            platforms.add(s[5]);
  $("coverage").textContent =
    found.length +
    (found.length === 1 ? " line · " : " lines · ") +
    (platforms.size
      ? platforms.size.toLocaleString("en-US") + " WTP platforms"
      : found.length
        ? "Regional rail"
        : "Adjust filters");
  $("results").replaceChildren(
    ...found.map((l) => {
      const button = document.createElement("button"),
        v = l.variants[0],
        end = v.stops.at(-1)[0];
      button.innerHTML =
        '<span class="badge" style="background:' +
        styles[l.mode][1] +
        '">' +
        badge(l) +
        "</span><span>" +
        escapeText(end) +
        "<small>" +
        escapeText(v.stops[0][0]) +
        " · " +
        l.agency +
        "</small></span>";
      button.onclick = () => {
        let j = l.variants.findIndex((v) =>
          v.stops.some(
            (s) =>
              clean(s[0]).includes(query) &&
              (state.region === "all" || s[1].includes(state.region)),
          ),
        );
        if (j === -1 && state.region !== "all")
          j = l.variants.findIndex((v) =>
            v.stops.some((s) => s[1].includes(state.region)),
          );
        select(l, Math.max(0, j), query);
      };
      return button;
    }),
  );
  icons();
  if (!found.length)
    $("results").textContent = "No matching lines. Try another mode or zone.";
  $("results").scrollTop = 0;
}
function network(on) {
  state.network = on;
  world.networkOpen = on;
  world.resize();
  world.flags.photo = !on && $("photo").checked;
  world.set({});
  document.body.classList.toggle("networking", on);
  $("panel").classList.remove("open");
  $("network").hidden = !on;
  $("explore").classList.toggle("selected", !on);
  $("fleet").classList.toggle("selected", on);
  if (on) {
    setFollow(false);
    route.labels.forEach((b) => (b.hidden = true));
    list();
    world.fly(map.frame(state.region));
  } else home();
}
$("netClose").onclick = $("explore").onclick = () => network(false);
$("fleet").onclick = document.querySelector(".line").onclick = () =>
  network(true);
$("query").oninput = () => list();
for (const b of $("regions").children) {
  b.classList.toggle("on", b.dataset.zone === "all");
  b.onclick = () => {
    state.region = b.dataset.zone;
    for (const a of $("regions").children) a.classList.toggle("on", a === b);
    world.fly(map.frame(state.region));
    list();
  };
}
for (const type of ["all", "tram", "bus", "metro", "rail"]) {
  const b = document.createElement("button");
  b.textContent = type === "all" ? "All" : styles[type][0];
  if (type !== "all") b.style.setProperty("--mode", map.modeColors[type]);
  b.classList.toggle("on", type === "all");
  b.onclick = () => {
    state.filter = type;
    for (const a of $("modes").children) a.classList.toggle("on", a === b);
    list();
  };
  $("modes").append(b);
}
function select(l, j = 0, query = "") {
  const v = l.variants[j];
  variant = j;
  route = journey(l, v);
  start = route.start || 17 * 60;
  const at = query
    ? route.names.findIndex((n) => clean(n).includes(query))
    : -1;
  minute =
    at >= 0 ? Math.max(0, route.times[at] - 0.45) : route.times.at(-1) * 0.43;
  pose = locate(route, minute);
  route.marker = { node: $("pin") };
  $("pin").style.background = $("lineNo").style.background = route.color;
  $("pin").style.setProperty("--accent", route.color);
  $("lineNo").innerHTML = badge(route);
  $("mobile").innerHTML = badge(route) + " · Journey";
  $("origin").textContent = "From " + route.from;
  $("destination").textContent = route.end;
  $("destination").title = route.end;
  $("variants").textContent =
    l.variants.length + " variant" + (l.variants.length === 1 ? "" : "s");
  $("reverse").disabled = !l.variants.some((a) => a.direction !== v.direction);
  $("labels").replaceChildren($("pin"));
  route.labels = route.names.map((n, i) => {
    const b = document.createElement("button");
    b.className = "station";
    b.hidden = true;
    b.textContent = n;
    const delay = document.createElement("b");
    delay.textContent = fmt(route.delays[i]);
    delay.style.color = route.color;
    delay.hidden = !state.profile;
    b.append(delay);
    b.onclick = () => stopFocus(i);
    $("labels").append(b);
    return b;
  });
  setModel(l.agency === "KM" ? 1 : l.agency === "WKD" ? 2 : 0);
  $("modal").close();
  network(false);
  chart();
  update(true);
  icons();
}
$("variants").onclick = () => {
  show(
    "Line " + route.no + " · Variants",
    "<p>Choose a recorded stop pattern and sample departure.</p>" +
      route.variants
        .map(
          (v, i) =>
            '<button class="var ' +
            (i === variant ? "chosen" : "") +
            '"><span>' +
            escapeText(v.stops[0][0]) +
            " → " +
            escapeText(v.stops.at(-1)[0]) +
            "<small>" +
            v.stops.length +
            " stops · " +
            time(v.stops[0][2] / 60) +
            " · " +
            (v.stops.at(-1)[4] - v.stops[0][4]) / 1000 +
            " km</small></span></button>",
        )
        .join(""),
  );
  [...$("content").querySelectorAll("button")].forEach(
    (b, j) => (b.onclick = () => select(route, j)),
  );
};
$("reverse").onclick = () =>
  select(
    route,
    route.variants.findIndex(
      (v) => v.direction !== route.variants[variant].direction,
    ),
  );
function setFollow(v, type = "aerial") {
  follow = v;
  world.ride = null;
  world.orbit = false;
  for (const el of $("cams").children)
    el.classList.toggle("on", el.id === type);
  $("follow").innerHTML =
    icon(v ? "navigation" : "scan") +
    (v ? "Following vehicle" : "Follow vehicle");
  $("follow").classList.toggle("locked", v);
  icons();
}
function fly(dest, duration = 1100) {
  world.fly(dest, duration);
}
function home() {
  setFollow(false);
  if (state.network) fly(map.frame(state.region));
  else
    fly({
      x: pose.x,
      y: pose.y,
      z: 28,
      tilt: 60,
      yaw: 26,
      r: mobile() ? 1050 : 1400,
    });
}
function stopFocus(i) {
  setFollow(false);
  $("modal").close();
  $("panel").classList.remove("open");
  const [x, y] = route.pts[i];
  fly({ x, y, z: 5, r: 340, tilt: 58 });
}
function track(type) {
  setFollow(true, type);
  $("panel").classList.remove("open");
  const camera = () => ({
    x: pose.x,
    y: pose.y,
    z: type === "ride" ? 4 : 11,
    r:
      type === "ride"
        ? route.mode === "rail" || route.mode === "metro"
          ? 156
          : 76
        : type === "orbit"
          ? 265
          : 520,
    tilt: type === "ride" ? 70 : 62,
    yaw: type === "ride" ? pose.yaw + 26 : world.view.yaw,
  });
  fly(camera());
  world.ride = camera;
  world.orbit = type === "orbit";
}
$("whole").onclick = () => {
  setFollow(false);
  $("panel").classList.remove("open");
  const paths = route.path.map(([x, y]) => ({ x, u: x, y, v: y }));
  fly(fit(paths, world));
};
$("center").onclick = $("aerial").onclick = home;
$("ride").onclick = () => track("ride");
$("orbit").onclick = () => track("orbit");
$("pin").onclick = $("follow").onclick = () =>
  follow ? home() : track("aerial");
$("world").addEventListener("pointerdown", () => {
  setFollow(false);
  $("layerlist").hidden = true;
  $("panel").classList.remove("open");
});
$("world").addEventListener(
  "wheel",
  () => {
    if (follow) setFollow(false);
  },
  { passive: true },
);
$("dimension").onclick = () => {
  setFollow(false);
  fly(
    { tilt: world.view.tilt > 1 ? 0 : 60, yaw: world.view.tilt > 1 ? 0 : 26 },
    650,
  );
};
$("theme").onclick = () => {
  const night = document.body.classList.toggle("night");
  $("theme").innerHTML = icon(night ? "sun" : "moon");
  icons();
};
$("profile").onclick = () => {
  state.profile = !state.profile;
  $("profile").ariaPressed = String(state.profile);
  route.labels.forEach((b) => (b.lastChild.hidden = !state.profile));
  if (state.profile && world.view.tilt < 15) fly({ tilt: 53 });
};
$("mobile").onclick = () => $("panel").classList.toggle("open");
$("layers").onclick = () => ($("layerlist").hidden = !$("layerlist").hidden);
for (const [id, key] of Object.entries({
  build: "buildings",
  traffic: "traffic",
  photo: "photo",
  trees: "trees",
}))
  $(id).onchange = (e) => {
    world.flags[key] = e.target.checked;
    world.set({});
  };
$("online").onchange = (e) => {
  world.ground.online = e.target.checked;
  world.ground.update();
};
$("zone").onchange = (e) => (state.zones = e.target.checked);
$("names").onchange = (e) => {
  state.labels = e.target.checked;
  world.dirty = true;
};
$("plus").onclick = () => {
  setFollow(false);
  fly({ r: world.view.r * 0.63 }, 360);
};
$("minus").onclick = () => {
  setFollow(false);
  fly({ r: world.view.r * 1.6 }, 360);
};
$("credits").onclick =
  $("about").onclick =
  $("info").onclick =
    () =>
      show(
        "Warsaw region",
        `<p>${lines.length} lines · ${map.meta.stops.toLocaleString("en-US")} WTP platforms. ZTM timetable ${map.meta.feed.feed_start_date} – ${map.meta.feed.feed_end_date}. Vehicle positions, delays and assignments are simulated.</p>
<p>Metro travel times use a sample departure. Railway paths are approximated from tracks and stations. Regional services are clipped to the map. Fare zones are estimates. Check <a class="source" href="https://www.wtp.waw.pl/mapy-schematy/granice-stref-biletowych/">WTP</a> for ticket validity.</p>
<p><a class="source" href="https://www.ztm.waw.pl/pliki-do-pobrania/dane-rozkladowe/">ZTM Warszawa</a> · Metro Warszawskie · WKD · Koleje Mazowieckie</p>
<p><a class="source" href="https://www.geoportal.gov.pl/">GUGiK / PZGiK</a> · BDOT10k · PRG · Copernicus DEM GLO-30. Building heights are estimated from storeys.</p>`,
      );
function animate(dt, t) {
  const final = document.body.classList.contains("night") ? 1 : 0;
  if (dusk !== final) {
    dusk +=
      Math.sign(final - dusk) * Math.min(dt * 0.67, Math.abs(final - dusk));
    world.hour = 15.65 + dusk * 7;
    world.sun();
  }
  if (playing) {
    elapsed += dt;
    minute = (minute + (dt * rate) / 15) % route.times.at(-1);
  }
  pose = locate(route, minute);
  if (t - (animate.last || 0) > 100) {
    update();
    animate.last = t;
  }
  const r = world.view.r,
    root = model.root;
  root.visible = !state.network && r < 8500;
  model.scale = Math.max(
    1,
    Math.min(
      5.5,
      r / (route.mode === "rail" || route.mode === "metro" ? 1050 : 385),
    ),
  );
  if (root.visible) {
    for (const { segment, offset, length } of root.userData.sections) {
      const f = model.scale,
        d = pose.d + offset * f,
        half = length * f * 0.5;
      const [x, y] = sample(route.path, d),
        [a, b] = sample(route.path, d - half),
        [u, v] = sample(route.path, d + half);
      segment.position.set(x, y, elev(x, y) + 0.32);
      segment.rotation.set(Math.PI / 2, 0, Math.atan2(v - b, u - a), "ZXY");
      segment.scale.setScalar(f);
    }
  }
  if (!state.network && (!mobile() || $("panel").classList.contains("open"))) {
    separation +=
      (($("split").ariaPressed === "true" ? 1 : 0) - separation) *
      (1 - Math.exp(-dt * 5));
    model.mini.userData.spread(separation);
    const m = 1 - Math.exp(-dt * 9);
    zoomMini += (aimZoom - zoomMini) * m;
    cab += (aimCab - cab) * m;
    tiltMini += (desiredTilt - tiltMini) * m;
    spin += (aimSpin - spin) * m;
    model.mini.rotation.y =
      spin +
      (document.body.classList.contains("inspecting")
        ? 0
        : 0.085 * Math.sin(elapsed * 0.44));
    shadow.position.y = -0.05 - separation * 1.1;
    shadow.rotation.set(-Math.PI / 2, model.mini.rotation.y, 0, "YXZ");
    shadow.scale.set(model.mini.userData.span * 1.09, 5.5, 1);
    shadow.material.opacity =
      0.32 * (1 - separation) * Math.min(1, Math.max(0, tiltMini / 4));
    const tilt = (tiltMini * Math.PI) / 180;
    const p = new T.Vector3(cab, 1.72, 0).applyEuler(model.mini.rotation);
    miniCam.position
      .set(61 * Math.cos(tilt), 99 * Math.sin(tilt), 78 * Math.cos(tilt))
      .add(p);
    miniCam.lookAt(p);
    miniCam.zoom = zoomMini;
    miniCam.updateProjectionMatrix();
    mini.render(view, miniCam);
  }
}
world.animateTransit = animate;
world.drawTransit = () => {
  $("dimension").textContent = world.view.tilt > 1 ? "3D" : "2D";
  map.draw(route, pose, model, elapsed);
};
select(
  lines.find((l) => l.no === "9"),
  1,
  "centrum",
);
setPlay(playing);
$("loading").hidden = true;
