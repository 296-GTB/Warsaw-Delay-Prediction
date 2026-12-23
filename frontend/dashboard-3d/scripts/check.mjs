import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { journey, locate } from "../rides.js";

const lines = JSON.parse(gunzipSync(readFileSync("public/journeys.json.gz")));
const stops = JSON.parse(
  readFileSync("public/data/transit-stops.geojson"),
).features;
const platforms = new Map(stops.map(({ properties: p }) => [p.id, p.zone]));
const meta = JSON.parse(readFileSync("public/data/transit.json"));
assert.equal(new URL(meta.feed.feed_publisher_url).hostname, "ztm.waw.pl");
assert.ok(meta.feed.trips > 0 && meta.byAgency.KM > 0 && meta.byAgency.WKD > 0);
const wtp = lines.filter((l) => l.agency === "WTP");
const modes = ["tram", "bus", "metro", "rail"];
assert.deepEqual(
  modes.map((m) => wtp.filter((l) => l.mode === m).length),
  [28, 289, 2, 5],
);
assert.equal(new Set(lines.map((l) => l.no)).size, meta.routes);
assert.equal(lines.length, meta.routes);
const used = new Set();
let count = 0,
  samples = 0;
for (const line of lines) {
  assert.ok(line.variants.length);
  for (const v of line.variants) {
    const r = journey(line, v);
    assert.ok(
      r.path.length >= 2 && r.s.length >= 2 && r.times.at(-1) > 0,
      line.no,
    );
    for (let i = 1; i < r.path.length; i++)
      assert.ok(r.path[i][2] > r.path[i - 1][2]);
    count++;
    for (const [i, s] of r.s.entries()) {
      if (line.agency === "WTP") {
        assert.equal(platforms.get(s[5]), s[1], line.no + " " + s[5]);
        used.add(s[5]);
      }
      if (i > 0)
        assert.ok(s[4] >= r.s[i - 1][4] && s[2] >= r.s[i - 1][3], line.no);
      for (const time of [
        r.times[i],
        i ? (r.times[i] + r.times[i - 1]) / 2 : 0,
      ]) {
        const pose = locate(r, time);
        assert.ok(
          Object.values(pose).every(Number.isFinite) && pose.speed >= 0,
          line.no,
        );
        samples++;
      }
    }
  }
}
assert.equal(count, meta.patterns);
assert.equal(used.size, meta.stops);
assert.equal(used.size, platforms.size);
console.log(
  "Verified",
  lines.length,
  "lines,",
  count,
  "patterns,",
  used.size,
  "WTP platforms,",
  samples,
  "poses.",
);

const gtfs = wtp.filter((l) => l.mode !== "metro").flatMap((l) => l.variants);
assert.equal(
  gtfs.reduce((total, v) => total + v.count, 0),
  meta.feed.trips,
);
assert.equal(lines.filter((l) => l.agency === "KM").length, meta.byAgency.KM);
for (const line of lines) {
  for (const variant of line.variants) {
    assert.ok(
      variant.path.every(
        ([x, y, d]) =>
          x > 20e6 && x < 22e6 && y > 51e6 && y < 53e6 && Number.isFinite(d),
      ),
    );
    if (line.mode === "metro") assert.equal(variant.straightSegments, 0);
  }
}
