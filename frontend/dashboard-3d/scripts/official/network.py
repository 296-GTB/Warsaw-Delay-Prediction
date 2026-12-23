"""Combine the ZTM feed with station timetables from Metro, WKD and KM."""

import collections
import gzip
import json
import re

import numpy as np
import pymupdf as pdf
import shapely
from city import dump, geo, src
from shapely.geometry import MultiPolygon, Polygon, mapping
from shapely.ops import unary_union
from track import trace

lines, stops, meta = json.load(gzip.open(src / "ztm.cache.json.gz"))


def norm(s):
    s = (
        s.lower()
        .replace("w-wa", "warszawa")
        .replace("wawa ", "warszawa ")
        .replace("pkp ", "")
        .replace("al. ", "aleje ")
    )
    s = re.sub(r"\b(mazowieck[ai]|maz\.)", "maz", s)
    s = re.sub(r"\b(północn[ay]|płn\.)", "pln", s)
    s = re.sub(r"\b(południow[aye]|płd\.)", "pld", s)
    return re.sub(r"[\W_]+", "", s)


coord = collections.defaultdict(list)
for f in sorted(src.glob("*.cache.gz")):
    for n, t, x, y in json.load(gzip.open(f))[-1]:
        coord[t, norm(n)].append([x, y])
locations = {k: np.mean(v, axis=0).round(6).tolist() for k, v in coord.items()}
for name, x, y, code in stops.values():
    # A number of distant terminuses use schematic coordinates in ZTM.
    # Retain actual WTP platforms and local stations confirmed by BDOT.
    if code == "80" and (name.startswith("Warszawa ") or name == "Opacz"):
        locations["rail", norm(name)] = [x, y]


def add(no, agency, mode, dr, seq, count=1):
    pts = [stops[id][1:3] for id, a, b in seq]
    path, axis, gaps = trace(pts, mode)
    if axis[-1] < 1 or seq[-1][1] <= seq[0][1]:
        return
    s = [[stops[id][0], "", a, b, d, id] for (id, a, b), d in zip(seq, axis)]
    l = lines.setdefault(no, dict(no=no, mode=mode, agency=agency, variants=[]))
    assert agency == l["agency"], no
    l["variants"].append(
        dict(
            direction=str(dr),
            stops=s,
            path=path,
            count=count,
            approximate=True,
            straightSegments=gaps,
        )
    )


for no in ("M1", "M2"):
    doc = pdf.open(src / (no + ".pdf"))
    names = [p.get_text().splitlines()[1].strip() for p in doc]
    times = [
        int(s)
        for x, y, u, v, s, *_ in doc[0].get_text("words")
        if x > 1000 and s.isdigit()
    ]
    assert len(names) == len(times) and times == sorted(times)
    seq = []
    for name, m in zip(names, times):
        id = no + "-" + str(len(seq))
        stops[id] = [name, *locations["metro", norm(name)], no]
        seq.append((id, 61200 + 60 * m, 61200 + 60 * m))
    add(no, "WTP", "metro", 0, seq)
    add(
        no,
        "WTP",
        "metro",
        1,
        [
            (id, 122400 + times[-1] * 60 - a, 122400 + times[-1] * 60 - a)
            for id, a, _ in reversed(seq)
        ],
    )


