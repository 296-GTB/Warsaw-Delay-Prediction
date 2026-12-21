import csv
import json
import shutil
import zipfile
import subprocess
import sys

from datetime import datetime
from zoneinfo import ZoneInfo
from pathlib import Path
from urllib.request import urlopen
from urllib.parse import urlencode
from psycopg import sql
from database import connect

ROOT = Path(__file__).resolve().parent

day = datetime.now(ZoneInfo("Europe/Warsaw")).date().isoformat()

gtfs_root = ROOT / "data/raw/gtfs"
gtfs_folder = gtfs_root / day
archive = gtfs_root / f"warsaw_{day}.zip"

gtfs_folder.mkdir(parents=True, exist_ok=True)

print("Service date:", day)

if not archive.exists():
    print("Downloading today's GTFS timetable...", flush=True)

    temporary = archive.with_suffix(".tmp")

    with urlopen("https://mkuran.pl/gtfs/warsaw.zip", timeout=120) as response:
        with temporary.open("wb") as file:
            shutil.copyfileobj(response, file)

    with zipfile.ZipFile(temporary) as zipped:
        if zipped.testzip() is not None:
            raise RuntimeError("Downloaded archive is damaged.")

    temporary.replace(archive)

with zipfile.ZipFile(archive) as zipped:
    for name in [
        "routes.txt",
        "trips.txt",
        "stops.txt",
        "stop_times.txt",
        "calendar_dates.txt",
        "frequencies.txt"
    ]:
        zipped.extract(name, gtfs_folder)

subprocess.run([
    sys.executable,
    str(ROOT / "prepare_gtfs.py"),
    "--date", day,
    "--feed-date", day
], check=True)

variables = [
    "temperature_2m",
    "relative_humidity_2m",
    "precipitation",
    "rain",
    "snowfall",
    "wind_speed_10m"
]

params = {
    "latitude": 52.2297,
    "longitude": 21.0122,
    "start_date": day,
    "end_date": day,
    "hourly": ",".join(v + "_previous_day1" for v in variables),
    "timezone": "Europe/Warsaw"
}

print("Downloading weather forecasts...", flush=True)

url = (
    "https://previous-runs-api.open-meteo.com/v1/forecast?"
    + urlencode(params)
)

with urlopen(url, timeout=60) as response:
    weather = json.load(response)

weather_folder = ROOT / "data/raw/weather"
weather_folder.mkdir(parents=True, exist_ok=True)

with (weather_folder / f"weather_{day}.json").open(
    "w", encoding="utf-8"
) as file:
    json.dump(weather, file, indent=2)

hourly = weather["hourly"]

weather_rows = [
    (
        hour,
        *[hourly[v + "_previous_day1"][i] for v in variables]
    )
    for i, hour in enumerate(hourly["time"])
]

if not weather_rows or any(
    value is None
    for row in weather_rows
    for value in row
):
    raise RuntimeError("Weather coverage is incomplete.")

schedule = ROOT / f"data/processed/schedules/schedule_{day}.csv"

with schedule.open(encoding="utf-8-sig", newline="") as file:
    header = next(csv.reader(file))

query = sql.SQL(
    "COPY scheduled_stops ({}) FROM STDIN WITH (FORMAT CSV, HEADER TRUE)"
).format(
    sql.SQL(", ").join(map(sql.Identifier, header))
)

with connect() as conn:
    with conn.cursor() as cur:

        cur.execute(
            "DELETE FROM scheduled_stops WHERE service_date = %s",
            (day,)
        )

        print("Importing today's timetable...", flush=True)

        with schedule.open(encoding="utf-8-sig", newline="") as file:
            with cur.copy(query) as copy:
                while chunk := file.read(1024 * 1024):
                    copy.write(chunk)

        cur.execute(
            "SELECT COUNT(*) FROM scheduled_stops WHERE service_date = %s",
            (day,)
        )

        count = cur.fetchone()[0]

        if not count:
            raise RuntimeError("Today's timetable contains no records.")

        cur.executemany("""
            INSERT INTO weather_forecasts
            VALUES (%s,%s,%s,%s,%s,%s,%s)
            ON CONFLICT (weather_hour_local)
            DO UPDATE SET
                forecast_temperature_2m = EXCLUDED.forecast_temperature_2m,
                forecast_relative_humidity_2m = EXCLUDED.forecast_relative_humidity_2m,
                forecast_precipitation = EXCLUDED.forecast_precipitation,
                forecast_rain = EXCLUDED.forecast_rain,
                forecast_snowfall = EXCLUDED.forecast_snowfall,
                forecast_wind_speed_10m = EXCLUDED.forecast_wind_speed_10m
        """, weather_rows)

        print("\n=== TODAY'S DATA ===")
        print("Date:", day)
        print("Scheduled stops:", count)
        print("Weather hours:", len(weather_rows))

print("SUCCESS: Today's timetable and weather imported.")
