// npm test: the tests for the app's logic that has no pictures (moving and removing items,
// upgrading old saved graphics, slide and carousel plans, versions, pruning, templates).
// Test files are test/*.test.ts (or .mjs). They're bundled with esbuild into test/.built,
// as the app's code is TypeScript, and run with Node's own test runner.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, ".built");
const only = process.argv[2]; // npm test -- items: just test/items.test.ts
const tests = fs.readdirSync(here).filter((f) => /\.test\.(ts|tsx|mjs)$/.test(f) && (!only || f.startsWith(only)));
if (!tests.length) {
  console.error(only ? `No test file starts with "${only}".` : "No tests.");
  process.exit(1);
}
fs.rmSync(out, { recursive: true, force: true });
await build({
  entryPoints: tests.map((f) => path.join(here, f)),
  outdir: out,
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external", // remotion, react and the rest come from node_modules as they are
  jsx: "automatic",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const files = fs.readdirSync(out).filter((f) => f.endsWith(".mjs")).map((f) => path.join(out, f));
const r = spawnSync(process.execPath, ["--test", "--test-reporter=spec", ...files], { stdio: "inherit" });
process.exit(r.status ?? 1);
