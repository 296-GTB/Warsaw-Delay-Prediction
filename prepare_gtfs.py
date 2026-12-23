import csv
import argparse
from pathlib import Path
from datetime import date

parser = argparse.ArgumentParser()
parser.add_argument("--date", default=date.today().isoformat())
parser.add_argument("--feed-date", default=None)
args = parser.parse_args()

day = args.date
root = Path(__file__).resolve().parent
gtfs = root / "data" / "raw" / "gtfs" / (args.feed_date or ("ztm_" + day))
output = root / "data" / "processed" / "schedules"
output.mkdir(parents=True, exist_ok=True)

def read_csv(name):
    with open(gtfs / name, encoding="utf-8-sig", newline="") as f:
        yield from csv.DictReader(f)

def normalize(value):
    value = value.strip()
    return str(int(value)) if value.isdigit() else value

service_date = day.replace("-", "")

weekday = ("monday","tuesday","wednesday","thursday","friday","saturday","sunday")[date.fromisoformat(day).weekday()]
services = set()
if (gtfs / "calendar.txt").exists():
    services = {r["service_id"] for r in read_csv("calendar.txt")
                if r["start_date"] <= service_date <= r["end_date"] and r[weekday] == "1"}
if (gtfs / "calendar_dates.txt").exists():
    for row in read_csv("calendar_dates.txt"):
        if row["date"] == service_date:
            if row["exception_type"] == "1":
                services.add(row["service_id"])
            elif row["exception_type"] == "2":
                services.discard(row["service_id"])
if not services:
    raise RuntimeError(f"No active ZTM services for {day}")

print("Active service IDs:", sorted(services))

routes = {
    r["route_id"]: r
    for r in read_csv("routes.txt")
    if r["route_type"] in ("0", "3")
}

frequency_trips = {
    r["trip_id"] for r in read_csv("frequencies.txt")
} if (gtfs / "frequencies.txt").exists() else set()

trips = {
    r["trip_id"]: r
    for r in read_csv("trips.txt")
    if r["service_id"] in services
    and r["route_id"] in routes
    and r["trip_id"] not in frequency_trips
}

stops = {
    r["stop_id"]: r
    for r in read_csv("stops.txt")
}

print("Active bus and tram lines:", len({routes[t["route_id"]]["route_short_name"] for t in trips.values()}))
print("Active scheduled trips:", len(trips))
print("Available stops:", len(stops))

fields = [
    "service_date", "mode", "line", "brigade",
    "trip_id", "direction_id", "stop_sequence",
    "stop_id", "stop_name", "stop_lat", "stop_lon",
    "arrival_time", "departure_time"
]

destination = output / f"schedule_{day}.csv"
count = 0

print("Processing stop_times.txt...", flush=True)

with open(destination.with_suffix(".tmp"), "w", encoding="utf-8", newline="") as f:
    writer = csv.DictWriter(f, fieldnames=fields)
    writer.writeheader()

    for row in read_csv("stop_times.txt"):
        trip = trips.get(row["trip_id"])

        if trip is None:
            continue

        route = routes[trip["route_id"]]
        stop = stops.get(row["stop_id"])

        if stop is None:
            continue

        writer.writerow({
            "service_date": day,
            "mode": "tram" if route["route_type"] == "0" else "bus",
            "line": route["route_short_name"],
            "brigade": normalize(trip.get("block_short_name", "")),
            "trip_id": row["trip_id"],
            "direction_id": trip["direction_id"],
            "stop_sequence": row["stop_sequence"],
            "stop_id": row["stop_id"],
            "stop_name": stop["stop_name"],
            "stop_lat": stop["stop_lat"],
            "stop_lon": stop["stop_lon"],
            "arrival_time": row["arrival_time"],
            "departure_time": row["departure_time"]
        })

        count += 1

print("Scheduled stop records:", count)
print("File saved:", destination)

if count == 0:
    raise RuntimeError("No matching scheduled stops found")

destination.with_suffix(".tmp").replace(destination)
print("SUCCESS: Daily timetable prepared")

