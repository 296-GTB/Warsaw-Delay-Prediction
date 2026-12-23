import json
import math
import joblib
import numpy as np
import pandas as pd

from pathlib import Path
from database import fetch_records, fetch_frame
from datetime import datetime, timedelta, timezone
from fastapi import FastAPI, HTTPException
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent

app = FastAPI(
    title="Warsaw Public Transport Delay Prediction",
    version="1.0"
)

with (ROOT / "models/selected_model.json").open() as f:
    selected = json.load(f)["selected_ml_model"]

print("Loading selected model:", selected)

if selected == "LSTM":
    import torch
    from train_lstm import DelayLSTM

    config = joblib.load(ROOT / "models/lstm_config.joblib")

    model = DelayLSTM(
        config["sizes"],
        len(config["numeric"])
    )

    model.load_state_dict(
        torch.load(ROOT / "models/lstm.pt", map_location="cpu", weights_only=True)
    )

    model.eval()
else:
    bundle = joblib.load(
        ROOT / f"models/{selected.lower()}.joblib"
    )

    model = bundle["model"]

def forecast_hours(day):
    # Read the current import, including GTFS stop times after midnight.
    start = datetime.fromisoformat(day)
    hours = {}
    for row in fetch_records(
        "SELECT * FROM weather_forecasts WHERE weather_hour_local >= %s AND weather_hour_local < %s",
        (start, start + timedelta(days=2)),
    ):
        hour = row.pop("weather_hour_local")
        hours[hour.strftime("%Y-%m-%dT%H:00")] = row
    return hours

def seconds(value):
    h, m, s = map(int, value.split(":"))
    return h * 3600 + m * 60 + s

