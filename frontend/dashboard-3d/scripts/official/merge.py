"""Combine cached GUGiK county tiles. Only the original government imagery,
tree measurements and terrain raster are retained from the local survey."""

import base64
import collections
import gzip
import json
import shutil
import sys
from itertools import groupby
from pathlib import Path

from city import C, X, Y, cos, dump, out, src
from PIL import Image, ImageDraw

survey = Path(sys.argv[3])

for key in ["ortho", "ortho.json", "survey/terrain.gz"]:
    f = survey / key
    if f.is_dir():
        shutil.copytree(f, out / key, dirs_exist_ok=True)
    else:
        (out / key).parent.mkdir(exist_ok=True, parents=True)
        shutil.copyfile(f, out / key)
keys = json.loads((survey / "survey/index.json").read_text())["tiles"]
for key in keys:
    f = "survey/" + key + ".json.gz"
    dump(f, {"plants": json.load(gzip.open(survey / f))["plants"]})
dump("survey/index.json", {"tiles": keys})
surface = Image.new("L", (1024, 768))
draw = ImageDraw.Draw(surface)
roads = collections.defaultdict(bytearray)
furniture = collections.defaultdict(list)
network = [[] for _ in range(8)]
tiles = set()
count = 0
for f in sorted(src.glob("*.cache.gz")):
    print(f, flush=True)
    a, b, c, d, _ = json.load(gzip.open(f))
    for key, arr in a.items():
        count += len(arr)
        file = "buildings/" + key + ".json.gz"
        if key in tiles:
            arr.extend(json.load(gzip.open(out / file)))
        dump(file, arr)
        tiles.add(key)
        i, j = map(int, key.split("/"))
        ox = (i - 16384) * C / 32768 - X * cos
        oy = (16384 - j) * C / 32768 - Y * cos
        if abs(ox) < 4200 and abs(oy) < 4200:
            for h, t, n, r, *holes in arr:
                draw.polygon(
                    [
                        (
                            (ox + x / 10 + 2304) * 1024 / 5376,
                            (oy - y / 10 + 1280) * 768 / 3584,
                        )
                        for x, y in zip(r[::2], r[1::2])
                    ],
                    min(255, round(h / 10)),
                )
    for ix, lines in enumerate(b):
        network[ix].extend(lines)
    for key, v in c.items():
        roads[key].extend(base64.b64decode(v))
    for key, v in d.items():
        furniture[key].extend(v)
dump("buildings/index.json", dict(tiles=sorted(tiles), count=count))
dump("network.json.gz", network)
dump("streets/index.json", dict(files=sorted(roads), cell=1600))
dump("streets/public.json.gz", furniture)
dump("streets/markings.json.gz", {})
dump("trees.json.gz", [])
(out / "streets/lamps.bin.gz").write_bytes(gzip.compress(b"", mtime=0))
for key, b in roads.items():
    (out / f"streets/{key}.bin.gz").write_bytes(gzip.compress(b, mtime=0))
rle = bytearray()
for v, g in groupby(surface.tobytes()):
    n = sum(1 for _ in g)
    while n:
        chunk = min(n, 255)
        rle.extend([chunk, v])
        n -= chunk
file = Path(__file__).resolve().parents[2] / "atlas/towersGrid.js"
s = file.read_text()
file.write_text(
    "// Derived from GUGiK BDOT10k building storeys.\n"
    + s[s.index("export const extent") : s.index("atob(")]
    + "atob(\n    '"
    + base64.b64encode(rle).decode()
    + "'\n  )\n"
    + s[s.index("  const output") :]
)
print(count, len(tiles), len(roads), list(map(len, network)))
