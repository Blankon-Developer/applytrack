import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync } from "fflate";

const root = fileURLToPath(new URL("../", import.meta.url));
const dist = join(root, "dist");
const output = join(root, "out");
const manifest = JSON.parse(await readFile(join(dist, "manifest.json"), "utf8"));
const files = {};

async function collect(directory, prefix = "") {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await collect(path, prefix + entry.name + "/");
    else if (entry.isFile()) files[prefix + entry.name] = await readFile(path);
  }
}

await collect(dist);
await mkdir(output, { recursive: true });
const archive = join(output, "applytrack-local-" + manifest.version + ".zip");
await writeFile(archive, zipSync(files, { mtime: new Date("2000-01-01T00:00:00Z") }));
console.log("Created out/" + basename(archive));