def validate_day(day):
    try:
        return datetime.strptime(day, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(400, "Invalid service date")

@app.get("/")
def home():
    return {
        "project": "Warsaw Public Transport Delay Prediction",
        "model": selected,
        "status": "online",
        "data_source": "PostgreSQL - archived timetable and weather forecasts"
    }

@app.get("/api/health")
def health():
    fetch_records("SELECT 1")
    return {
        "status": "healthy",
        "model": selected,
        "database": "PostgreSQL connected"
    }

@app.get("/api/dates")
def dates():
    rows = fetch_records(
        "SELECT DISTINCT service_date FROM scheduled_stops ORDER BY service_date"
    )
    return [r["service_date"].isoformat() for r in rows]

@app.get("/api/routes")
def routes(day: str, mode: str):
    rows = fetch_records(
        '''SELECT DISTINCT line FROM scheduled_stops
           WHERE service_date = %s AND mode = %s
           ORDER BY line''',
        (validate_day(day), mode)
    )

    return [r["line"] for r in rows]

@app.get("/api/trips")
def trips(day: str, mode: str, line: str):
    df = fetch_frame(
        '''SELECT trip_id, stop_sequence, stop_name, departure_time
           FROM scheduled_stops
           WHERE service_date = %s AND mode = %s AND line = %s
           ORDER BY trip_id, stop_sequence''',
        (validate_day(day), mode, line)
    )

    if df.empty:
        return []

    output = []

    for trip_id, group in df.groupby("trip_id"):
        first = group.iloc[0]
        last = group.iloc[-1]

        output.append({
            "trip_id": trip_id,
            "departure": first["departure_time"],
            "origin": first["stop_name"],
            "destination": last["stop_name"]
        })

    return sorted(output, key=lambda x: seconds(x["departure"]))

@app.get("/api/metrics")
def metrics():
    output = {"selected_model": selected}

    for split in ("validation", "test"):
        output[split] = fetch_records(
            '''SELECT model,
               mae_seconds AS "MAE_seconds",
               rmse_seconds AS "RMSE_seconds",
               r2 AS "R2"
               FROM model_metrics
               WHERE split = %s
               ORDER BY mae_seconds''',
            (split,)
        )

    return output

@app.get("/api/predict")
def predict(day: str, trip_id: str):
    trip = fetch_frame(
        '''SELECT * FROM scheduled_stops
           WHERE service_date = %s AND trip_id = %s
           ORDER BY stop_sequence''',
        (validate_day(day), trip_id)
    ).reset_index(drop=True)

    if trip.empty:
        raise HTTPException(404, "Trip not found")

    weather = forecast_hours(day)
    features = []
    contexts = []
    output = []
    valid_positions = []

    for i, row in trip.iterrows():
        scheduled = datetime.fromisoformat(day).replace(
            tzinfo=ZoneInfo("Europe/Warsaw")
        ) + timedelta(seconds=seconds(row["arrival_time"]))

        output.append({
            "stop_name": row["stop_name"],
            "stop_id": row["stop_id"],
            "stop_sequence": int(row["stop_sequence"]),
            "latitude": float(row["stop_lat"]),
            "longitude": float(row["stop_lon"]),
            "scheduled_arrival": scheduled.isoformat(),
            "predicted_delay_seconds": None,
            "predicted_arrival": None
        })

        w = weather.get(scheduled.strftime("%Y-%m-%dT%H:00"))

        if row["stop_sequence"] == 0:
            continue

        if w is None or any(v is None for v in w.values()):
            continue

        minute = scheduled.hour * 60 + scheduled.minute
        angle = 2 * math.pi * minute / 1440

        entry = {
            "mode": row["mode"],
            "line": row["line"],
            "stop_id": row["stop_id"],
            "direction_id": row["direction_id"] or "unknown",
            "stop_sequence": row["stop_sequence"],
            "stop_lat": row["stop_lat"],
            "stop_lon": row["stop_lon"],
            "scheduled_hour": scheduled.hour,
            "minute_sin": math.sin(angle),
            "minute_cos": math.cos(angle),
            "day_of_week": scheduled.weekday(),
            **w
        }

        features.append(entry)
        valid_positions.append(i)

        if selected == "LSTM":
            context = np.zeros((5, 5), dtype=np.float32)

            recent = trip.iloc[max(0, i-4):i+1]

            for j, (_, previous) in enumerate(
                recent.iterrows(), start=5-len(recent)
            ):
                context[j] = [
                    (previous["stop_lat"] - 52.23) / 0.2,
                    (previous["stop_lon"] - 21.01) / 0.2,
                    previous["stop_sequence"] / 100,
                    (seconds(previous["arrival_time"]) -
                     seconds(row["arrival_time"])) / 3600,
                    1.0
                ]

            contexts.append(context)

    if features:
        x = pd.DataFrame(features)

        if selected == "LSTM":
            cats = np.column_stack([
                pd.Categorical(
                    x[c],
                    categories=config["category_map"][c]
                ).codes.astype(np.int64) + 1
                for c in config["categorical"]
            ])

            nums = config["scaler"].transform(
                x[config["numeric"]]
            ).astype(np.float32)

            with torch.no_grad():
                predictions = model(
                    torch.from_numpy(np.stack(contexts)),
                    torch.from_numpy(cats),
                    torch.from_numpy(nums)
                ).numpy() * config["target_scale"]

        else:
            x = x[bundle["features"]].copy()

            for c in bundle["categorical"]:
                x[c] = pd.Categorical(
                    x[c],
                    categories=bundle["category_map"][c]
                )

            predictions = model.predict(x)

        for pos, delay in zip(valid_positions, predictions):
            delay = round(float(delay), 1)

            scheduled = datetime.fromisoformat(
                output[pos]["scheduled_arrival"]
            )

            output[pos]["predicted_delay_seconds"] = delay
            output[pos]["predicted_arrival"] = (
                scheduled + timedelta(seconds=delay)
            ).isoformat()

    live = next(
        (
            m for m in match_route(
                day, trip.iloc[0]["mode"], trip.iloc[0]["line"]
            )
            if m["trip_id"] == trip_id
        ),
        None
    )

    for stop in output:
        stop["live_adjusted_arrival"] = None
        stop["live_adjusted_delay_seconds"] = None

    if live:
        matched = next(
            (
                s for s in output
                if s["stop_sequence"] == live["stop_sequence"]
            ),
            None
        )

        if matched and matched["predicted_delay_seconds"] is not None:

            correction = (
                live["delay_seconds"] -
                matched["predicted_delay_seconds"]
            )

            live["correction_seconds"] = round(correction, 1)

            for stop in output:
                if (
                    stop["stop_sequence"] <= live["stop_sequence"]
                    or stop["predicted_delay_seconds"] is None
                ):
                    continue

                adjusted_delay = round(
                    stop["predicted_delay_seconds"] + correction, 1
                )

                adjusted_arrival = datetime.fromisoformat(
                    stop["scheduled_arrival"]
                ) + timedelta(seconds=adjusted_delay)

                if adjusted_arrival > datetime.now(timezone.utc):
                    stop["live_adjusted_delay_seconds"] = adjusted_delay
                    stop["live_adjusted_arrival"] = adjusted_arrival.isoformat()

    return {
        "model": selected,
        "trip_id": trip_id,
        "mode": trip.iloc[0]["mode"],
        "line": trip.iloc[0]["line"],
        "data_source": "schedule-based predictions with optional GPS adjustment",
        "live_observation": live,
        "stops": output
    }

from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

app.mount("/vendor", StaticFiles(directory=ROOT / "frontend/vendor"), name="vendor")

@app.get("/dashboard")
def dashboard():
    return FileResponse(
        ROOT / "frontend/index.html",
        media_type="text/html"
    )

@app.get("/api/live-vehicles")
def live_vehicles(mode: str = "all", line: str = ""):
    records = fetch_records("""
        SELECT DISTINCT ON (mode, vehicle)
            mode, line, brigade, vehicle,
            latitude, longitude, observed_at, collected_at
        FROM gps_observations
        WHERE observed_at >= NOW() - INTERVAL '5 minutes'
          AND observed_at <= NOW() + INTERVAL '30 seconds'
          AND collected_at >= NOW() - INTERVAL '5 minutes'
        ORDER BY mode, vehicle, observed_at DESC
    """)

    if mode != "all":
        records = [r for r in records if r["mode"] == mode]

    if line:
        records = [r for r in records if r["line"] == line]

    return {
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "total": len(records),
        "buses": sum(r["mode"] == "bus" for r in records),
        "trams": sum(r["mode"] == "tram" for r in records),
        "vehicles": records
    }

@app.get("/live")
def live_dashboard():
    return FileResponse(
        ROOT / "frontend/live.html",
        media_type="text/html"
    )

from live_matching import match_route

@app.get("/api/active-trips")
def active_trips(day: str, mode: str, line: str):

    validate_day(day)

    matches = match_route(day, mode, line)

    return {
        "service_date": day,
        "mode": mode,
        "line": line,
        "matched_journeys": len(matches),
        "trips": matches
    }
