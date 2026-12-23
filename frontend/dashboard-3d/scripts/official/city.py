"""Derive the local renderer's tile payloads from Polish BDOT10k GML archives."""

import base64
import collections
import gzip
import json
import math
import re
import struct
import sys
import zipfile
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.merge import merge
from scipy.ndimage import gaussian_filter, map_coordinates, minimum_filter

src = Path(sys.argv[1])
out = Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)


def dump(path, obj):
    path = out / path
    path.parent.mkdir(exist_ok=True, parents=True)
    b = json.dumps(
        obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False
    ).encode()
    path.write_bytes(
        gzip.compress(b, compresslevel=5, mtime=0) if path.suffix == ".gz" else b
    )


cos = math.cos(math.radians(52.231764))
C = 40075016.68557849 * cos
X, Y = Transformer.from_crs(4326, 3857, always_xy=True).transform(21.00619, 52.231764)
tr = Transformer.from_crs(2180, 3857, always_xy=True)
geo = Transformer.from_crs(2180, 4326, always_xy=True)


def m(x, y):
    a, b = tr.transform(x, y)
    return (a - X) * cos, (b - Y) * cos


def xy(lon, lat):
    return (lon - 21.00619) * C / 360, (
        math.asinh(math.tan(math.radians(lat)))
        - math.asinh(math.tan(math.radians(52.231764)))
    ) * C / (2 * math.pi)


left, bottom = xy(20.43, 51.8)
right, top = xy(21.53, 52.55)


def terrain():
    files = [
        rasterio.open(src / f"dem_{x}_{y}.tif") for y in (51, 52) for x in (20, 21)
    ]
    data, t = merge(files, bounds=(20.28, 51.70, 21.66, 52.66))
    grid = data[0].astype("float32")
    if grid.min() < 0 or grid.max() > 500:
        raise ValueError("Check elevation coverage")
    # Remove isolated buildings and soften the surface before rendering.
    ground = gaussian_filter(minimum_filter(grid, 3), 1.25)
    n, h = 1829, 2048
    a, b = np.meshgrid(
        np.linspace(20.3, 21.64, n),
        np.linspace(
            *[math.asinh(math.tan(math.radians(y))) for y in (52.64, 51.72)], h
        ),
    )
    lon, lat = ~t * (a, np.degrees(np.arctan(np.sinh(b))))
    mask = map_coordinates(ground, [lat - 0.5, lon - 0.5], order=1)
    (out / "elevation.bin.gz").write_bytes(
        gzip.compress(np.round(mask * 10).astype("<i2").tobytes(), mtime=0)
    )
    dump(
        "elevation.json",
        dict(
            width=n,
            height=h,
            minLon=20.3,
            maxLon=21.64,
            minLat=51.72,
            maxLat=52.64,
            source="Copernicus DEM GLO-30",
            unit="dm",
            bounds=[20.3, 51.72, 21.64, 52.64],
        ),
    )


def objects(file, kind):
    name = next(
        (x for x in file.namelist() if x.endswith("_OT_" + kind + ".xml")), None
    )
    if not name:
        return
    with file.open(name) as stream:
        pending = b""
        while block := stream.read(2**20):
            *parts, pending = (pending + block).split(b"</gml:featureMember>")
            for p in parts:
                pos = re.findall(rb"<gml:pos(?:List)?(?: [^>]*)?>([^<]+)", p)
                if not pos:
                    continue
                a = np.fromstring(pos[0], sep=" ")
                if len(a) < 2:
                    continue
                x, y = m(a[0], a[1])
                if not (left - 250 < x < right + 250 and bottom - 250 < y < top + 250):
                    continue
                yield p, a.reshape(-1, 2), pos


def tag(p, name, d=""):
    val = re.search(b"<ot:" + name.encode() + rb"(?: [^>]*)?>([^<]+)", p)
    return val[1].decode() if val else d


