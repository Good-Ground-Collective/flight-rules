import { afterEach, expect, test } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./restore-release-output.mjs", import.meta.url));
const roots = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

const write = (root, path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const git = (root, ...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" });

function repo() {
  const root = mkdtempSync(join(tmpdir(), "flight-rules-restore-test-"));
  roots.push(root);
  git(root, "init", "-q");
  git(root, "config", "user.email", "test@example.com");
  git(root, "config", "user.name", "Test");
  git(root, "config", "commit.gpgsign", "false");
  write(root, "src/a.ts", "source\n");
  write(root, "dist/a.js", "built\n");
  write(root, "bin/cli", "cli\n");
  write(root, ".claude-plugin/plugin.json", "{}\n");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "init");
  return root;
}
const restore = (root) => execFileSync("node", [script], { cwd: root, encoding: "utf8" });

test("restores tracked generated files, removes untracked ones and leaves source alone", () => {
  const root = repo();
  write(root, "dist/a.js", "rebuilt\n");
  write(root, "bin/cli", "rebuilt\n");
  write(root, ".claude-plugin/plugin.json", "{\"v\":2}\n");
  write(root, "dist/new.js", "new\n");
  write(root, "src/a.ts", "edited\n");
  write(root, "src/new.ts", "new source\n");

  restore(root);

  expect(readFileSync(join(root, "dist/a.js"), "utf8")).toBe("built\n");
  expect(readFileSync(join(root, "bin/cli"), "utf8")).toBe("cli\n");
  expect(readFileSync(join(root, ".claude-plugin/plugin.json"), "utf8")).toBe("{}\n");
  expect(existsSync(join(root, "dist/new.js"))).toBe(false);
  expect(readFileSync(join(root, "src/a.ts"), "utf8")).toBe("edited\n");
  expect(existsSync(join(root, "src/new.ts"))).toBe(true);
  expect(git(root, "status", "--porcelain").split("\n").filter(Boolean).sort()).toEqual([" M src/a.ts", "?? src/new.ts"]);
});

test("is safe on a clean tree", () => {
  const root = repo();
  restore(root);
  expect(git(root, "status", "--porcelain")).toBe("");
});
