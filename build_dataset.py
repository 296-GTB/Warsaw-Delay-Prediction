import csv
from pathlib import Path
from collections import Counter
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
import argparse

root = Path(__file__).resolve().parent
source = root / "data/processed/arrival_candidates"
output = root / "data/processed/dataset/cleaned_arrivals.csv"

output.parent.mkdir(parents=True, exist_ok=True)

rows = []
stats = Counter()

parser = argparse.ArgumentParser()
parser.add_argument("--dates", nargs="+", default=["2026-12-16","2026-12-17"])
for day in parser.parse_args().dates:
    datetime.strptime(day, "%Y-%m-%d")
    path = source / f"arrival_candidates_{day}.csv"

    with path.open(encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            stats["total_candidates"] += 1

            if row["sequence_supported"] != "1":
                stats["unsupported_removed"] += 1
                continue

            row["service_date"] = day
            rows.append(row)

def key(row):
    return (
        row["service_date"],
        row["mode"],
        row["trip_id"],
        row["stop_sequence"]
    )

counts = Counter(key(row) for row in rows)
cleaned = []

for row in rows:
    if counts[key(row)] > 1:
        stats["conflicting_rows_removed"] += 1
        continue

    h, m, s = map(int, row["scheduled_arrival"].split(":"))

    scheduled = datetime.fromisoformat(row["service_date"]).replace(
        tzinfo=ZoneInfo("Europe/Warsaw")
    ) + timedelta(hours=h, minutes=m, seconds=s)

    observed = datetime.fromisoformat(row["observed_near_stop"])
    delay = int((observed - scheduled).total_seconds())

    if delay != int(row["candidate_offset_seconds"]):
        stats["inconsistent_delay_removed"] += 1
        continue

    row["scheduled_datetime"] = scheduled.isoformat()
    row["delay_seconds"] = delay
    cleaned.append(row)

if not cleaned:
    raise RuntimeError("No valid arrival candidates remain.")

cleaned.sort(key=lambda r: r["observed_near_stop"])

with output.open("w", newline="", encoding="utf-8-sig") as f:
    writer = csv.DictWriter(f, fieldnames=list(cleaned[0]))
    writer.writeheader()
    writer.writerows(cleaned)

print("\n=== DATA CLEANING RESULTS ===")
for name, count in stats.items():
    print(name, count)

print("Final dataset rows:", len(cleaned))

print("\n=== RECORDS PER DATE ===")
for day, count in sorted(Counter(r["service_date"] for r in cleaned).items()):
    print(day, count)

print("\n=== TRANSPORT MODES ===")
for mode, count in Counter(r["mode"] for r in cleaned).items():
    print(mode, count)

print("\nOutput:", output)
print("SUCCESS: Combined dataset created.")
