# Warsaw 3D dashboard

Explore three simulated journeys through central Warsaw on tram lines 9 and 18 and bus line 175. The dashboard runs independently of the FastAPI app, GPS collector and database.

## Run locally

Use Node.js 24 and npm. From the repository root, run

```sh
cd frontend/dashboard-3d
npm ci
npm run dev
```

Open [the dashboard](http://127.0.0.1:8126/) in a WebGL 2 browser. If the port is occupied, use the URL printed by Vite. To test the static build, run `npm run build` followed by `npm run preview`.

## Explore

- Select a line in the journey panel or switch to **Network** to see all three routes.
- Choose **Orbit** or **Chase** to follow a vehicle. Drag the map to pan, right-drag to rotate and scroll to zoom.
- Select a stop on the timeline to pause there. Enable **Delay profile** to compare delays by height along the route.
- Expand the vehicle preview and select **Exploded view** to inspect the model.

## Data

The map uses schematic connections between stops. Vehicle IDs, positions, times and delays are simulated. For live GPS data, use the existing [live dashboard](../README.md).

**Analysis** displays the repository's [test metrics](../../results/test_metrics.csv). Development and production builds copy this CSV into the local public directory. Restart the dev server or rebuild after updating the CSV.

The local geometry in `public/city.json` is derived from [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) via [OpenFreeMap](https://openfreemap.org/), using the [OpenMapTiles](https://openmaptiles.org/) schema. The geometry is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Coordinates are local offsets in metres from 52.23° N, 21.0118° E. Building heights and road widths are approximate.
