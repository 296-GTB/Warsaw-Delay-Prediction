"""Download official inputs to a new working directory. Reuse verified local files."""

import hashlib
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests


def download(entry):
    name, item = entry
    path = root / name
    if not path.exists():
        temp = path.with_suffix(path.suffix + ".tmp")
        with requests.get(item["url"], stream=True, timeout=160) as response:
            response.raise_for_status()
            with temp.open("wb") as f:
                for block in response.iter_content(2**19):
                    f.write(block)
        temp.replace(path)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != item["sha256"]:
        raise ValueError(
            f"{name} changed. Review publisher version, coverage and schema before updating the source manifest. New SHA-256 {digest}"
        )
    print(name, flush=True)


if __name__ == "__main__":
    root = Path(sys.argv[1])
    root.mkdir(parents=True, exist_ok=True)
    sources = json.loads(Path(__file__).with_name("sources.json").read_text())
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(download, sources.items()))
