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

describe("orchestrate review re-run routes", () => {
  const section = (start: string, end: string): string => {
    const from = orchestrate.indexOf(start);
    const to = orchestrate.indexOf(end, from);
    expect(from).toBeGreaterThanOrEqual(0);
    expect(to).toBeGreaterThan(from);
    return orchestrate.slice(from, to);
  };
  const rerun = section("**Re-run the review.**", "**Keep looping while ticket subagents run.**");

  it("works a usage limit from the wait entry on every pass", () => {
    const waitEntry = section("5. **`wait`**", "6. **`human`**");
    expect(waitEntry).toContain("`reviewer-usage-limit`");
    expect(waitEntry).toContain("on every pass");
    expect(waitEntry).not.toContain("nothing for an agent to do");
  });

  it("anchors a free-text reset to the review check completion and bounds every wait", () => {
    expect(rerun).toContain("the first such time after the review check completed");
    expect(rerun).toContain("these waits do not count toward its fifteen");
    expect(rerun).toContain("at most six per PR head");
    expect(rerun).toContain("only when the third re-run on one PR head also hit the limit");
  });

  it("waits one interval after every re-run and treats every ISO reset as known", () => {
    expect(rerun).toContain("After every re-run, wait one interval before reading the result");
    expect(rerun).toContain("Never re-run while `checks-pending` shows");
    expect(rerun).toContain("no `reviewer-usage-limit` reason");
    expect(rerun).not.toContain("a day away");
  });

  it("does not re-run while a re-run is under way", () => {
    expect(rerun).toContain("unless `checks-pending` is among the reasons");
    expect(rerun).toContain("do not re-run again");
  });

  it("settles after a failed re-run with the reported action and head, without a retry", () => {
    expect(rerun).toContain("settle the item with the action it reports (`wait` or `remediate`) and its head");
    expect(rerun).toContain("never retry");
  });

  it("re-runs for answered threads once per head and counts the wait toward the cap", () => {
    expect(rerun).toContain("did not park");
    expect(rerun).toContain("once per PR head");
    expect(rerun).toContain("treat it as a `wait` item");
    expect(rerun).toContain("its fifteen-wait cap applies");
    expect(rerun).toContain("the single re-run after it serves both");
  });

  it("keeps the review bot's check and the same-reasons rule from settling an owed re-run", () => {
    const route = orchestrate.slice(orchestrate.indexOf(routeStart), orchestrate.indexOf(routeEnd));
    expect(route).toContain("While `reviewer-usage-limit` is among the reasons, the review bot's check is not noted");
    expect(route).toContain("do not settle until that re-run has run and finished");
    expect(orchestrate).toContain("(after any re-run of the review it owes, see \"Re-run the review\", has run and finished)");
  });

  it("waits for a usage limit inside the turn, outside the fifteen-wait cap", () => {
    const wait = section("### 5. Wait", "### 6. Ask");
    expect(wait).toContain("Allow at most fifteen waits");
    expect(wait).toContain("A known usage-limit reset is the exception");
    expect(wait).toContain("never end the turn for either");
  });
});
