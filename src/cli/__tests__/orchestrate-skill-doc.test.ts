import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const root = join(import.meta.dirname, "..", "..", "..");
const orchestrate = readFileSync(join(root, "skills", "orchestrate", "SKILL.md"), "utf8").replace(
  /\s+/g,
  " ",
);
const routeStart = "- `checks-failed`, with or without review threads";
const routeEnd = "- `conflicting` or `draft`";

describe("orchestrate check-fix route", () => {
  it.each([
    "A check-fix pass covers only failing checks whose link names a GitHub Actions",
    "`Check-Fix: <check name>` line",
    "`flight-rules git commit --type <type> --scope <key>`",
    "check-fix pass pushed or made no change",
    "a qualifying failure still gets its pass even if `checks-pending` is reported",
    "A check-fix pass runs at most once per PR head, even when it made no change",
    "The `remediate-review` pass also runs at most once per PR head",
    "(a check-fix pass runs at most once per PR head, and a named check gets no second pass)",
    "for the check-fix pass and the `remediate-review` pass, including a pass that made",
  ])('keeps "%s" in the route', (sentence) => {
    expect(orchestrate).toContain(sentence);
  });

  it.each([
    "Decide the check-fix pass",
    "Note every other failing check for step 7: the review bot's check",
    "Decide the thread pass, whatever steps 3 to 5 decided",
    "Settle last. If a pass pushed, do not settle",
  ])('keeps the thread pass independent of the check-fix pass: "%s"', (sentence) => {
    expect(orchestrate).toContain(sentence);
  });

  it("works open threads when only the review bot's check fails, and settles after them", () => {
    const start = orchestrate.indexOf(routeStart);
    const end = orchestrate.indexOf(routeEnd);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const route = orchestrate.slice(start, end);
    const threadPass = route.indexOf("Decide the thread pass");
    const settleLast = route.indexOf("Settle last");
    expect(threadPass).toBeGreaterThanOrEqual(0);
    expect(settleLast).toBeGreaterThanOrEqual(0);
    expect(threadPass).toBeLessThan(settleLast);
    expect(route).not.toContain("review-bot check is not a CI failure");
    expect(route).toContain("whatever steps 3 to 5 decided");
    expect(route).toContain("`outdated-threads` reason alone");
  });
});
