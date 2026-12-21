import csv
import math
from pathlib import Path
from datetime import datetime
from collections import Counter, defaultdict
from bisect import bisect_right

root = Path(__file__).resolve().parent
folder = root / "data/processed/dataset"

source = folder / "arrivals_with_weather.csv"
output = folder / "model_dataset.csv"

with source.open(encoding="utf-8-sig") as f:
    rows = list(csv.DictReader(f))

def stop_key(row):
    return (
        row["service_date"],
        row["mode"],
        row["trip_id"],
        row["stop_sequence"]
    )

needed = {stop_key(r) for r in rows}
metadata = {}

for day in sorted({r["service_date"] for r in rows}):
    path = root / f"data/processed/schedules/schedule_{day}.csv"

    print("Loading schedule metadata:", day, flush=True)

    with path.open(encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            key = stop_key(row)
            if key in needed:
                metadata[key] = row

weather_fields = [
    "forecast_temperature_2m",
    "forecast_relative_humidity_2m",
    "forecast_precipitation",
    "forecast_rain",
    "forecast_snowfall",
    "forecast_wind_speed_10m"
]

features = []
missing = 0

for row in rows:
    meta = metadata.get(stop_key(row))

    if not meta or meta["stop_id"] != row["stop_id"]:
        missing += 1
        continue

    scheduled = datetime.fromisoformat(row["scheduled_datetime"])
    minute = scheduled.hour * 60 + scheduled.minute
    angle = 2 * math.pi * minute / 1440

    entry = {
        "service_date": row["service_date"],
        "scheduled_datetime": row["scheduled_datetime"],
        "observed_datetime": row["observed_near_stop"],
        "trip_id": row["trip_id"],
        "mode": row["mode"],
        "line": row["line"],
        "stop_id": row["stop_id"],
        "direction_id": meta["direction_id"] or "unknown",
        "stop_sequence": int(row["stop_sequence"]),
        "stop_lat": float(meta["stop_lat"]),
        "stop_lon": float(meta["stop_lon"]),
        "scheduled_hour": scheduled.hour,
        "minute_sin": math.sin(angle),
        "minute_cos": math.cos(angle),
        "day_of_week": scheduled.weekday(),
        "delay_seconds": int(row["delay_seconds"])
    }

    for field in weather_fields:
        entry[field] = float(row[field])

    features.append(entry)

if not features:
    raise RuntimeError("No matching schedule records.")

times = sorted(
    datetime.fromisoformat(r["scheduled_datetime"])
    for r in features
)

cutoffs = [
    times[int(len(times) * 0.70)],
    times[int(len(times) * 0.85)]
]

names = ["train", "validation", "test"]
trip_splits = defaultdict(set)

for row in features:
    key = (row["service_date"], row["trip_id"])

    for field in ("scheduled_datetime", "observed_datetime"):
        timestamp = datetime.fromisoformat(row[field])
        trip_splits[key].add(bisect_right(cutoffs, timestamp))

final_rows = []

for row in features:
    key = (row["service_date"], row["trip_id"])
    partitions = trip_splits[key]

    if len(partitions) != 1:
        continue

    row["split"] = names[next(iter(partitions))]
    final_rows.append(row)

final_rows.sort(key=lambda r: r["scheduled_datetime"])

if not final_rows:
    raise RuntimeError("No records remain after splitting.")

with output.open("w", newline="", encoding="utf-8-sig") as f:
    writer = csv.DictWriter(f, fieldnames=list(final_rows[0]))
    writer.writeheader()
    writer.writerows(final_rows)

print("\n=== FEATURE ENGINEERING RESULTS ===")
print("Original records:", len(rows))
print("Missing schedule metadata:", missing)
print("Boundary records excluded:", len(features) - len(final_rows))
print("Final records:", len(final_rows))

print("\n=== CHRONOLOGICAL SPLIT ===")
for split, count in Counter(r["split"] for r in final_rows).items():
    print(split, count, f"({count/len(final_rows)*100:.2f}%)")

print("\nSplit boundaries:", cutoffs)
print("Output:", output)
print("SUCCESS: Model dataset prepared.")
