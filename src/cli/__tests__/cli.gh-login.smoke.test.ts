import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installFakeGh } from "../../github-login/__tests__/fake-gh.js";

const binary = fileURLToPath(new URL("../../../bin/flight-rules.mjs", import.meta.url));

describe("the built command line without a GitHub token", () => {
  let cwd: string;

  beforeEach(() => {
    cwd = mkdtempSync(join(tmpdir(), "fr-cli-gh-login-"));
    mkdirSync(join(cwd, ".claude"));
    writeFileSync(join(cwd, ".claude", "flight-rules.local.md"), "---\ntracker: github\nrepo: acme/proj\n---\n");
  });
  afterEach(() => {
    rmSync(cwd, { recursive: true, force: true });
  });

  it("asks gh for its login", () => {
    const gh = installFakeGh(cwd, "printf 'no login here\\n' >&2; exit 1");

    const run = spawnSync(process.execPath, [binary, "users", "get"], {
      cwd,
      env: { PATH: gh.path, HOME: cwd },
      encoding: "utf8",
    });

    expect(run.status).toBe(1);
    expect(run.stderr).toContain('"gh auth token" failed with status 1: no login here');
    expect(gh.calls()).toHaveLength(1);
  });
});
