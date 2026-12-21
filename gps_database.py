from datetime import datetime
from zoneinfo import ZoneInfo
from database import connect

WARSAW = ZoneInfo("Europe/Warsaw")

def initialize_gps_database():
    with connect() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                CREATE TABLE IF NOT EXISTS gps_observations (
                    mode TEXT NOT NULL,
                    line TEXT NOT NULL,
                    brigade TEXT,
                    vehicle TEXT NOT NULL,
                    latitude DOUBLE PRECISION NOT NULL,
                    longitude DOUBLE PRECISION NOT NULL,
                    observed_at TIMESTAMPTZ NOT NULL,
                    collected_at TIMESTAMPTZ NOT NULL,
                    PRIMARY KEY (mode, vehicle, observed_at)
                )
            """)

            cur.execute("""
                CREATE INDEX IF NOT EXISTS idx_gps_latest
                ON gps_observations(mode, observed_at DESC)
            """)

    print("GPS database ready.", flush=True)

def save_positions(mode, records, collected_at):
    values = []
    rejected = 0

    for record in records:
        try:
            lat = float(record["Lat"])
            lon = float(record["Lon"])

            if not (52.0 < lat < 52.6 and 20.5 < lon < 21.6):
                rejected += 1
                continue

            observed = datetime.fromisoformat(record["Time"])

            if observed.tzinfo is None:
                observed = observed.replace(tzinfo=WARSAW)

            line = str(record["Lines"]).strip()
            vehicle = str(record["VehicleNumber"]).strip()
            brigade = str(record["Brigade"]).strip()

            if not line or not vehicle:
                rejected += 1
                continue

            values.append((
                mode, line, brigade, vehicle,
                lat, lon, observed, collected_at
            ))

        except (ValueError, KeyError, TypeError):
            rejected += 1

    with connect() as conn:
        with conn.cursor() as cur:
            cur.executemany("""
                INSERT INTO gps_observations (
                    mode, line, brigade, vehicle,
                    latitude, longitude, observed_at, collected_at
                )
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s)
                ON CONFLICT (mode, vehicle, observed_at)
                DO NOTHING
            """, values)

            inserted = cur.rowcount

    return inserted, rejected
