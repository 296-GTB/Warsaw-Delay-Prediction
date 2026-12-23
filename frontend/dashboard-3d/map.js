import * as T from "three";
import { elev } from "./atlas/terrain.js";
import { xy, ll } from "./atlas/geo.js";
import { decode, sample } from "./rides.js";
const $ = (id) => document.getElementById(id);
function bounds(pts) {
  let x = Infinity,
    y = Infinity,
    u = -Infinity,
    v = -Infinity;
  for (const [a, b] of pts) {
    x = Math.min(x, a);
    y = Math.min(y, b);
    u = Math.max(u, a);
    v = Math.max(v, b);
  }
  return { pts, x, y, u, v };
}
export function fit(paths, w) {
  const bb = bounds(
    paths.flatMap((p) => [
      [p.x, p.y],
      [p.u, p.v],
    ]),
  );
  const ratio = w.el.clientWidth / w.el.clientHeight;
  return {
    x: (bb.x + bb.u) / 2,
    y: (bb.y + bb.v) / 2,
    z: 0,
    r: Math.min(
      250000,
      Math.max(((bb.u - bb.x) / ratio) * 2.35, (bb.v - bb.y) * 1.69, 700),
    ),
    yaw: 0,
    tilt: 0,
  };
}
export async function transitMap(w, lines, onpick) {
  const [zones, meta, stops] = await Promise.all(
    ["zones.geojson", "transit.json", "transit-stops.geojson"].map((file) =>
      fetch("./data/" + file).then((r) => r.json()),
    ),
  );
  const border = zones.features.map((f) => ({
    zone: String(f.properties.zone),
    paths: f.geometry.coordinates.flatMap((poly) =>
      poly.map((a) => bounds(a.map((p) => xy(...p)))),
    ),
  }));
  const stations = stops.features.map((f) => ({
    ...f.properties,
    p: xy(...f.geometry.coordinates),
  }));
  const towns = meta.municipalities.map((m) => [m.name, ...xy(...m.point)]);
  const traces = [],
    used = new Set();
  for (const l of lines)
    for (const v of l.variants) {
      const p = v.path,
        key =
          l.no +
          ":" +
          p.length +
          ":" +
          p[0] +
          ":" +
          p.at(-1) +
          ":" +
          p[p.length >> 1];
      if (used.has(key)) continue;
      used.add(key);
      const b = bounds(p.map(decode));
      b.mode = l.mode;
      b.no = l.no;
      b.simple = b.pts.filter(
        (a, i) => !i || i === p.length - 1 || i % 4 === 0,
      );
      traces.push(b);
    }
  const layer = $("routes"),
    c = layer.getContext("2d");
  const matrix = new T.Matrix4(),
    hits = [];
  const state = {
    network: false,
    filter: "all",
    zones: false,
    profile: false,
    labels: true,
    region: "all",
  };
  let cacheKey, cacheLines;
  const modeColors = {
    bus: "#53cfff",
    tram: "#ff5539",
    metro: "#ffe95e",
    rail: "#d2a4ff",
  };
  const all = border.flatMap((a) => a.paths);
  function frame(region) {
    const paths =
      region === "1" || region === "2"
        ? border.find((p) => p.zone === region).paths
        : all;
    const dest = fit(paths, w);
    if (w.el.clientWidth <= 790) dest.r = Math.min(250000, dest.r * 1.22);
    return dest;
  }
  function draw(route, pose, model, elapsed) {
    const width = w.el.clientWidth,
      height = w.el.clientHeight,
      pr = Math.min(devicePixelRatio, 2);
    if (
      layer.width !== Math.round(width * pr) ||
      layer.height !== Math.round(height * pr)
    ) {
      layer.width = Math.round(width * pr);
      layer.height = Math.round(height * pr);
      c.setTransform(pr, 0, 0, pr, 0, 0);
    }
    const { x, y, r } = w.view;
    const key = [
      width,
      height,
      pr,
      x,
      y,
      r,
      w.view.z,
      w.view.yaw,
      w.view.tilt,
      state.labels,
      state.region,
      document.body.className,
    ].join("/");
    if (state.network && cacheKey === key && cacheLines === state.visibleLines)
      return;
    cacheKey = state.network ? key : null;
    cacheLines = state.visibleLines;
    const mat = matrix.multiplyMatrices(
      w.cam.projectionMatrix,
      w.cam.matrixWorldInverse,
    ).elements;
    function screen(x, y, z = 0) {
      const d = x * mat[3] + y * mat[7] + z * mat[11] + mat[15];
      if (d < 0.1) return null;
      return [
        ((1 + (x * mat[0] + y * mat[4] + z * mat[8] + mat[12]) / d) * width) /
          2,
        ((1 - (x * mat[1] + y * mat[5] + z * mat[9] + mat[13]) / d) * height) /
          2,
      ];
    }
    const project = (x, y, h = 1) => screen(x, y, elev(x, y) + h);
    const visible = (b) =>
      b.x < x + 4 * r && b.u > x - 4 * r && b.y < y + 4 * r && b.v > y - 4 * r;
    function path(pts, coarse = false) {
      let pen = false;
      for (const [x, y] of pts) {
        let pt = coarse ? screen(x, y) : project(x, y);
        if (!pt) {
          pen = false;
          continue;
        }
        if (pen) c.lineTo(...pt);
        else c.moveTo(...pt);
        pen = true;
      }
    }
    function dot(p, radius, fill, edge = "#fff", weight = 1.6) {
      c.beginPath();
      c.arc(...p, radius, 0, Math.PI * 2);
      c.fillStyle = fill;
      c.fill();
      c.strokeStyle = edge;
      c.lineWidth = weight;
      c.stroke();
    }

    c.clearRect(0, 0, width, height);
    hits.length = 0;
    c.lineJoin = c.lineCap = "round";
    if (state.zones || state.network) {
      for (const z of border) {
        const color = z.zone === "1" ? "#04be9e" : "#ffb541";
        c.beginPath();
        for (const b of z.paths) if (visible(b)) path(b.pts, r > 10000);
        c.fillStyle = color + (state.region === z.zone ? "3a" : "16");
        c.fill("evenodd");
        c.strokeStyle = color;
        c.lineWidth = 2;
        c.stroke();
      }
    }
    if (state.network) {
      for (const mode of ["bus", "rail", "tram", "metro"]) {
        if (state.filter !== "all" && mode !== state.filter) continue;
        c.beginPath();
        for (const b of traces)
          if (b.mode === mode && state.visibleLines.has(b.no) && visible(b))
            path(r > 30000 ? b.simple : b.pts, r > 11000);
        c.lineWidth =
          (mode === "bus" ? 1.1 : mode === "metro" ? 3.3 : 2.2) *
          (r < 8000 ? 1.7 : 1);
        c.strokeStyle = modeColors[mode] + (mode === "bus" ? "b0" : "ec");
        c.stroke();
      }
      if (r < 12500)
        for (const st of stations) {
          if (
            !st.lines.split(",").some((id) => state.visibleLines.has(id)) ||
            (state.region !== "all" && !st.zone.includes(state.region))
          )
            continue;
          const pt = project(...st.p);
          if (!pt || pt[0] < 0 || pt[1] < 0 || pt[0] > width || pt[1] > height)
            continue;
          dot(pt, r < 3000 ? 4 : 2.4, modeColors[st.mode]);
          hits.push([pt, st]);
        }
      if (state.filter === "all" || state.filter === "rail")
        for (const line of lines) {
          if (
            line.mode !== "rail" ||
            line.agency === "WTP" ||
            !state.visibleLines.has(line.no)
          )
            continue;
          const v = line.variants[0],
            pts = v.path.map(decode);
          if (r < 12500)
            for (const s of v.stops) {
              const pt = project(...sample(pts, s[4]));
              if (pt) {
                dot(pt, 3, modeColors.rail);
                hits.push([pt, { name: s[0], lines: line.no }]);
              }
            }
        }
      for (const z of border) {
        c.beginPath();
        for (const b of z.paths) if (visible(b)) path(b.pts, r > 10000);
        c.strokeStyle = z.zone === "1" ? "#04eacaaa" : "#ffb541aa";
        c.lineWidth = 1.4;
        c.stroke();
      }
      if (state.labels && r > 4800) {
        c.font = '600 12px "Inter Variable"';
        c.textAlign = "center";
        c.lineWidth = 3;
        c.strokeStyle = "#111b28ad";
        c.fillStyle = "#fff";
        let occupied = [];
        for (const [name, a, b] of towns) {
          const p = project(a, b);
          if (
            !p ||
            occupied.some(
              ([x, y]) => Math.abs(p[0] - x) < 102 && Math.abs(p[1] - y) < 28,
            )
          )
            continue;
          occupied.push(p);
          c.strokeText(name, ...p);
          c.fillText(name, ...p);
        }
      }
    }
    if (!state.network) {
      if (state.profile) {
        for (let i = 1; i < route.pts.length; i++) {
          const a = route.pts[i - 1],
            b = route.pts[i],
            u = project(...a),
            v = project(...b),
            U = project(...a, route.delays[i - 1]),
            V = project(...b, route.delays[i]);
          if (!u || !v || !U || !V) continue;
          const gradient = c.createLinearGradient(...u, ...U);
          gradient.addColorStop(0, route.color + "0a");
          gradient.addColorStop(1, route.color + "a1");
          c.beginPath();
          c.moveTo(...u);
          c.lineTo(...v);
          c.lineTo(...V);
          c.lineTo(...U);
          c.closePath();
          c.fillStyle = gradient;
          c.fill();
          c.strokeStyle = route.color + "aa";
          c.lineWidth = 1;
          c.stroke();
        }
      }
      c.beginPath();
      path(route.path);
      const thick = r < 210 ? 2 : 5;
      c.strokeStyle = "#fff9";
      c.lineWidth = thick + 2.7;
      c.stroke();
      c.strokeStyle = route.color;
      c.lineWidth = thick;
      c.stroke();
      {
        const occupied = [];
        const active = project(pose.x, pose.y, model.scale * 3.1);
        if (active) occupied.push([active[0], active[1] - 28, 82]);
        for (const [i, p] of route.pts.entries()) {
          if (Math.hypot(p[0] - w.view.x, p[1] - w.view.y) > r * 3) continue;
          const pt = project(...p);
          if (!pt) continue;
          const [x, y] = pt;
          if (x < 0 || x > width || y < 0 || y > height) continue;
          if (i === pose.i) {
            const wave = (elapsed * 0.53) % 1;
            dot(pt, 10 + 19 * wave, route.color + "17", route.color + "78", 2);
          }
          dot(pt, r > 9500 ? 3 : 6, "#fff", route.color, 2.4);
          hits.push([pt, i]);
        }
        const ids = route.pts
          .map((_, i) => i)
          .sort((a, b) => Math.abs(a - pose.i) - Math.abs(b - pose.i));
        for (const i of ids) {
          const label = route.labels[i],
            pt = project(...route.pts[i]);
          if (
            !pt ||
            Math.hypot(route.pts[i][0] - w.view.x, route.pts[i][1] - w.view.y) >
              r * 3
          ) {
            label.hidden = true;
            continue;
          }
          const [x, y] = pt,
            half = 16 + route.names[i].length * 3.5;
          const show =
            state.labels &&
            x > half + (width > 790 ? 345 : 0) &&
            x < width - 58 - half &&
            y > 65 &&
            y < height - 73 &&
            !occupied.some(
              ([a, b, h]) =>
                Math.abs(a - x) < half + h && Math.abs(b - y - 27) < 48,
            );
          label.hidden = !show;
          if (show) {
            label.style.transform =
              "translate(" + x + "px," + (y + 15) + "px) translateX(-50%)";
            occupied.push([x, y + 27, half]);
          }
        }
        if (active && r < 8500) {
          c.save();
          c.globalCompositeOperation = "destination-out";
          for (const { segment, length } of model.root.userData.sections) {
            const [a, b, h] = segment.position.toArray(),
              u = screen(a, b, h + model.scale * 1.6);
            if (!u) continue;
            const scale = (height / (r * 0.768)) * model.scale;
            dot(u, Math.min(180, Math.max(3, scale * length * 0.43)), "#fff");
          }
          c.restore();
        }
      }
    }
    const p = project(pose.x, pose.y, model.scale * 3.65);
    const mark = $("pin");
    mark.hidden =
      state.network ||
      Math.hypot(pose.x - x, pose.y - y) > r * 3 ||
      !p ||
      p[0] < 0 ||
      p[1] < 67 ||
      p[0] > width ||
      p[1] > height;
    if (!mark.hidden)
      mark.style.transform =
        "translate(" +
        p[0] +
        "px," +
        p[1] +
        "px) translate(-50%,calc(-100% - 23px))";
    const [lon, lat] = ll(w.view.x, w.view.y);
    $("coords").textContent = lat.toFixed(3) + "° N  " + lon.toFixed(3) + "° E";
  }
  w.onpick = (_, x, y) => {
    const rect = w.el.getBoundingClientRect();
    let closest,
      dist = 13;
    for (const [p, st] of hits) {
      const d = Math.hypot(x - rect.left - p[0], y - rect.top - p[1]);
      if (d < dist) {
        dist = d;
        closest = st;
      }
    }
    if (closest !== undefined) onpick(closest);
  };
  return { draw, frame, state, modeColors, meta };
}
