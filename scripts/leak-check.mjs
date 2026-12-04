#!/usr/bin/env node
// Automated brand-leak check: ensures no institution-specific or personal strings leak into the public repo.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const FORBIDDEN = [
  /StAOnline/i,
  /St\s+Andrews/i,
  /\bDMPT\b/,
  /\bMyriad\s+Pro\b/i,
  /\bwing20k\b/i,
  /\bColin\b/,
  /\bAvery\b/,
  /\bSend Stu\b/i,
  /\bTell Stu\b/i,
  /\bAsk Stu\b/i,
  /\bfor Stu\b/i,
  /\/Volumes\/STAOnline/i,
  // The DMPT brand's colours: a default should come from the active brand instead.
  /#(f5842b|007dc5|00539b|000037|005953|00853f|c60c46|7b439a|231f20)\b/i,
];

// A line can keep one of them on purpose (reading old saved graphics) with this mark.
const ALLOW = /leak-check: allow/;
// The project's own public addresses (4.0.0, 3 Dec 2026): the repo, and the maker's Ko-fi page (About, 4 Dec 2026). The
// owner name is fine there, and only there.
const OWN_ADDRESS = /github\.com\/wing20k\/MGM(?:\.git)?\b|ko-fi\.com\/wing20k\b/gi;

const IGNORE_DIRS = new Set([".git", "node_modules", "dist", "dev-data", "output", ".built", "data"]);
const IGNORE_FILES = new Set(["leak-check.mjs", "package-lock.json"]);

const hits = [];
const walk = (dir) => {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (!IGNORE_DIRS.has(ent.name)) walk(p);
    } else if (/\.(ts|tsx|js|mjs|mts|json|css|html|md|lua|command|sh|swift)$/.test(ent.name) && !IGNORE_FILES.has(ent.name)) {
      const lines = fs.readFileSync(p, "utf8").split("\n");
      lines.forEach((line, i) => {
        if (ALLOW.test(line)) return;
        const checked = line.replace(OWN_ADDRESS, "");
        for (const rx of FORBIDDEN) {
          if (rx.test(checked)) {
            hits.push(`${path.relative(ROOT, p)}:${i + 1}: matched ${rx} -> ${line.trim().slice(0, 120)}`);
            break;
          }
        }
      });
    }
  }
};

walk(ROOT);

if (hits.length) {
  console.error(`\nBrand leak check failed (${hits.length} match${hits.length === 1 ? "" : "es"}):\n`);
  for (const h of hits.slice(0, 50)) console.error("  " + h);
  if (hits.length > 50) console.error(`  … and ${hits.length - 50} more`);
  process.exit(1);
} else {
  console.log("Brand leak check passed: 0 private/institution strings found.");
}
