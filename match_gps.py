import csv
import gzip
import json
import math
from collections import defaultdict
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent
import argparse
parser = argparse.ArgumentParser()
parser.add_argument("--date", default="2026-12-16")
DAY = parser.parse_args().date

gps_dir = ROOT / "data" / "raw" / "gps" / DAY
schedule_file = (
    ROOT / "data" / "processed" / "schedules"
    / f"schedule_{DAY}.csv"
)

def normalize(value):
    value = str(value).strip()
    return str(int(value)) if value.isdigit() else value

def seconds(value):
    h, m, s = map(int, value.split(":"))
    return h * 3600 + m * 60 + s

def distance(lat1, lon1, lat2, lon2):
    x = math.radians(lon2 - lon1) * math.cos(
        math.radians((lat1 + lat2) / 2)
    )
    y = math.radians(lat2 - lat1)
    return 6371000 * math.sqrt(x*x + y*y)

def latest_snapshot(mode):
    for path in sorted(
        gps_dir.glob(f"{mode}_*.jsonl.gz"),
        reverse=True
    ):
        latest = None

        try:
            with gzip.open(path, "rt", encoding="utf-8") as f:
                for line in f:
                    try:
                        latest = json.loads(line)
                    except json.JSONDecodeError:
                        continue
        except (EOFError, OSError):
            pass

        if latest:
            return latest["records"]

    return []

observations = []

for mode in ("bus", "tram"):
    records = latest_snapshot(mode)
    print(f"Latest {mode} observations: {len(records)}")

    for r in records:
        try:
            stamp = datetime.fromisoformat(r["Time"])

            if stamp.date().isoformat() != DAY:
                continue

            observations.append({
                "key": (
                    mode,
                    r["Lines"].strip(),
                    normalize(r["Brigade"])
                ),
                "vehicle": r["VehicleNumber"],
                "time": r["Time"],
                "seconds": (
                    stamp.hour * 3600
                    + stamp.minute * 60
                    + stamp.second
                ),
                "lat": float(r["Lat"]),
                "lon": float(r["Lon"])
            })
        except (ValueError, KeyError, TypeError):
            continue

if not observations:
    raise RuntimeError("No usable GPS observations found")

keys = {r["key"] for r in observations}
keys.update({(m, l, "") for m, l, _ in keys})
schedule = defaultdict(list)

print("Loading relevant scheduled stops...", flush=True)

with open(schedule_file, encoding="utf-8-sig") as f:
    for r in csv.DictReader(f):
        key = (
            r["mode"],
            r["line"],
            normalize(r["brigade"])
        )

        if key not in keys:
            continue

        schedule[key].append({
            "trip": r["trip_id"],
            "stop_id": r["stop_id"],
            "sequence": r["stop_sequence"],
            "stop": r["stop_name"],
            "lat": float(r["stop_lat"]),
            "lon": float(r["stop_lon"]),
            "arrival": r["arrival_time"],
            "seconds": seconds(r["arrival_time"])
        })

print("Matching GPS observations...", flush=True)

matched = 0
ambiguous = 0
assignment_matches = 0
examples = []

for obs in observations:
    candidates = []

    scheduled = schedule.get(obs["key"], [])

    if scheduled:
        assignment_matches += 1

    time_limit = 1800 if scheduled and obs["key"][2] else 150
    if not scheduled:
        scheduled = schedule.get((*obs["key"][:2], ""), [])
    for stop in scheduled:
        offset = obs["seconds"] - stop["seconds"]

        if abs(offset) > time_limit:
            continue

        meters = distance(
            obs["lat"], obs["lon"],
            stop["lat"], stop["lon"]
        )

        if meters <= 50:
            candidates.append((stop, meters, offset))

    identities = {
        (c[0]["trip"], c[0]["sequence"])
        for c in candidates
    }

    if len(identities) > 1:
        ambiguous += 1
        continue

    if not candidates:
        continue

    stop, meters, offset = min(
        candidates, key=lambda c: c[1]
    )

    matched += 1

    if len(examples) < 10:
        examples.append({
            "mode": obs["key"][0],
            "line": obs["key"][1],
            "vehicle": obs["vehicle"],
            "stop": stop["stop"],
            "observed": obs["time"],
            "scheduled": stop["arrival"],
            "distance_m": round(meters, 1),
            "candidate_offset_seconds": offset
        })

print("\n========== MATCHING RESULTS ==========")
print("GPS observations:", len(observations))
print("Known line/brigade assignments:", assignment_matches)
print("Unique stop candidates:", matched)
print("Ambiguous candidates:", ambiguous)
print("No stop candidate:", len(observations)-matched-ambiguous)

print("\n========== SAMPLE MATCHES ==========")

for r in examples:
    print(json.dumps(r, ensure_ascii=False))

print("\nSUCCESS: Initial matching diagnostic completed")
