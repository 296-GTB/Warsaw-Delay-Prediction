# Warsaw Public Transport Delay Prediction

This project explores whether timetable, route, stop, time and weather information can help estimate delays for buses and trams in Warsaw. It combines timetable data with vehicle GPS observations, builds estimated stop-arrival records, trains regression models and presents route predictions in a local dashboard.

## How the prototype works

The scripts prepare GTFS schedules, collect GPS positions, match observations to scheduled stops, estimate arrival delays, add weather and timetable features, and compare several models. PostgreSQL stores data used by the API and dashboard.

The repository includes training scripts for XGBoost, LightGBM and LSTM, baseline comparisons, a FastAPI application and two frontend pages. The dashboard presents route predictions; the live page shows recent vehicle positions when the collector is running.

## Data and target

The project uses Warsaw timetable data, vehicle-position reports from the Warsaw API and weather forecasts from Open-Meteo. The target is delay in seconds, calculated using an estimated observed stop time and the scheduled arrival time.

These labels are GPS-derived estimates, not verified arrival records. Event information described in the project proposal is not currently part of the implemented feature set.

## Current evaluation

The latest test comparison is in `results/test_metrics.csv`. XGBoost currently has the lowest listed test MAE, about 95.8 seconds, with a test R² of about 0.097. These are preliminary results from a limited collection period, not evidence of production-level accuracy. See `results/README.md` for the full comparison and metric notes.

## Local setup

The project was developed with Python 3.11 and PostgreSQL. From the project root, create and activate a virtual environment, then install the packages:

    py -3.11 -m venv .venv
    .\.venv\Scripts\Activate.ps1
    python -m pip install -r requirements.txt

Set database configuration and required credentials as environment variables before running the relevant scripts. Collectors need a Warsaw API token; the application needs database access. Never put passwords or tokens in source files or commits.

Start the local API with:

    python -m uvicorn api:app --host 127.0.0.1 --port 8000

Then open `http://127.0.0.1:8000/dashboard`. The GPS collector runs separately and must be started in its own terminal when live positions are needed.

## Data and model files

Raw and processed data, virtual environments and trained model artifacts are excluded from GitHub. Each team member must prepare local data and model files using the project scripts or the team’s setup instructions. Do not upload API credentials or database passwords.

## Academic project and contributions

The Proposed Solution section, gap-to-solution mapping and references are maintained in the team’s Overleaf project. The paper should distinguish implemented work, planned work and measured results.

Aayrish Sandhu has contributed approximately half of the current implementation, including the initial end-to-end prototype and integration. The team should document each member’s further contributions as responsibilities are agreed and completed.
