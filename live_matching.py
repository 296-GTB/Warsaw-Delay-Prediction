import math

from collections import defaultdict, Counter
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from database import fetch_records

WARSAW = ZoneInfo("Europe/Warsaw")

def normalize(value):
    value = str(value or "").strip()
    return str(int(value)) if value.isdigit() else value

def distance(a, b, c, d):
    return math.hypot((a-c)*111200, (b-d)*68000)

def match_route(day, mode, line):
    now = datetime.now(WARSAW)

    if day != now.date().isoformat() or now.hour < 3:
        return []

    midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)

    stops = fetch_records("""
        SELECT * FROM scheduled_stops
        WHERE service_date = %s AND mode = %s AND line = %s
    """, (day, mode, line))

    schedules = defaultdict(list)

    for stop in stops:
        brigade = normalize(stop["brigade"])

        if stop["stop_sequence"] == 0:
            continue

        h, m, s = map(int, stop["arrival_time"].split(":"))

        stop["scheduled"] = midnight + timedelta(
            hours=h, minutes=m, seconds=s
        )

        schedules[brigade].append(stop)

    observations = fetch_records("""
        SELECT * FROM gps_observations
        WHERE mode = %s AND line = %s
          AND observed_at >= NOW() - INTERVAL '25 minutes'
          AND observed_at <= NOW() + INTERVAL '30 seconds'
        ORDER BY vehicle, observed_at
    """, (mode, line))

    vehicles = defaultdict(list)

    for observation in observations:
        vehicles[observation["vehicle"]].append(observation)

    matches = []

    for vehicle, history in vehicles.items():

        if (now - history[-1]["observed_at"]).total_seconds() > 180:
            continue

        events = []
        seen = set()

        for previous, current in zip(history, history[1:]):

            brigade = normalize(current["brigade"])

            if not brigade or brigade != normalize(previous["brigade"]):
                continue

            gap = (
                current["observed_at"] - previous["observed_at"]
            ).total_seconds()

            if not 0 < gap <= 90:
                continue

            movement = distance(
                previous["latitude"], previous["longitude"],
                current["latitude"], current["longitude"]
            )

            if movement / gap > 35:
                continue

            candidates = []

            for stop in schedules.get(brigade) or schedules.get("", []):

                offset = (
                    current["observed_at"] - stop["scheduled"]
                ).total_seconds()

                if abs(offset) > (1800 if normalize(stop["brigade"]) else 150):
                    continue

                d = distance(
                    current["latitude"], current["longitude"],
                    stop["stop_lat"], stop["stop_lon"]
                )

                if d > 35:
                    continue

                old_distance = distance(
                    previous["latitude"], previous["longitude"],
                    stop["stop_lat"], stop["stop_lon"]
                )

                if old_distance <= 60:
                    continue

                candidates.append((stop, offset, d))

            if len(candidates) != 1:
                continue

            stop, offset, d = candidates[0]

            key = (stop["trip_id"], stop["stop_sequence"])

            if key in seen:
                continue

            seen.add(key)

            events.append({
                "trip_id": stop["trip_id"],
                "stop_sequence": stop["stop_sequence"],
                "stop_name": stop["stop_name"],
                "vehicle": vehicle,
                "mode": mode,
                "line": line,
                "brigade": brigade,
                "observed_at": current["observed_at"].isoformat(),
                "delay_seconds": round(offset, 1),
                "distance_m": round(d, 1)
            })

        if len(events) < 2:
            continue

        a, b = events[-2:]

        sequence_gap = b["stop_sequence"] - a["stop_sequence"]

        elapsed = (
            datetime.fromisoformat(b["observed_at"]) -
            datetime.fromisoformat(a["observed_at"])
        ).total_seconds()

        age = (
            now - datetime.fromisoformat(b["observed_at"])
        ).total_seconds()

        if (
            a["trip_id"] == b["trip_id"]
            and 1 <= sequence_gap <= 5
            and 0 < elapsed <= 900
            and -30 <= age <= 600
            and b["brigade"] == normalize(history[-1]["brigade"])
        ):
            matches.append(b)

    counts = Counter(m["trip_id"] for m in matches)

    return [
        m for m in matches
        if counts[m["trip_id"]] == 1
    ]
