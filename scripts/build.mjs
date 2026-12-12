import { cp, lstat, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { jobBoards } from "../src/job-boards/boards/index.ts";

const root = await realpath(fileURLToPath(new URL("../", import.meta.url)));
const source = join(root, "src");
const output = join(root, "dist");
const staging = await mkdtemp(join(root, ".extension-build-"));

async function copy(from, to = from) {
  const destination = join(staging, to);
  await cp(join(source, from), destination, { recursive: true });
}

try {
  const manifest = JSON.parse(await readFile(join(source, "manifest.json"), "utf8"));
  const target = "chrome" + manifest.minimum_chrome_version;
  const { version } = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  const chromeVersion = version.replace(/^(\d+\.\d+\.\d+)-(\d+)$/, "$1.$2");
  if (manifest.version !== chromeVersion) throw new Error("Manifest and package versions must match.");
  const boardOrigins = Object.values(jobBoards).flatMap(({ origins }) => origins);
  if (JSON.stringify(manifest.optional_host_permissions) !== JSON.stringify(boardOrigins)) {
    throw new Error(
      "optional_host_permissions in the manifest must list the origins of src/job-boards/boards, in order.",
    );
  }

  await Promise.all([
    copy("manifest.json"),
    cp(join(root, "LICENSE"), join(staging, "LICENSE")),
    copy("assets/icons", "icons"),
    ...["dashboard.html", "popup.html", "capture-panel.html", "vault.html", "style.css"].map((name) =>
      copy("ui/" + name, name),
    ),
    ...["inter-latin.woff2", "inter-OFL.txt"].map((name) => copy("assets/" + name, "ui/" + name)),
  ]);

  // Every content script is bundled on its own; scripts that run together share data through globalThis.
  const contentScripts = (await readdir(join(source, "job-boards", "content")))
    .filter((name) => /\.[jt]s$/.test(name))
    .map((name) => "src/job-boards/content/" + name);
  const bundleOptions = {
    absWorkingDir: root,
    bundle: true,
    platform: "browser",
    format: "esm",
    target,
  };
  await Promise.allSettled([
    build({
      ...bundleOptions,
      format: "iife",
      entryPoints: contentScripts,
      outdir: join(staging, "adapters"),
    }),
    build({
      ...bundleOptions,
      entryPoints: {
        dashboard: "src/ui/dashboard.tsx",
        popup: "src/ui/popup.mjs",
        "capture-panel": "src/ui/capture-panel.mjs",
      },
      outdir: join(staging, "ui"),
      splitting: true,
      chunkNames: "chunks/[name]-[hash]",
      minify: true,
      legalComments: "linked",
      jsx: "automatic",
    }),
    // The service worker and the vault page stay readable (not minified) so they are easy to audit.
    build({
      ...bundleOptions,
      // The output keeps the name worker.mjs, which installed copies and the manifest use.
      entryPoints: { worker: "src/background/worker.ts", "ui/interface": "src/ui/interface.mjs" },
      outdir: staging,
      outExtension: { ".js": ".mjs" },
      legalComments: "inline",
    }),
  ]).then((results) => {
    for (const result of results) {
      if (result.status === "rejected") throw result.reason;
    }
  });

  const stylesheet = join(source, "ui", "dashboard.css");
  const styles = await postcss([tailwind({ base: root, optimize: true })]).process(await readFile(stylesheet, "utf8"), {
    from: stylesheet,
  });
  const font =
    '@font-face{font-family:Inter;src:url("./inter-latin.woff2") format("woff2");font-weight:100 900;font-display:swap}:root{--font-inter:Inter}';
  await writeFile(
    join(staging, "ui", "dashboard.css"),
    font + "\n" + styles.css + "\nbody{font-family:var(--font-sans);font-size:inherit}\n",
  );

  const previous = await lstat(output).catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (previous) {
    if (!previous.isDirectory() || previous.isSymbolicLink() || (await realpath(output)) !== output) {
      throw new Error("Build output must be a directory inside the project.");
    }
    if (!(await readdir(output)).includes("manifest.json")) {
      throw new Error("Move existing files out of dist before building.");
    }
    await rm(output, { recursive: true });
  }
  await rename(staging, output);
} finally {
  await rm(staging, { recursive: true, force: true });
}
