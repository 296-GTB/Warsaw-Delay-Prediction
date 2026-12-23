import { xy } from "./atlas/geo.js";
export const styles = {
  tram: ["Tram", "#e43c25", "tram-front"],
  bus: ["Bus", "#037e88", "bus-front"],
  rail: ["Rail", "#824ad1", "train-front"],
  metro: ["Metro", "#225cd6", "train-front"],
};
export const decode = (p) => [...xy(p[0] / 1e6, p[1] / 1e6), p[2]];
export function sample(path, d) {
  let a = 0,
    b = path.length - 1;
  while (b - a > 1) {
    let j = (a + b) >> 1;
    if (path[j][2] > d) b = j;
    else a = j;
  }
  const [x, y, t] = path[a],
    [u, v, k] = path[b],
    f = (d - t) / Math.max(1, k - t);
  return [x + (u - x) * f, y + (v - y) * f];
}
export function journey(line, v) {
  const path = v.path
      .filter((p, i) => !i || p[2] > v.path[i - 1][2])
      .map(decode),
    s = v.stops,
    start = s[0][2];
  const times = s.map((a) => (a[2] - start) / 60);
  const delays = s.map((a, i) =>
    Math.round(
      9 +
        126 *
          (0.5 + 0.5 * Math.sin(i * 0.65 + line.no.charCodeAt(0))) *
          (0.4 + 0.6 * Math.sin((i / s.length) * Math.PI)),
    ),
  );
  return {
    ...line,
    path,
    s,
    times,
    delays,
    start: start / 60,
    names: s.map((a) => a[0]),
    from: s[0][0],
    end: s.at(-1)[0],
    color: styles[line.mode][1],
    pts: s.map((a) => sample(path, a[4])),
  };
}
export function locate(r, t) {
  const i = Math.max(
    1,
    r.times.findIndex((m) => m >= Math.min(t, r.times.at(-1))),
  );
  const a = r.s[i - 1],
    b = r.s[i],
    depart = (a[3] - r.s[0][2]) / 60;
  const dt = Math.max(0.001, r.times[i] - depart);
  const f = Math.min(1, Math.max(0, (t - depart) / dt)),
    e = Math.min(0.18, 0.1 / dt);
  const blend =
    f < e
      ? (f * f) / (2 * e)
      : f > 1 - e
        ? 1 - e - (1 - f) ** 2 / (2 * e)
        : f - e * 0.5;
  const d = a[4] + ((b[4] - a[4]) * blend) / (1 - e);
  const speed =
    ((((b[4] - a[4]) * 0.06) / dt) * Math.min(1, f / e, (1 - f) / e)) / (1 - e);
  const [x, y] = sample(r.path, d),
    [u, v] = sample(r.path, d + 7),
    [l, m] = sample(r.path, d - 7);
  return { x, y, d, i, speed, yaw: (Math.atan2(u - l, v - m) * 180) / Math.PI };
}
