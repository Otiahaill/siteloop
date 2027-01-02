#!/usr/bin/env node
/**
 * Copy hashed files from a previous client build into the new dist so clients
 * still running the old HTML can fetch old JS/CSS during a gradual rollout.
 *
 * Usage: node scripts/merge-previous-assets.mjs <previous-dist-client> <current-dist-client>
 */
import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const previous = process.argv[2];
const current = process.argv[3] ?? "dist/client";

if (!previous || !existsSync(previous)) {
  console.log("No previous asset directory; skipping merge.");
  process.exit(0);
}
if (!existsSync(current)) {
  console.error(`Current asset directory missing: ${current}`);
  process.exit(1);
}

function copyMissing(fromDir, toDir) {
  mkdirSync(toDir, { recursive: true });
  for (const name of readdirSync(fromDir)) {
    const from = join(fromDir, name);
    const to = join(toDir, name);
    if (statSync(from).isDirectory()) {
      copyMissing(from, to);
      continue;
    }
    if (!existsSync(to)) cpSync(from, to);
  }
}

copyMissing(previous, current);
console.log(`Merged previous assets from ${previous} into ${current}`);
