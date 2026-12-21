import json
from gps_database import initialize_gps_database, save_positions
import time
import gzip
import getpass
import argparse
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError

URL = "https://dane.um.warszawa.pl/api/action/get_ztm_lokalizacja_pojazdow"
ROOT = Path(__file__).resolve().parent / "data" / "raw" / "gps"

parser = argparse.ArgumentParser()
parser.add_argument("--once", action="store_true")
args = parser.parse_args()

import os
token = os.environ["WARSAW_API_TOKEN"].strip()
initialize_gps_database()

def collect(mode, vehicle_type):
    request = Request(
        URL,
        data=json.dumps({"type": vehicle_type}).encode(),
        headers={
            "Authorization": token,
            "Content-Type": "application/json"
        },
        method="POST"
    )

    with urlopen(request, timeout=30) as response:
        records = json.load(response)

    if isinstance(records, dict):
        records = records.get("result")

    required = {
        "Lines", "Brigade", "VehicleNumber",
        "Lat", "Lon", "Time"
    }

    if not isinstance(records, list) or not all(
        isinstance(r, dict) and required <= r.keys()
        for r in records
    ):
        raise ValueError("Unexpected API response")

    now = datetime.now(timezone.utc)
    folder = ROOT / now.strftime("%Y-%m-%d")
    folder.mkdir(parents=True, exist_ok=True)

    file = folder / f"{mode}_{now:%H}.jsonl.gz"

    snapshot = {
        "collected_at_utc": now.isoformat(),
        "mode": mode,
        "records": records
    }

    with gzip.open(file, "at", encoding="utf-8") as f:
        f.write(json.dumps(snapshot) + "\n")

    inserted, rejected = save_positions(mode, records, now)

    print(
        f"{now:%H:%M:%S} UTC | {mode}: "
        f"{len(records)} raw observations | "
        f"{inserted} new database records | "
        f"{rejected} rejected",
        flush=True
    )

try:
    while True:
        try:
            collect("bus", 1)
            collect("tram", 2)

            if args.once:
                break

            time.sleep(30)

        except HTTPError as e:
            print("HTTP error:", e.code)
            if args.once or e.code in (401, 403):
                break
            time.sleep(120)

        except Exception as e:
            print("Collection failed:", type(e).__name__)
            if args.once:
                break
            time.sleep(120)

except KeyboardInterrupt:
    print("Collector stopped. Saved data retained.")

