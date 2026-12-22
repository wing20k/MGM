#!/usr/bin/env node
// Builds desktop/bin/transcribe, the small helper that transcribes on this Mac (desktop/transcribe/main.swift), when
// it's missing or older than its source. Needs Xcode 26 or its command line tools. Without it the app has Resolve
// transcribe instead, as before; a release must have it.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "desktop", "transcribe", "main.swift");
const out = path.join(root, "desktop", "bin", "transcribe");

const upToDate = () => {
  if (!fs.existsSync(out) || fs.statSync(out).mtimeMs < fs.statSync(source).mtimeMs) return false;
  // Runs, and says whether it can transcribe here ("no" on an older Mac is an answer).
  return /^(ready|needs-language|no)\t/.test(execFileSync(out, ["check"], { encoding: "utf8" }));
};

if (process.argv.includes("--force") || !upToDate()) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  // Opens on older versions of macOS too, to say it can't.
  execFileSync("xcrun", ["swiftc", "-O", "-swift-version", "5", "-target", "arm64-apple-macos13.0", source, "-o", out], { stdio: "inherit" });
  if (!upToDate()) throw new Error("The transcribe helper was built but doesn't run.");
}
console.log(`Transcribe helper ready: ${out}`);
