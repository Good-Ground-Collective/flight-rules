import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const root = join(import.meta.dirname, "..", "..", "..");
const text = readFileSync(join(root, "skills", "remediate-review", "SKILL.md"), "utf8").replace(
  /\s+/g,
  " ",
);

describe("remediate-review repository gates", () => {
  it("pins the gate base at the merge base", () => {
    expect(text).toContain("`git merge-base HEAD origin/<base>`");
    expect(text).toContain("pin `git rev-parse origin/<base>` and report the fallback in step 8");
  });

  it("carries the gates in the dispatch brief", () => {
    expect(text).toContain("It also gets the repository gates and the PR's changed paths");
  });
});

describe("remediate-review awaiting reviewer", () => {
  it("resolves the running account with flight-rules whoami and pins the match rule", () => {
    expect(text).toContain(
      "resolve the account running the skill by running `flight-rules whoami` (read-only) and reading `login` from its output",
    );
    expect(text).toContain(
      "when `login` ends in `[bot]`, a comment matches when its author is a Bot whose login is the name without `[bot]`; otherwise a comment matches when its author is a User with that login",
    );
    expect(text).toContain(
      "(`pr threads` reports each comment's `authorLogin` with `[bot]` stripped and its `authorType`, `User` or `Bot`)",
    );
    expect(text).not.toContain("gh api user");
  });
});

describe("remediate-review pushed head", () => {
  it("cites the pushed head from the push output and compares later PR heads to it", () => {
    expect(text).toContain("The output's `head` is the pushed head.");
    expect(text).toContain("never a `git rev-parse HEAD` read from before the push");
    expect(text).toContain("compare every later PR head (`headRefOid`) to it");
  });
});

describe("remediate-review thread resolution", () => {
  it("resolves answered threads through the guarded command and works outdated ones", () => {
    expect(text).toContain("pr thread-resolve <number> <thread-id> --trusted-author");
    expect(text).toContain("outdated or not");
    expect(text).toContain("never pass `--requested`");
    expect(text).not.toMatch(/never resolves? a thread/i);
  });
});
