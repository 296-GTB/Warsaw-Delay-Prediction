import csv
import argparse
import gzip
import json
import math
from pathlib import Path
from collections import defaultdict, Counter
from datetime import datetime
from zoneinfo import ZoneInfo

parser = argparse.ArgumentParser()
parser.add_argument("--date", default="2026-12-16")
args = parser.parse_args()
DAY = args.date
TZ = ZoneInfo("Europe/Warsaw")

ROOT = Path(__file__).resolve().parent
GPS = ROOT / "data/raw/gps"
SCHEDULE = ROOT / f"data/processed/schedules/schedule_{DAY}.csv"
OUTPUT = ROOT / f"data/processed/arrival_candidates/arrival_candidates_{DAY}.csv"

def normalize(value):
    value = str(value).strip()
    return str(int(value)) if value.isdigit() else value

def seconds(value):
    h, m, s = map(int, value.split(":"))
    return h * 3600 + m * 60 + s

def distance(a, b, c, d):
    return math.hypot((a-c)*111200, (b-d)*68000)

def grid(lat, lon):
    return int(lat*1000), int(lon*1000)

index = defaultdict(list)

print("Loading scheduled stops...", flush=True)

with SCHEDULE.open(encoding="utf-8-sig") as file:
    for row in csv.DictReader(file):
        lat = float(row["stop_lat"])
        lon = float(row["stop_lon"])
        x, y = grid(lat, lon)

        key = (
            row["mode"], row["line"],
            normalize(row["brigade"]), x, y
        )

        index[key].append((
            row["trip_id"],
            int(row["stop_sequence"]),
            row["stop_id"],
            row["stop_name"],
            lat, lon,
            row["arrival_time"],
            seconds(row["arrival_time"])
        ))

print("Schedule index ready.", flush=True)

previous = {}
events = {}
stats = Counter()

files = sorted((GPS / DAY).glob("*.jsonl.gz"))

for path in files:
    print("Processing:", path.name, flush=True)

    try:
        with gzip.open(path, "rt", encoding="utf-8") as file:
            for raw in file:
                snapshot = json.loads(raw)
                mode = snapshot["mode"]

                collected = datetime.fromisoformat(
                    snapshot["collected_at_utc"].replace("Z", "+00:00")
                )

                for record in snapshot["records"]:
                    stats["raw_observations"] += 1

                    try:
                        observed = datetime.fromisoformat(record["Time"])

                        if observed.tzinfo is None:
                            observed = observed.replace(tzinfo=TZ)

                        observed = observed.astimezone(TZ)

                        lat = float(record["Lat"])
                        lon = float(record["Lon"])
                        line = str(record["Lines"]).strip()
                        brigade = normalize(record["Brigade"])
                        vehicle = str(record["VehicleNumber"])

                    except (ValueError, KeyError, TypeError):
                        stats["invalid"] += 1
                        continue

                    if observed.date().isoformat() != DAY or observed.hour < 3:
                        continue

                    if not (52.0 < lat < 52.6 and 20.5 < lon < 21.6):
                        continue

                    age = (collected - observed).total_seconds()

                    if not -10 <= age <= 120:
                        stats["stale"] += 1
                        continue

                    key = (mode, vehicle)
                    old = previous.get(key)

                    if old and observed <= old[0]:
                        stats["duplicate_or_out_of_order"] += 1
                        continue

                    previous[key] = (observed, lat, lon, line, brigade)
                    stats["fresh_observations"] += 1

                    if not old or old[3:] != (line, brigade):
                        continue

                    gap = (observed - old[0]).total_seconds()

                    if not 0 < gap <= 90:
                        continue

                    if distance(lat, lon, old[1], old[2]) / gap > 35:
                        continue

                    now_s = observed.hour*3600 + observed.minute*60 + observed.second
                    gx, gy = grid(lat, lon)
                    candidates = []

                    for dx in (-1, 0, 1):
                        for dy in (-1, 0, 1):
                            k = (mode, line, brigade, gx+dx, gy+dy)

                            unassigned = (mode, line, "", gx+dx, gy+dy)
                            assigned = index.get(k)
                            for stop in assigned or index.get(unassigned, []):
                                trip, seq, sid, name, slat, slon, arrival, scheduled = stop

                                if seq == 0:
                                    continue

                                offset = now_s - scheduled

                                if abs(offset) > (1800 if assigned and brigade else 150):
                                    continue

                                d = distance(lat, lon, slat, slon)

                                if d > 35:
                                    continue

                                if distance(old[1], old[2], slat, slon) <= 60:
                                    continue

                                candidates.append((stop, d, offset))

                    if len(candidates) != 1:
                        if candidates:
                            stats["ambiguous"] += 1
                        continue

                    stop, d, offset = candidates[0]
                    trip, seq, sid, name, slat, slon, arrival, scheduled = stop
                    event_key = (mode, vehicle, trip, seq)

                    if event_key in events:
                        continue

                    events[event_key] = {
                        "mode": mode,
                        "line": line,
                        "brigade": brigade,
                        "vehicle": vehicle,
                        "trip_id": trip,
                        "stop_sequence": seq,
                        "stop_id": sid,
                        "stop_name": name,
                        "scheduled_arrival": arrival,
                        "observed_near_stop": observed.isoformat(),
                        "sample_gap_seconds": gap,
                        "distance_m": round(d, 1),
                        "candidate_offset_seconds": offset,
                        "sequence_supported": 0
                    }

    except (EOFError, OSError, json.JSONDecodeError) as error:
        print("File read warning:", path.name, error)

rows = list(events.values())
groups = defaultdict(list)

for row in rows:
    groups[(row["mode"], row["vehicle"], row["trip_id"])].append(row)

for group in groups.values():
    group.sort(key=lambda r: r["observed_near_stop"])

    for a, b in zip(group, group[1:]):
        sequence_gap = b["stop_sequence"] - a["stop_sequence"]
        time_gap = (
            datetime.fromisoformat(b["observed_near_stop"]) -
            datetime.fromisoformat(a["observed_near_stop"])
        ).total_seconds()

        if 1 <= sequence_gap <= 5 and 0 < time_gap <= 900:
            a["sequence_supported"] = 1
            b["sequence_supported"] = 1

OUTPUT.parent.mkdir(parents=True, exist_ok=True)

fields = [
    "mode", "line", "brigade", "vehicle", "trip_id",
    "stop_sequence", "stop_id", "stop_name",
    "scheduled_arrival", "observed_near_stop",
    "sample_gap_seconds", "distance_m",
    "candidate_offset_seconds", "sequence_supported"
]

with OUTPUT.open("w", newline="", encoding="utf-8") as file:
    writer = csv.DictWriter(file, fieldnames=fields)
    writer.writeheader()
    writer.writerows(rows)

print("\n========== ARRIVAL DETECTION RESULTS ==========")

for name, count in stats.items():
    print(f"{name}: {count}")

print("Unique arrival candidates:", len(rows))
print("Sequence-supported candidates:", sum(r["sequence_supported"] for r in rows))
print("Output:", OUTPUT)

for row in rows[:5]:
    print(json.dumps(row, ensure_ascii=False))

print("\nSUCCESS: Arrival detection completed.")