def tables(page, wkd):
    words = page.get_text("words")
    headers = collections.defaultdict(list)
    for x, y, u, v, s, *_ in words:
        if (
            (x > 113 and re.fullmatch("A1[2]?", s))
            if wkd
            else (x > 148 and y < 35 and re.fullmatch(r"RE?\d+|RL", s))
        ):
            headers[round(y)].append(((x + u) / 2, s))
    for level, cols in headers.items():

        def within(y):
            return (
                level + 3
                < y
                < min([a - 5 for a in headers if a > level] + [level + 150])
                if wkd
                else y >= 63
            )

        rows = {}
        for x, y, u, v, s, *_ in words:
            if not within(y) or not ((46 <= x < 106) if wkd else (49 <= x < 140)):
                continue
            if s in ("o", "p", "p/o", "<") or not re.search(
                "[a-zA-ZĄąĆćĘęŁłŃńÓóŚśŹźŻż]", s
            ):
                continue
            key = next((k for k in rows if abs(k - y) < 1), y)
            rows.setdefault(key, []).append((x, s))
        if not rows:
            continue
        bycol = collections.defaultdict(dict)
        for x, y, u, v, s, *_ in words:
            if (
                not within(y)
                or x < (112 if wkd else 151)
                or not re.fullmatch(r"\d{1,2}:\d\d", s)
            ):
                continue
            col = min(cols, key=lambda k: abs(k[0] - (x + u) / 2))
            row = min(rows, key=lambda a: abs(a - y))
            if abs(col[0] - (x + u) / 2) > (6.7 if wkd else 14) or abs(row - y) > (
                2.6 if wkd else 4.65
            ):
                continue
            h, m = map(int, s.split(":"))
            bycol[col].setdefault(row, []).append(3600 * h + 60 * m)
        for (x, no), table in bycol.items():
            yield (
                no,
                [
                    (" ".join(t for _, t in sorted(rows[y])), sorted(t))
                    for y, t in sorted(table.items())
                ],
            )


patterns = {}
missing = set()
for f in sorted(src.glob("*.pdf")):
    if not re.match(r"^(R[0-9L]|WKD)", f.name):
        continue
    wkd = f.stem.startswith("WKD")
    agency = "WKD" if wkd else "KM"
    doc = pdf.open(f)
    for i, p in enumerate(doc):
        for no, table in tables(p, wkd):
            seq = []
            offset = 0
            for name, t in table:
                name = (
                    re.sub(r"(Jerozolimskie|Chopina)[op]$", r"\1", name)
                    .replace("Lotn. ", "Lotnisko ")
                    .replace("Groch.", "Grochowska")
                    .replace("Czachówek Wsch.", "Czachówek Wschodni")
                )
                key = norm(name)
                if wkd and key == "pruszkówwkd":
                    key = "wkdpruszków"
                if wkd and key == "warszawaalejejerozolimskie":
                    key += "wkd"
                coords = locations.get(("rail", key))
                if not coords:
                    missing.add((agency, name))
                    continue
                x, y = coords
                if not (20.43 < x < 21.53 and 51.8 < y < 52.55):
                    continue
                id = agency + "-" + key
                stops[id] = [
                    name.replace("W-WA", "Warszawa")
                    .replace("W-wa", "Warszawa")
                    .replace("ŚRÓDMIEŚCIE", "Śródmieście"),
                    x,
                    y,
                    "",
                ]
                if seq and seq[-1][-1] - t[0] - offset > 43200:
                    offset += 86400
                a, b = t[0] + offset, t[-1] + offset
                if seq and (
                    seq[-1][-1] > a or seq[-1][0] == id or a - seq[-1][-1] > 4500
                ):
                    break
                seq.append((id, a, b))
            else:
                if len(seq) < 2:
                    continue
                if wkd:
                    no = "A12" if any("milanówek" in q[0] for q in seq) else no
                k = (no, agency, int(i >= len(doc) / 2), tuple(q[0] for q in seq))
                item = patterns.setdefault(k, [0, 1e9, None])
                item[0] += 1
                score = abs(seq[0][1] - 61200)
                if score < item[1]:
                    item[1:] = score, seq
for (no, agency, dr, _), (count, score, seq) in patterns.items():
    add(no, agency, "rail", dr, seq, count)
print(
    "Regional",
    [
        (k, len(v["variants"]), max(len(q["stops"]) for q in v["variants"]))
        for k, v in lines.items()
        if v["agency"] != "WTP"
    ],
)
print("Review unresolved and out-of-area stations:", sorted(missing))

