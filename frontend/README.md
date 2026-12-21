# Frontend

This folder contains the browser interface for the Warsaw delay prediction prototype.

- `index.html` is the route and journey dashboard. It presents model predictions and route information.
- `live.html` displays recent bus and tram positions on a map when the API and GPS collector are available.

The pages are served by the FastAPI application. Start the API from the project root, then open `http://127.0.0.1:8000/dashboard`. The live view depends on recent GPS data in the database, so it may show fewer or no vehicles when the collector is stopped or data is unavailable.

This is a project prototype. Its predictions are estimates, not official transport information.
