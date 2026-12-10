#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { generated } from "./generated-paths.mjs";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).split("\0").filter(Boolean);
const toplevel = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
process.chdir(toplevel);

const tracked = git("diff", "HEAD", "--name-only", "-z", "--no-renames").filter(generated);
const untracked = git("ls-files", "--others", "--exclude-standard", "-z").filter(generated);
const existing = new Set(git("ls-tree", "-r", "--name-only", "-z", "HEAD"));
const restorable = tracked.filter((path) => existing.has(path));
const addedByIndex = tracked.filter((path) => !existing.has(path));

if (restorable.length) execFileSync("git", ["checkout", "HEAD", "--", ...restorable], { stdio: "inherit" });
if (addedByIndex.length) execFileSync("git", ["rm", "-f", "--quiet", "--", ...addedByIndex], { stdio: "inherit" });
for (const path of untracked) rmSync(path, { force: true });
console.log(`Restored ${restorable.length} generated paths, removed ${addedByIndex.length + untracked.length}.`);
