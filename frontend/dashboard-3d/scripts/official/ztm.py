"""Decode native ZTM schedules, merging date-specific route IDs by public line."""

import csv
import gzip
import hashlib
import io
import json
import sys
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from shapely import (
    LineString,
    Point,
    get_coordinates,
    line_interpolate_point,
    line_locate_point,
    points,
)
from shapely.ops import substring


def seconds(t):
    h, m, s = map(int, t.split(":"))
    return h * 3600 + m * 60 + s


def rows(z, name):
    return csv.DictReader(
        io.TextIOWrapper(z.open(name + ".txt"), encoding="utf-8-sig", newline="")
    )


def project(seq, coords, stops):
    scale = np.array([68000.0, 111200.0])
    line = LineString(np.array(coords) * scale)
    pts = np.array([(stops[i][1], stops[i][2]) for i, *_ in seq]) * scale
    # Find each stop along the official shape. Use GTFS distances as a prior only
    # where loops or repeated platforms make nearest projection ambiguous.
    given = np.array([q[-1] for q in seq])
    if given[-1] > given[0]:
        expected = (given - given[0]) / (given[-1] - given[0]) * line.length
    else:
        expected = np.linspace(0, line.length, len(pts))
    dist = line_locate_point(line, points(pts))
    if np.any(np.diff(dist) < 1) or np.any(abs(dist - expected) > 800):
        for j, xy in enumerate(pts):
            if abs(dist[j] - expected[j]) < 300 and (not j or dist[j] > dist[j - 1]):
                continue
            start = max(0, expected[j] - 400, dist[j - 1] if j else 0)
            piece = substring(line, start, min(line.length, expected[j] + 400))
            if piece.geom_type == "LineString":
                dist[j] = start + piece.project(Point(xy))
    if np.any(np.diff(dist) < -15):
        dist = expected
    dist = np.maximum.accumulate(dist)
    # Re-anchor a badly misaligned provider shape at its actual platforms.
    errs = np.linalg.norm(
        get_coordinates(line_interpolate_point(line, dist)) - pts, axis=1
    )
    if max(errs) > 550 or dist[-1] - dist[0] < 10:
        return direct(pts / scale)
    part = substring(line, dist[0], dist[-1])
    geo = np.array(part.coords)
    chain = np.r_[0, np.cumsum(np.linalg.norm(np.diff(geo, axis=0), axis=1))]
    path = np.column_stack([geo / scale * 1e6, chain]).round().astype(int).tolist()
    return path, np.rint(dist - dist[0]).astype(int).tolist(), False


def direct(pts):
    coord = np.array(pts)
    chain = np.r_[
        0, np.cumsum(np.linalg.norm(np.diff(coord, axis=0) * [68000, 111200], axis=1))
    ]
    return (
        np.column_stack([coord * 1e6, chain]).round().astype(int).tolist(),
        np.rint(chain).astype(int).tolist(),
        True,
    )


def compile_ztm(src):
    archive = src / "ztm.zip"
    z = zipfile.ZipFile(archive)
    meta = next(rows(z, "feed_info"))
    if "ztm.waw.pl" not in meta["feed_publisher_url"]:
        raise ValueError("Unexpected timetable publisher")
    routes = {
        r["route_id"]: (
            r["route_short_name"],
            ["tram", "metro", "rail", "bus"][int(r["route_type"])],
        )
        for r in rows(z, "routes")
        if r["agency_id"] == "2"
    }
    stops = {
        s["stop_id"]: [
            s["stop_name"],
            float(s["stop_lon"]),
            float(s["stop_lat"]),
            s["stop_code"],
        ]
        for s in rows(z, "stops")
    }
    trips = {
        t["trip_id"]: (*routes[t["route_id"]], t["direction_id"], t["shape_id"])
        for t in rows(z, "trips")
        if t["route_id"] in routes
    }
    shapes = defaultdict(list)
    for a in rows(z, "shapes"):
        shapes[a["shape_id"]].append(
            (
                int(a["shape_pt_sequence"]),
                float(a["shape_pt_lon"]),
                float(a["shape_pt_lat"]),
            )
        )
    patterns = {}

    def accept(id, raw):
        if id not in trips or len(raw) < 2:
            return
        no, mode, direction, shape = trips[id]
        seq = [q[1:] for q in sorted(raw)]
        key = (no, mode, direction, shape, tuple(x[0] for x in seq))
        score = abs(seq[0][2] - 61200)
        item = patterns.setdefault(key, [0, float("inf"), None])
        item[0] += 1
        if score < item[1]:
            item[1:] = score, seq

    reader = csv.reader(
        io.TextIOWrapper(z.open("stop_times.txt"), encoding="utf-8-sig")
    )
    hdr = next(reader)
    indexes = [
        hdr.index(k)
        for k in (
            "trip_id",
            "stop_id",
            "arrival_time",
            "departure_time",
            "stop_sequence",
            "shape_dist_traveled",
        )
    ]
    import operator

    read = operator.itemgetter(*indexes)
    seen = set()
    trip = None
    raw = []
    for row in reader:
        id, st, a, b, i, d = read(row)
        if id != trip:
            if id in seen:
                raise ValueError("Noncontiguous trip " + id)
            accept(trip, raw)
            seen.add(id)
            trip = id
            raw = []
        raw.append((int(i), st, seconds(a), seconds(b), float(d or 0)))
    accept(trip, raw)
    if trips.keys() - seen:
        raise ValueError("Missing trips")
    lines = {}
    reject = Counter()
    for (no, mode, dr, sid, ids), (count, score, seq) in patterns.items():
        l = lines.setdefault(no, dict(no=no, mode=mode, agency="WTP", variants=[]))
        path, axis, approx = project(
            seq, [(x, y) for _, x, y in sorted(shapes[sid])], stops
        )
        if seq[-1][1] <= seq[0][1] or axis[-1] < 1:
            reject["zero duration/distance"] += 1
            continue
        if any(q[2] > w[1] for q, w in zip(seq, seq[1:])):
            reject["time order"] += 1
            continue
        s = [[stops[id][0], "", a, b, d, id] for (id, a, b, _), d in zip(seq, axis)]
        l["variants"].append(
            dict(direction=dr, stops=s, path=path, count=count, approximate=approx)
        )
    assert all(l["variants"] for l in lines.values())
    meta.update(
        trips=len(trips),
        rejected=dict(reject),
        digest=hashlib.sha256(archive.read_bytes()).hexdigest(),
    )
    print(meta, len(lines), len(patterns), flush=True)
    with gzip.open(src / "ztm.cache.json.gz", "wt") as f:
        json.dump([lines, stops, meta], f, ensure_ascii=False)


if __name__ == "__main__":
    compile_ztm(Path(sys.argv[1]))
