"""Package the compiled snapshots in small self-contained archives."""

import hashlib
import json
import shutil
import sys
import zipfile
from pathlib import Path

data = Path(sys.argv[1])
root = Path(__file__).resolve().parents[2]
assets = root / "assets"
assets.mkdir(exist_ok=True)
manifest = {}
for name, folders in {
    "buildings": ["buildings"],
    "roads": ["streets", "network.json.gz"],
    "survey": [
        "ortho",
        "ortho.json",
        "survey",
        "trees.json.gz",
        "elevation.json",
        "elevation.bin.gz",
    ],
    "routes": ["transit.json", "transit-stops.geojson", "zones.geojson"],
}.items():
    archive = assets / (name + ".zip")
    with zipfile.ZipFile(archive, "w") as z:
        for folder in folders:
            a = data / folder
            for f in sorted(a.rglob("*")) if a.is_dir() else [a]:
                if not f.is_file() or f.name.startswith("."):
                    continue
                z.write(
                    f,
                    f.relative_to(data),
                    compress_type=zipfile.ZIP_DEFLATED
                    if f.name.endswith("json")
                    else zipfile.ZIP_STORED,
                )
    manifest[archive.name] = hashlib.sha256(archive.read_bytes()).hexdigest()
shutil.copyfile(data / "journeys.json.gz", root / "public/journeys.json.gz")
manifest["journeys.json.gz"] = hashlib.sha256(
    (data / "journeys.json.gz").read_bytes()
).hexdigest()
(assets / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