# Approximate fare zones from PRG and the WTP published boundary-stop list.
border = set(
    map(
        norm,
        (
            "Instytut Energetyki|Szeligowska-Wiadukt|Buków|Grabina|Oknicka|Dębowa|Park Młociński|Starodęby|Henryka Brodatego|Ursus-Sanktuarium|Dawidy|Błota|Na Skraju|Olszowa|Stoicka|Zagłoby|Hornówek|Wąska|Śniadeckich|Jasna|Kawęczyn II|Dębówka II|Borowina I|Zgorzała|Mysiadło|Dziekanów Nowy Zachód|Sadowa|Czarna Struga|Struga-Kościół|Ząbkowska|Wronia|Bociana Czarnego|Ceglana|Blizne Jasińskiego|Prusa|Hubala-Dobrzańskiego|Ekologiczna|Hotelowa|Krasickiego|Widoczna|Słoneczna|Wyzwolenia|Pułaskiego|Andersena|Warszawa Choszczówka|Warszawa Gołąbki|Warszawa Ursus Niedźwiadek|Warszawa Jeziorki|Warszawa Falenica|Warszawa Wola Grzybowska"
        ).split("|"),
    )
)
served = collections.defaultdict(set)
modes = {}
for l in lines.values():
    # A new route/shape ID may be issued every day for identical service.
    merged = {}
    for v in l["variants"]:
        key = (
            v["direction"],
            tuple(s[5] for s in v["stops"]),
            tuple((x, y) for x, y, _ in v["path"]),
        )
        if key in merged:
            other = merged[key]
            if abs(other["stops"][0][2] - 61200) < abs(v["stops"][0][2] - 61200):
                v, other = other, v
            v["count"] += other["count"]
        merged[key] = v
    l["variants"] = list(merged.values())
    l["variants"].sort(key=lambda v: (v["count"], len(v["stops"])), reverse=True)
    if l["agency"] == "WTP":
        for v in l["variants"]:
            for s in v["stops"]:
                served[s[5]].add(l["no"])
                modes[s[5]] = l["mode"]
pts = shapely.points([stops[k][1:3] for k in served])
towns = []
inner = []
outer = []
for part in (src / "prgdata").read_text().split("<wfs:member>")[1:]:
    name = re.search(r"<ms:JPT_NAZWA_>(.*?)<", part)[1]
    rings = [
        np.column_stack(
            geo.transform(*np.fromstring(v, sep=" ").reshape(-1, 2)[:, ::-1].T)
        )
        for v in re.findall("<gml:posList[^>]*>([^<]+)", part)
    ]
    if not rings:
        continue
    poly = Polygon(max(rings, key=len)).buffer(0).simplify(0.00012)
    if not shapely.contains(poly, pts).any():
        continue
    towns.append(dict(name=name, point=list(poly.representative_point().coords[0])))
    (inner if name in ("Warszawa", "Marki", "Łomianki", "Ząbki") else outer).append(
        poly
    )
assert len(inner) >= 4 and outer, (len(inner), len(outer))
core = unary_union(inner)


def feature(p, g):
    return dict(type="Feature", properties=p, geometry=g)


def multi(p):
    return mapping(MultiPolygon([p]) if p.geom_type == "Polygon" else p)


dump(
    "zones.geojson",
    dict(
        type="FeatureCollection",
        features=[
            feature({"zone": str(i + 1)}, multi(poly))
            for i, poly in enumerate([core, unary_union(outer).difference(core)])
        ],
    ),
)
zones = {}
features = []
for k, pt in zip(served, pts):
    n, x, y, code = stops[k]
    z = "1" if core.covers(pt) or modes[k] == "metro" else "2"
    if norm(n) in border and pt.distance(core.boundary) < 0.022:
        z = "1+2"
    zones[k] = z
    features.append(
        feature(
            dict(
                id=k,
                name=n,
                code=code,
                zone=z,
                mode=modes[k],
                lines=",".join(sorted(served[k])),
            ),
            mapping(pt),
        )
    )
for l in lines.values():
    for v in l["variants"]:
        for s in v["stops"]:
            s[1] = zones.get(s[5], "")
dump("transit-stops.geojson", dict(type="FeatureCollection", features=features))
counts = dict(
    routes=len(lines),
    stops=len(served),
    patterns=sum(len(l["variants"]) for l in lines.values()),
    byMode=dict(collections.Counter(modes.values())),
    byAgency=dict(collections.Counter(l["agency"] for l in lines.values())),
)
print(counts, len(towns), collections.Counter(zones.values()))
dump("transit.json", dict(municipalities=towns, feed=meta, **counts))
dump("journeys.json.gz", list(lines.values()))
