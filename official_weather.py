"""NOAA GFS forecasts from the preceding 00 UTC run. No station observations or future runs."""

import json
import math
import ssl
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

import certifi
import eccodes as ec

TLS = ssl.create_default_context(cafile=certifi.where())
ROOT = Path(__file__).resolve().parent / "data/raw/weather/noaa"
FIELDS = [
    "temperature_2m",
    "relative_humidity_2m",
    "precipitation",
    "rain",
    "snowfall",
    "wind_speed_10m",
]
BASE = "https://noaa-gfs-bdp-pds.s3.amazonaws.com"
ZONE = ZoneInfo("Europe/Warsaw")


def fetch(url, start=None, end=None):
    for attempt in range(3):
        try:
            request = Request(
                url,
                headers={} if start is None else {"Range": f"bytes={start}-{end - 1}"},
            )
            with urlopen(request, timeout=60, context=TLS) as f:
                if start is not None and (
                    f.status != 206
                    or not f.headers.get("Content-Range", "").startswith(
                        f"bytes {start}-{end - 1}/"
                    )
                ):
                    raise ValueError("Invalid byte range for GFS")
                return f.read()
        except OSError:
            if attempt == 2:
                raise
            time.sleep(2**attempt)


def raw(key):
    run, h = key
    cache = ROOT / f"{run}-{h:03d}.json"
    if cache.exists():
        return json.loads(cache.read_text())["values"]
    url = f"{BASE}/gfs.{run}/00/atmos/gfs.t00z.pgrb2.0p25.f{h:03d}"
    index = fetch(url + ".idx").decode().splitlines()
    out = {}
    for i, row in enumerate(index):
        _, offset, stamp, name, level, period, *_ = row.split(":")
        if (name, level) not in [
            ("TMP", "2 m above ground"),
            ("RH", "2 m above ground"),
            ("UGRD", "10 m above ground"),
            ("VGRD", "10 m above ground"),
            ("APCP", "surface"),
            ("CPOFP", "surface"),
        ]:
            continue
        if name == "APCP" and not period.startswith(f"{(h - 1) // 6 * 6}-{h} hour"):
            continue
        msg = fetch(url, int(offset), int(index[i + 1].split(":")[1]))
        gid = ec.codes_new_from_message(msg)
        try:
            if (
                ec.codes_get(gid, "dataDate") != int(run)
                or ec.codes_get(gid, "endStep") != h
            ):
                raise ValueError("wrong GFS run")
            out[name] = float(
                ec.codes_grib_find_nearest(gid, 52.2297, 21.0122)[0]["value"]
            )
        finally:
            ec.codes_release(gid)
    if len(out) != 6 or not all(
        math.isfinite(x) and abs(x) < 10000 for x in out.values()
    ):
        raise ValueError((key, out))
    cache.with_suffix(".tmp").write_text(json.dumps(dict(url=url, values=out)))
    cache.with_suffix(".tmp").replace(cache)
    return out


def forecast(day):
    ROOT.mkdir(parents=True, exist_ok=True)
    date0 = date.fromisoformat(day)
    run = (date0 - timedelta(days=1)).strftime("%Y%m%d")
    t = datetime.combine(date0, datetime.min.time(), ZONE)
    hours = [
        round(
            (
                t.replace(hour=i).astimezone(timezone.utc)
                - datetime.strptime(run, "%Y%m%d").replace(tzinfo=timezone.utc)
            ).total_seconds()
            / 3600
        )
        for i in range(24)
    ]
    if len(set(hours)) != 24 or t.utcoffset() != t.replace(hour=23).utcoffset():
        raise ValueError("DST day requires UTC-aware storage")
    hs = range(hours[0] - 1, hours[-1] + 1)
    with ThreadPoolExecutor(4) as pool:
        data = dict(zip(hs, pool.map(raw, [(run, h) for h in hs])))
    result = {}
    for i, h in enumerate(hours):
        a = data[h]
        mm = max(0, a["APCP"] - (0 if h % 6 == 1 else data[h - 1]["APCP"]))
        solid = mm * min(1, max(0, a["CPOFP"] / 100))
        # NOAA gives water equivalent. 10:1 depth conversion yields cm of estimated snow.
        vals = [
            a["TMP"] - 273.15,
            a["RH"],
            mm,
            mm - solid,
            solid,
            3.6 * math.hypot(a["UGRD"], a["VGRD"]),
        ]
        result[f"{day}T{i:02d}:00"] = {
            f"forecast_{k}": round(v, 4) for k, v in zip(FIELDS, vals)
        }
    return result
