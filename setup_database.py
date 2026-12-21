import csv
import json
import psycopg

from pathlib import Path
from getpass import getpass
from psycopg import sql

ROOT = Path(__file__).resolve().parent

password = getpass("Enter warsaw_app database password: ")

schema = """
CREATE TABLE IF NOT EXISTS scheduled_stops (
    service_date DATE,
    mode TEXT,
    line TEXT,
    brigade TEXT,
    trip_id TEXT,
    direction_id TEXT,
    stop_sequence INTEGER,
    stop_id TEXT,
    stop_name TEXT,
    stop_lat DOUBLE PRECISION,
    stop_lon DOUBLE PRECISION,
    arrival_time TEXT,
    departure_time TEXT
);

CREATE TABLE IF NOT EXISTS arrival_estimates (
    mode TEXT,
    line TEXT,
    brigade TEXT,
    vehicle TEXT,
    trip_id TEXT,
    stop_sequence INTEGER,
    stop_id TEXT,
    stop_name TEXT,
    scheduled_arrival TEXT,
    observed_near_stop TIMESTAMPTZ,
    sample_gap_seconds DOUBLE PRECISION,
    distance_m DOUBLE PRECISION,
    candidate_offset_seconds INTEGER,
    sequence_supported SMALLINT,
    service_date DATE,
    scheduled_datetime TIMESTAMPTZ,
    delay_seconds INTEGER
);

CREATE TABLE IF NOT EXISTS model_dataset (
    service_date DATE,
    scheduled_datetime TIMESTAMPTZ,
    observed_datetime TIMESTAMPTZ,
    trip_id TEXT,
    mode TEXT,
    line TEXT,
    stop_id TEXT,
    direction_id TEXT,
    stop_sequence INTEGER,
    stop_lat DOUBLE PRECISION,
    stop_lon DOUBLE PRECISION,
    scheduled_hour INTEGER,
    minute_sin DOUBLE PRECISION,
    minute_cos DOUBLE PRECISION,
    day_of_week INTEGER,
    delay_seconds INTEGER,
    forecast_temperature_2m DOUBLE PRECISION,
    forecast_relative_humidity_2m DOUBLE PRECISION,
    forecast_precipitation DOUBLE PRECISION,
    forecast_rain DOUBLE PRECISION,
    forecast_snowfall DOUBLE PRECISION,
    forecast_wind_speed_10m DOUBLE PRECISION,
    split TEXT
);

CREATE TABLE IF NOT EXISTS weather_forecasts (
    weather_hour_local TIMESTAMP PRIMARY KEY,
    forecast_temperature_2m DOUBLE PRECISION,
    forecast_relative_humidity_2m DOUBLE PRECISION,
    forecast_precipitation DOUBLE PRECISION,
    forecast_rain DOUBLE PRECISION,
    forecast_snowfall DOUBLE PRECISION,
    forecast_wind_speed_10m DOUBLE PRECISION
);

CREATE TABLE IF NOT EXISTS model_metrics (
    split TEXT,
    model TEXT,
    mae_seconds DOUBLE PRECISION,
    rmse_seconds DOUBLE PRECISION,
    r2 DOUBLE PRECISION,
    PRIMARY KEY (split, model)
);

CREATE INDEX IF NOT EXISTS idx_schedule_route
ON scheduled_stops(service_date, mode, line);

CREATE INDEX IF NOT EXISTS idx_schedule_trip
ON scheduled_stops(service_date, trip_id, stop_sequence);

CREATE INDEX IF NOT EXISTS idx_arrivals_date
ON arrival_estimates(service_date);

CREATE INDEX IF NOT EXISTS idx_dataset_split
ON model_dataset(split);
"""

def copy_csv(cur, table, path):
    with path.open(encoding="utf-8-sig", newline="") as file:
        header = next(csv.reader(file))

    query = sql.SQL(
        "COPY {} ({}) FROM STDIN WITH (FORMAT CSV, HEADER TRUE)"
    ).format(
        sql.Identifier(table),
        sql.SQL(", ").join(map(sql.Identifier, header))
    )

    print("Importing:", path.name, flush=True)

    with path.open(encoding="utf-8-sig", newline="") as file:
        with cur.copy(query) as copy:
            while chunk := file.read(1024 * 1024):
                copy.write(chunk)

with psycopg.connect(
    host="127.0.0.1",
    port=5432,
    dbname="warsaw_transit",
    user="warsaw_app",
    password=password,
    connect_timeout=10
) as conn:

    with conn.cursor() as cur:
        print("Connected to PostgreSQL.")

        for statement in schema.split(";"):
            if statement.strip():
                cur.execute(statement)

        print("Database tables created.")

        cur.execute("""
            TRUNCATE scheduled_stops, arrival_estimates,
            model_dataset, weather_forecasts, model_metrics
        """)

        for day in ("2026-12-16", "2026-12-17"):
            copy_csv(
                cur,
                "scheduled_stops",
                ROOT / f"data/processed/schedules/schedule_{day}.csv"
            )

        copy_csv(
            cur,
            "arrival_estimates",
            ROOT / "data/processed/dataset/cleaned_arrivals.csv"
        )

        copy_csv(
            cur,
            "model_dataset",
            ROOT / "data/processed/dataset/model_dataset.csv"
        )

        weather_path = ROOT / "data/raw/weather/weather_2026-12-16_to_2026-12-17.json"

        with weather_path.open(encoding="utf-8") as file:
            hourly = json.load(file)["hourly"]

        variables = [
            "temperature_2m",
            "relative_humidity_2m",
            "precipitation",
            "rain",
            "snowfall",
            "wind_speed_10m"
        ]

        weather_rows = [
            (
                hour,
                *[
                    hourly[v + "_previous_day1"][i]
                    for v in variables
                ]
            )
            for i, hour in enumerate(hourly["time"])
        ]

        cur.executemany("""
            INSERT INTO weather_forecasts
            VALUES (%s,%s,%s,%s,%s,%s,%s)
        """, weather_rows)

        for split in ("validation", "test"):
            path = ROOT / f"results/{split}_metrics.csv"

            with path.open(encoding="utf-8-sig") as file:
                rows = csv.DictReader(file)

                cur.executemany("""
                    INSERT INTO model_metrics
                    VALUES (%s,%s,%s,%s,%s)
                """, [
                    (
                        split,
                        r["model"],
                        float(r["MAE_seconds"]),
                        float(r["RMSE_seconds"]),
                        float(r["R2"])
                    )
                    for r in rows
                ])

        print("\n=== DATABASE RECORD COUNTS ===")

        for table in [
            "scheduled_stops",
            "arrival_estimates",
            "model_dataset",
            "weather_forecasts",
            "model_metrics"
        ]:
            cur.execute(
                sql.SQL("SELECT COUNT(*) FROM {}").format(
                    sql.Identifier(table)
                )
            )

            print(table, ":", cur.fetchone()[0])

    conn.commit()

print("\nSUCCESS: PostgreSQL data import completed.")