def convert(file):
    k = file.stem[:4]
    cache = src / (k + ".cache.gz")
    if cache.exists():
        return
    z = zipfile.ZipFile(file)
    arr = collections.defaultdict(list)
    network = [[] for _ in range(8)]
    roads = collections.defaultdict(bytearray)
    furniture = collections.defaultdict(list)
    stations = []
    tileSize = C / 32768
    uid = int(k) * 1000000
    for p, coords, parts in objects(z, "BUBD_A"):
        if len(coords) < 4:
            continue
        kind = tag(p, "kodKst")
        floors = min(90, int(float(tag(p, "liczbaKondygnacji", "0"))))
        h = round(
            (floors or (2 if kind == "110" else 1))
            * (3.05 if kind == "110" else 3.8)
            * 10
        )
        if kind == "101":
            h = max(h, 72)
        typ = (
            1
            if kind == "110"
            else 2
            if kind == "105"
            else 3
            if kind in ("101", "104")
            else 0
        )
        x, y = m(*coords.T)
        i = int((0.5 + X * cos / C + x[0] / C) * 32768)
        j = int((0.5 - Y * cos / C - y[0] / C) * 32768)
        ox = (i - 16384) * tileSize - X * cos
        oy = (16384 - j) * tileSize - Y * cos

        def ring(x, y):
            return (
                np.rint(np.column_stack((x - ox, oy - y)).ravel() * 10)
                .astype(int)
                .tolist()
            )

        rings = [ring(x, y)] + [
            ring(*m(*np.fromstring(t, sep=" ").reshape(-1, 2).T)) for t in parts[1:]
        ]
        arr[f"{i}/{j}"].append([h, typ, floors, *rings])
    for category in ("SKJZ_L", "SKTR_L", "SKRP_L", "PTWP_A", "PTLZ_A", "OIKM_P"):
        for p, pts, _ in objects(z, category):
            if category == "OIKM_P":
                t = tag(p, "rodzaj")
                n = tag(p, "nazwa")
                if n and ("metra" in t or "kolejowy" in t):
                    stations.append(
                        [
                            n,
                            "metro" if "metra" in t else "rail",
                            *geo.transform(*pts[0]),
                        ]
                    )
                continue
            if len(pts) < 2:
                continue
            x, y = m(*pts.T)
            if category == "SKRP_L" and (abs(x[0]) > 15500 or abs(y[0]) > 16000):
                continue
            if category.startswith("PT"):
                ix = 2 if category == "PTLZ_A" else 3
            elif category == "SKTR_L":
                t = tag(p, "rodzajPojazduSzynowego")
                if t == "metro":
                    continue
                kind = 6 if t == "tramwaj" else 7
                width = 32
                lanes = 1
                ix = 7
            elif category == "SKJZ_L":
                cls = tag(p, "klasaDrogi")
                kind = (
                    5
                    if "autostrada" in cls or "ekspresowa" in cls
                    else 4
                    if "główna" in cls
                    else 3
                    if "zbiorcza" in cls
                    else 1
                    if "wewnętrzna" in cls
                    else 2
                )
                lanes = 1 if kind == 1 else 2
                width = [0, 39, 62, 72, 84, 96][kind]
                ix = 4 if kind > 3 else 5 if kind == 3 else 6 if kind == 2 else 0
            else:
                kind = 9 if "rower" in tag(p, "rodzaj") else 8
                width = 23
                lanes = 1
                ix = 0
            if ix:
                if ix < 4 and np.ptp(x) + np.ptp(y) < 55:
                    continue
                a, b = geo.transform(*pts.T)
                compact = np.rint(np.column_stack((a - 21, b - 52)) * 1e5).astype(int)
                network[ix].append(compact.ravel().tolist())
            if ix in (2, 3):
                continue
            pos = tag(p, "polozenie")
            if pos.startswith("pod "):
                continue
            layer = int(pos.startswith("ponad"))
            flags = 1 if kind == 5 else 0
            if kind in (2, 3, 4) and abs(x[0]) < 9500 and abs(y[0]) < 9500:
                flags |= 48
            coords = list(zip(x, y))

            def write(coords):
                nonlocal uid
                if len(coords) < 2:
                    return
                ix, iy = (round(v / 1600) for v in coords[len(coords) // 2])
                key = f"{ix}_{iy}"
                uid += 1
                roads[key].extend(
                    struct.pack(
                        "<IHHBBBBBB",
                        uid,
                        1,
                        len(coords),
                        kind,
                        width,
                        lanes,
                        flags,
                        45 if kind > 1 else 24,
                        layer,
                    )
                )
                for j, (u, v) in enumerate(coords):
                    roads[key].extend(
                        struct.pack(
                            "<hhB",
                            round((u - ix * 1600) * 10),
                            round((v - iy * 1600) * 10),
                            4 if j in (0, len(coords) - 1) else 0,
                        )
                    )
                if kind == 8 and uid % 5 == 0:
                    u, v = coords[0]
                    a, b = coords[1]
                    furniture[f"{round(u / 400)}_{round(v / 400)}"].extend(
                        [
                            round(u * 10),
                            round(v * 10),
                            5,
                            round(math.atan2(b - v, a - u) * 1000),
                            min(180, round(math.hypot(b - v, a - u) * 10)),
                        ]
                    )

            block = [coords[0]]
            for a, b in zip(coords, coords[1:]):
                n = math.ceil(math.dist(a, b) / 720)
                for i in range(1, n + 1):
                    c = (a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)
                    if math.dist(c, block[0]) > 950 and len(block) > 1:
                        write(block)
                        block = block[-1:]
                    block.append(c)
            write(block)
    with gzip.open(cache.with_suffix(".tmp"), "wt", compresslevel=2) as f:
        json.dump(
            [
                arr,
                network,
                {k: base64.b64encode(v).decode() for k, v in roads.items()},
                furniture,
                stations,
            ],
            f,
            separators=(",", ":"),
        )
    cache.with_suffix(".tmp").replace(cache)
    print(
        k,
        "buildings",
        sum(map(len, arr.values())),
        "road tiles",
        len(roads),
        flush=True,
    )


if __name__ == "__main__":
    terrain()
    for file in sorted(src.glob("*_GML.zip"), key=lambda f: "1465" not in f.name):
        convert(file)
