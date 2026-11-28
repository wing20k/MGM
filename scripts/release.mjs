#!/usr/bin/env node
// Builds a prebuilt, leak-checked release archive + latest.json manifest for GitHub Releases or a Team Folder.
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const graphicsDir = path.join(root, "graphics");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const version = pkg.version;
const allowDirty = process.argv.includes("--allow-dirty");

const run = (cmd, args, cwd = root) => {
  console.log(`> ${cmd} ${args.join(" ")}`);
  execFileSync(cmd, args, { cwd, stdio: "inherit" });
};

if (!allowDirty) {
  const status = execFileSync("git", ["status", "--porcelain"], { cwd: root, encoding: "utf8" }).trim();
  if (status) {
    console.error("Working tree has uncommitted changes. Commit first or pass --allow-dirty.");
    process.exit(1);
  }
}

// 1. Run full quality & safety gates
run("npx", ["tsc", "--noEmit", "-p", "."], graphicsDir);
run("node", ["test/run.mjs"], graphicsDir);
run("node", ["scripts/leak-check.mjs"], root);
run("npx", ["vite", "build"], graphicsDir);

// 2. Stage release files
const outDir = process.env.RELEASE_ROOT || path.join(root, "output", "release");
const stage = path.join(outDir, `stage-${version}`);
fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });

for (const rel of ["package.json", "CHANGELOG.md", "LICENSE", "README.md"]) {
  if (fs.existsSync(path.join(root, rel))) fs.copyFileSync(path.join(root, rel), path.join(stage, rel));
}
fs.cpSync(path.join(root, "install"), path.join(stage, "install"), { recursive: true });
fs.cpSync(graphicsDir, path.join(stage, "graphics"), {
  recursive: true,
  filter: (src) => {
    const base = path.basename(src);
    return !["node_modules", "dev-data", ".built"].includes(base);
  },
});

const archiveName = `motion-graphics-maker-${version}.tar.gz`;
const archivePath = path.join(outDir, archiveName);
run("tar", ["-czf", archivePath, "-C", stage, "."]);
fs.rmSync(stage, { recursive: true, force: true });

const sha256 = crypto.createHash("sha256").update(fs.readFileSync(archivePath)).digest("hex");
const changelog = fs.existsSync(path.join(root, "CHANGELOG.md")) ? fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf8") : "";
const manifest = {
  version,
  file: archiveName,
  sha256,
  releasedAt: new Date().toISOString(),
  notes: changelog,
};
fs.writeFileSync(path.join(outDir, "latest.json"), JSON.stringify(manifest, null, 2) + "\n");

console.log(`\nRelease ${version} built successfully:`);
console.log(`  ${archivePath}`);
console.log(`  ${path.join(outDir, "latest.json")}`);
console.log(`  sha256: ${sha256}`);
