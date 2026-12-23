import {
  existsSync,
  readFileSync,
  mkdirSync,
  writeFileSync,
  mkdtempSync,
  renameSync,
  rmSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { unzipSync } from "fflate";

const digest = (data) => createHash("sha256").update(data).digest("hex");
const manifest = readFileSync("assets/manifest.json");
const target = "public/data",
  version = digest(manifest);
const files = JSON.parse(manifest);
if (
  digest(readFileSync("public/journeys.json.gz")) !== files["journeys.json.gz"]
)
  throw Error("Inconsistent timetable package");
if (
  !existsSync(join(target, version + ".txt")) ||
  ![
    "buildings/index.json",
    "transit.json",
    "network.json.gz",
    "survey/terrain.gz",
  ].every((k) => existsSync(join(target, k)))
) {
  const tmp = mkdtempSync("public/.atlas-");
  try {
    for (const [file, hash] of Object.entries(files)) {
      if (!file.endsWith(".zip")) continue;
      const bytes = readFileSync(join("assets", file));
      if (digest(bytes) !== hash) throw Error("Invalid atlas package " + file);
      for (const [name, data] of Object.entries(unzipSync(bytes))) {
        if (
          !/^[a-zA-Z0-9._/-]+$/.test(name) ||
          name.startsWith("/") ||
          name.split("/").includes("..")
        )
          throw Error("Invalid atlas path");
        mkdirSync(join(tmp, name, ".."), { recursive: true });
        writeFileSync(join(tmp, name), data);
      }
    }
    writeFileSync(join(tmp, version + ".txt"), "GUGiK / ZTM • local atlas");
    if (existsSync(target))
      renameSync(target, mkdtempSync(".atlas-backup-") + "/data");
    renameSync(tmp, target);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
