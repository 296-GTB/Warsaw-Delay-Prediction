import csv
import json
from pathlib import Path
from datetime import datetime
from official_weather import forecast

root = Path(__file__).resolve().parent

source = root / "data/processed/dataset/cleaned_arrivals.csv"
output = root / "data/processed/dataset/arrivals_with_weather.csv"
raw = root / "data/raw/weather"

raw.mkdir(parents=True, exist_ok=True)

with source.open(encoding="utf-8-sig") as f:
    rows = list(csv.DictReader(f))

weather = {}
for day in sorted({row["scheduled_datetime"][:10] for row in rows}):
    weather.update(forecast(day))
(raw / "noaa" / "training.json").write_text(json.dumps(weather, indent=2), encoding="utf-8")

matched = 0
missing = 0

for row in rows:
    scheduled = datetime.fromisoformat(row["scheduled_datetime"])

    hour = scheduled.strftime("%Y-%m-%dT%H:00")
    values = weather.get(hour)

    if values is None or any(v is None for v in values.values()):
        missing += 1
        continue

    row.update(values)
    matched += 1

print("\n=== WEATHER INTEGRATION ===")
print("Weather hours downloaded:", len(weather))
print("Arrival records:", len(rows))
print("Successfully matched:", matched)
print("Missing weather:", missing)

if missing:
    raise RuntimeError("Weather coverage is incomplete.")

with output.open("w", newline="", encoding="utf-8-sig") as f:
    writer = csv.DictWriter(f, fieldnames=list(rows[0]))
    writer.writeheader()
    writer.writerows(rows)

print("Output:", output)
print("SUCCESS: Weather integration completed.")
