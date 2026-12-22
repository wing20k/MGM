#!/usr/bin/env node
// Builds a self-contained, unsigned (ad-hoc signed) Apple Silicon (.dmg) release
// of Motion Graphics Maker with bundled pure-LGPL ffmpeg + built-in Chromium renderer.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const graphicsDir = path.join(root, "graphics");
const stageDir = path.join(root, "output", "desktop-stage");
const skipChecks = process.argv.includes("--skip-checks");
const stageOnly = process.argv.includes("--stage-only");

const run = (cmd, args, cwd = root, env = process.env) => {
  console.log(`> ${cmd} ${args.join(" ")}`);
  execFileSync(cmd, args, { cwd, env, stdio: "inherit" });
};

// 1. Quality, safety, and frontend bundle gates
if (!skipChecks) {
  run("npx", ["tsc", "--noEmit", "-p", "."], graphicsDir);
  run("node", ["test/run.mjs"], graphicsDir);
  run("node", ["scripts/leak-check.mjs"], root);
}
run("npx", ["vite", "build"], graphicsDir);

// 2. Ensure bundled pure-LGPL arm64 ffmpeg + ffprobe exist
run("node", ["scripts/build-ffmpeg.mjs"], root);
// The helper that transcribes on this Mac.
run("node", ["scripts/build-transcribe.mjs"], root);

// 3. Stage a minimal production-only app directory (keeps .dmg lean: no Vite/TS/esbuild/dev-data)
fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(path.join(stageDir, "desktop"), { recursive: true });
fs.mkdirSync(path.join(stageDir, "graphics", "src", "mgm"), { recursive: true });

const rootPkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const graphicsPkg = JSON.parse(fs.readFileSync(path.join(graphicsDir, "package.json"), "utf8"));
const runtimeDeps = {
  express: graphicsPkg.dependencies.express,
  jszip: graphicsPkg.dependencies.jszip,
};
const stagePkg = {
  name: rootPkg.name,
  version: rootPkg.version,
  description: rootPkg.description,
  author: rootPkg.author || "Motion Graphics Maker Contributors",
  license: rootPkg.license,
  type: "module",
  main: "desktop/main.mjs",
  dependencies: runtimeDeps,
  ...(rootPkg.repository ? { repository: rootPkg.repository } : {}),
  ...(rootPkg.mgm ? { mgm: rootPkg.mgm } : {}),
};
fs.writeFileSync(path.join(stageDir, "package.json"), JSON.stringify(stagePkg, null, 2) + "\n");

for (const f of ["CHANGELOG.md", "LICENSE", "README.md"]) {
  if (fs.existsSync(path.join(root, f))) fs.copyFileSync(path.join(root, f), path.join(stageDir, f));
}

fs.copyFileSync(path.join(root, "desktop", "main.mjs"), path.join(stageDir, "desktop", "main.mjs"));
fs.copyFileSync(path.join(root, "desktop", "renderWorker.mjs"), path.join(stageDir, "desktop", "renderWorker.mjs"));

fs.copyFileSync(path.join(graphicsDir, "server.mjs"), path.join(stageDir, "graphics", "server.mjs"));
fs.cpSync(path.join(graphicsDir, "dist"), path.join(stageDir, "graphics", "dist"), { recursive: true });
fs.cpSync(path.join(graphicsDir, "lib"), path.join(stageDir, "graphics", "lib"), { recursive: true });
// The Premiere panel, which Settings › Integrations installs into Premiere.
fs.cpSync(path.join(graphicsDir, "premiere"), path.join(stageDir, "graphics", "premiere"), { recursive: true });
if (fs.existsSync(path.join(graphicsDir, "maps"))) {
  fs.cpSync(path.join(graphicsDir, "maps"), path.join(stageDir, "graphics", "maps"), { recursive: true });
}
// Server & lib import pure .mjs helpers from graphics/src/mgm/
for (const f of fs.readdirSync(path.join(graphicsDir, "src", "mgm"))) {
  if (f.endsWith(".mjs")) {
    fs.copyFileSync(
      path.join(graphicsDir, "src", "mgm", f),
      path.join(stageDir, "graphics", "src", "mgm", f),
    );
  }
}

// Stage ONLY runtime server dependencies (express + jszip + their transitive deps) into stageDir/node_modules
// (Node ESM resolves them up the directory tree from graphics/server.mjs and electron-builder preserves root node_modules)
const runtimeGraphicsPkg = {
  name: graphicsPkg.name,
  version: graphicsPkg.version,
  private: true,
  license: graphicsPkg.license,
  type: "module",
};
fs.writeFileSync(path.join(stageDir, "graphics", "package.json"), JSON.stringify(runtimeGraphicsPkg, null, 2) + "\n");

const srcNodeModules = path.join(graphicsDir, "node_modules");
const dstNodeModules = path.join(stageDir, "node_modules");
if (fs.existsSync(path.join(srcNodeModules, "express")) && fs.existsSync(path.join(srcNodeModules, "jszip"))) {
  const visited = new Set();
  const queue = ["express", "jszip"];
  while (queue.length) {
    const pkgName = queue.shift();
    if (visited.has(pkgName)) continue;
    const pkgSrc = path.join(srcNodeModules, pkgName);
    if (!fs.existsSync(pkgSrc)) continue;
    visited.add(pkgName);
    fs.cpSync(pkgSrc, path.join(dstNodeModules, pkgName), { recursive: true });
    try {
      const p = JSON.parse(fs.readFileSync(path.join(pkgSrc, "package.json"), "utf8"));
      for (const dep of Object.keys({ ...(p.dependencies ?? {}), ...(p.optionalDependencies ?? {}) })) {
        if (!visited.has(dep)) queue.push(dep);
      }
    } catch {}
  }
  console.log(`Staged ${visited.size} runtime server packages into output/desktop-stage/node_modules`);
} else {
  run("npm", ["install", "--omit=dev", "--no-audit", "--no-fund"], stageDir);
}

if (stageOnly) {
  console.log(`\nDesktop app staged cleanly in: ${stageDir}`);
  process.exit(0);
}

// 4. Package into Apple Silicon .dmg with electron-builder
run(
  "npx",
  [
    "electron-builder",
    "--mac",
    "dmg",
    "--arm64",
    `--config=${path.join(root, "electron-builder.yml")}`,
    `-c.directories.app=${stageDir}`,
  ],
  root,
  { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: "false" },
);

// The unpacked app electron-builder leaves beside the .dmg: macOS registers it as the app, so a Dock icon, Launchpad
// or Resolve can end up opening this build copy instead of the one in Applications. Only the .dmg is needed.
const unpacked = path.join(root, "output", "release", "mac-arm64");
fs.rmSync(unpacked, { recursive: true, force: true });

console.log(`\nmacOS Apple Silicon .dmg ready in: ${path.join(root, "output", "release")}`);
