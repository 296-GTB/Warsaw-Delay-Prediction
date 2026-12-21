import csv
import json
from pathlib import Path
from datetime import datetime
from urllib.request import urlopen
from urllib.parse import urlencode

root = Path(__file__).resolve().parent

source = root / "data/processed/dataset/cleaned_arrivals.csv"
output = root / "data/processed/dataset/arrivals_with_weather.csv"
raw = root / "data/raw/weather"

raw.mkdir(parents=True, exist_ok=True)

variables = [
    "temperature_2m",
    "relative_humidity_2m",
    "precipitation",
    "rain",
    "snowfall",
    "wind_speed_10m"
]

requested = [v + "_previous_day1" for v in variables]

params = {
    "latitude": 52.2297,
    "longitude": 21.0122,
    "start_date": "2026-12-16",
    "end_date": "2026-12-17",
    "hourly": ",".join(requested),
    "timezone": "Europe/Warsaw"
}

url = (
    "https://previous-runs-api.open-meteo.com/v1/forecast?"
    + urlencode(params)
)

print("Downloading Warsaw weather forecasts...")

with urlopen(url, timeout=60) as response:
    data = json.load(response)

with (raw / "weather_2026-12-16_to_2026-12-17.json").open(
    "w", encoding="utf-8"
) as f:
    json.dump(data, f, indent=2)

hourly = data["hourly"]

weather = {
    hour: {
        "forecast_" + v: hourly[v + "_previous_day1"][i]
        for v in variables
    }
    for i, hour in enumerate(hourly["time"])
}

with source.open(encoding="utf-8-sig") as f:
    rows = list(csv.DictReader(f))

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
