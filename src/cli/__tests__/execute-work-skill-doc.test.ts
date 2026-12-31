import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const root = join(import.meta.dirname, "..", "..", "..");
const text = readFileSync(join(root, "skills", "execute-work", "SKILL.md"), "utf8").replace(
  /\s+/g,
  " ",
);

describe("execute-work repository gates", () => {
  it("resolves gates by script, then workflow step, then default config", () => {
    expect(text).toContain("#### Repository gates");
    expect(text).toContain("A `package.json` script");
    expect(text).toContain("The lint or typecheck step in `.github/workflows/*.yml`");
    expect(text).toContain("`go vet ./...`");
  });

  it("words one criterion per gate with the pinned base", () => {
    expect(text).toContain(
      "[gate:<name>] <command> introduces no new failures versus origin/<base> at <sha>",
    );
  });

  it("pins the base at the merge base with a shallow fallback", () => {
    expect(text).toContain("`git merge-base HEAD origin/<base>`");
    expect(text).toContain("`fetch --unshallow origin`");
    expect(text).toContain(
      "pin `git rev-parse origin/<base>` instead and report that fallback in step 9",
    );
  });

  it("gives a ticket that adds tests gates", () => {
    expect(text).toContain("counts as changing code and gets gates");
    expect(text).toContain("Only a ticket expected to change no code files has none");
  });

  it("treats an UNVERIFIABLE gate as an environment gap", () => {
    expect(text).toContain("is an environment gap");
  });
});

describe("execute-work lessons", () => {
  it("keeps at most 3 lessons", () => {
    expect(text).toContain(
      "Gather the `lessons` from every worker report of the run. Pick at most 3",
    );
    expect(text).toContain("`kind: observation`");
  });

  it("uses the parent epic when run alone", () => {
    expect(text).toContain("pass `scope: { kind: epic, id: <parent epic> }`");
  });

  it("saves nothing without a mission or a parent epic", () => {
    expect(text).toContain(
      "save nothing and report `not remembered: no mission and no parent epic`",
    );
  });

  it("reports not remembered with a reason", () => {
    expect(text).toContain("report `not remembered: <reason>` for each note");
    expect(text).toContain("each note saved, with its `noteId`");
  });
});

describe("execute-work lesson timing and shape", () => {
  it("keeps lessons after step 8 and before step 9", () => {
    const lessons = text.indexOf("#### Keep the lessons");
    expect(lessons).toBeGreaterThan(text.indexOf("### 8. Private review"));
    expect(lessons).toBeLessThan(text.indexOf("### 9. Report"));
  });

  it("saves lessons on every stop path", () => {
    expect(text).toContain("first save the lessons already gathered, at most 3");
  });

  it("shortens a lesson on refusal instead of dropping it", () => {
    expect(text).toContain("shorten its `note` and `usefulWhen` to fit the combined limit");
    expect(text).toContain("Do not drop the lesson on a first refusal");
  });

  it("saves an unfixed problem with fixed false", () => {
    expect(text).toContain("`kind: problem` and `fixed: false`");
    expect(text).toContain("The 3 counts observations");
  });

  it("reports refusals other than length, or a repeated refusal", () => {
    expect(text).toContain(
      "when it refuses a note for any reason other than length, or when a shortened note is refused again, go on and report",
    );
  });
});

describe("execute-work pushed head", () => {
  it("takes the pushed head from the push output, not a SHA recorded before the push", () => {
    expect(text).toContain("prints `{ branch, remote, setUpstream, head, commits }`");
    expect(text).toContain("Take the pushed head from `head`, never from `git rev-parse HEAD` or a SHA recorded before the push");
    expect(text).toContain("GitHub recreates and signs each commit");
  });

  it("matches the review's head_sha to the pushed head", () => {
    expect(text).toContain("the current PR head (the `head` printed by `flight-rules git push`)");
    expect(text).toContain("the pushed head SHA from the push output");
  });
});

describe("execute-work issues", () => {
  it("reports issues after the lessons and before step 9", () => {
    const issues = text.indexOf("#### Report the issues");
    expect(issues).toBeGreaterThan(text.indexOf("#### Keep the lessons"));
    expect(issues).toBeLessThan(text.indexOf("### 9. Report"));
    expect(text).toContain("add the ones you met yourself, and merge repeats into one");
  });

  it("carries on without the tool or after a refusal", () => {
    expect(text).toContain("`not reported: no report_issue tool`");
    expect(text).toContain("`refused` → `not reported: <reason>`");
    expect(text).toContain("A report never stops or delays the run");
    expect(text).toContain("listed by `reportId`");
  });

  it("reports issues on every path that stops early", () => {
    expect(text).toContain("**Every path that stops early**");
    expect(text).toContain("before you stop, report the issues gathered so far and your own");
  });
});
