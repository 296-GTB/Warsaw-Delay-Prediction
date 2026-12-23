# Warsaw Transit · 3D route explorer

Browse Warsaw and the surrounding municipalities, inspect vehicles and replay a representative trip. This standalone WebGL 2 dashboard runs independently of the FastAPI app, GPS collector and database.

## Run locally

Use Node.js 24, npm and Git. From the repository root run

```sh
cd frontend/dashboard-3d
npm ci
npm test
npm run dev
```

Open [the dashboard](http://127.0.0.1:8126/) or the URL Vite prints. The bundled archives in assets/ are checked and expanded locally on first use. Production builds use npm run build followed by npm run preview. The compiled viewer needs no internet by default. Layers → Online imagery enables additional GUGiK tiles.

## Explore

- **Network** shows lines by mode, number, stop or operator. Select **Zone 1** or **Zone 2** for WTP lines serving that zone. Each matching line retains its full course across the boundary. Choose **Both zones** to include regional trains.
- **Journey** lets you change direction, select a stop pattern, frame the full line, jump to a stop and scrub through the timetable. **Chase** follows the selected vehicle. Drag to pan, right-drag to rotate and scroll to zoom.
- **Map layers** controls buildings, trees, street traffic, aerial imagery, labels and fare outlines. The lighting button switches between day and night.
- **Inspect vehicle** opens the studio. Drag to rotate, scroll to zoom, try **Cab**, **Roof** or **Exploded view** and use **Save GLB** for the assembled vehicle. **Change model** cycles through the available variants for the transport mode. The models approximate exterior shapes and liveries. The GLB contains the meshes and textures, while the animated reflections and lighting run inside the dashboard.

## Coverage and checks

See [sources, licences and limitations](atlas/DATA.md). This viewer shows a snapshot. Running the daily PostgreSQL importer does not rewrite it. Simulation mode does not request GPS or weather. The Analysis panel contains historical results from the original dataset. Live GPS and estimates are separate [FastAPI pages](../README.md).

The route test evaluates each variant at every platform and between stops, checks timetable order, and checks coverage and coordinates. Run npm test after each rebuild.

## Rebuilding the December snapshot

Use Python 3.11 in a virtual environment and an empty working directory outside the repository. The example uses /tmp/warsaw-inputs. First run npm test so that public/data contains the included GUGiK survey. The download checks every input against [the pinned manifest](scripts/official/sources.json). Some publisher URLs rotate. If a hash changes, use the corresponding archived release or review the new input and update the manifest, timetable readers, tests and coverage notes. Use a fresh cache for every release.

    python -m pip install -r scripts/official/requirements.txt
    python scripts/official/download.py /tmp/warsaw-inputs
    python scripts/official/ztm.py /tmp/warsaw-inputs
    python scripts/official/city.py /tmp/warsaw-inputs /tmp/warsaw-built
    python scripts/official/merge.py /tmp/warsaw-inputs /tmp/warsaw-built public/data
    python scripts/official/network.py /tmp/warsaw-inputs /tmp/warsaw-built
    python scripts/official/pack.py /tmp/warsaw-built
    npm test
    npm run build

The console reports unmatched rail station labels for review, including out-of-area stations. Never commit raw downloads or GPS credentials.
