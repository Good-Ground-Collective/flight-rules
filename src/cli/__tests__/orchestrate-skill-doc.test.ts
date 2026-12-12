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

  it("resolves gates for the check-fix pass and lists their criteria before the checks", () => {
    const route = orchestrate.slice(
      orchestrate.indexOf(routeStart),
      orchestrate.indexOf(routeEnd),
    );
    expect(route).toContain("Resolve the repository gates as that doc's \"Gates\" paragraph");
    expect(route).toContain(
      "`flight-rules ticket get <key>`, then the `[gate:<name>]` criteria, then the `[check:<name>]` criteria",
    );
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
  const rerun = section("**Re-run the review.**", "**Keep looping while ticket subagents run.**").replace(/\s+/g, " ");

  it("works a usage limit from the wait entry on every pass", () => {
    const waitEntry = section("5. **`wait`**", "6. **`human`**");
    expect(waitEntry).toContain("`reviewer-usage-limit`");
    expect(waitEntry).toContain("on every pass");
    expect(waitEntry).not.toContain("nothing for an agent to do");
  });

  it("anchors a free-text reset to the review check completion and bounds every wait", () => {
    expect(rerun).toContain("the first such time after the review check completed");
    expect(rerun).toContain("these waits do not count toward step 5's fifteen");
    expect(rerun).toContain("until three hours after the review check's `completedAt`");
    expect(orchestrate).toContain("waits the same way until three hours after the limited check's `completedAt`");
  });

  it("reads every bound from GitHub and shares one attempt cap", () => {
    expect(rerun).toContain("Every bound below is read from GitHub, never counted in this conversation");
    expect(rerun).toContain("gh pr checks <number> --json name,link,completedAt");
    expect(rerun).toContain("gh run view <run id> --json attempt,status,startedAt");
    expect(rerun).toContain("`attempt` is 4 or more: start no re-run");
    expect(rerun).not.toContain("third re-run");
    expect(rerun).not.toContain("at most six");
  });

  it("repeats no re-run that already started and treats every ISO reset as known", () => {
    expect(rerun).toContain("trust `status` and `attempt`, not `checks-pending`");
    expect(rerun).toContain("Before any `pr rerun-review`, read the run, wait about two minutes, read it again, and re-run only if it still shows the same finished attempt");
    expect(rerun).not.toContain("can be asked");
    expect(rerun).toContain("`status` is not `completed`, or `pr rerun-review` printed an attempt above `attempt`");
    expect(rerun).toContain("A known reset that has passed with `startedAt` before it is due");
    expect(rerun).toContain("No usage limit, and the thread pass owes the review a re-run");
    expect(rerun).not.toContain("a day away");
  });

  it("settles after a failed re-run with the reported action and head, without a retry", () => {
    expect(rerun).toContain("settle the item with the action it reports (`wait` or `remediate`) and its head");
    expect(rerun).toContain("never retry");
  });

  it("re-runs for answered threads once per head and counts the wait toward the cap", () => {
    expect(rerun).toContain("did not park");
    expect(rerun).toContain("owed only while the run's `startedAt` is before the newest `createdAt` among the comments in the open threads");
    expect(rerun).toContain("that the reviewer did not write (`authorLogin` differs from the policy's `reviewer`, with a trailing `[bot]` ignored on either)");
    expect(rerun).toContain("Threads that are `isOutdated` owe no re-run");
    expect(rerun).toContain("A usage-limit re-run from before the replies leaves it owed");
    expect(rerun).toContain("a review that started after the replies is not repeated");
    expect(rerun).toContain("Treat the item as a `wait` item");
    expect(rerun).toContain("its fifteen-wait cap applies");
    expect(rerun).toContain("its single re-run serves both");
  });

  it("keeps the review bot's check and the same-reasons rule from settling an owed re-run", () => {
    const route = orchestrate.slice(orchestrate.indexOf(routeStart), orchestrate.indexOf(routeEnd));
    expect(route).toContain("While `reviewer-usage-limit` is among the reasons, the review bot's check is not noted");
    expect(route).toContain("do not settle until that re-run has run and finished");
    expect(orchestrate).toContain("(after any re-run of the review it owes, see \"Re-run the review\", has run and finished)");
  });

  it("settles a finished attempt that started after the reset while the limit still shows", () => {
    expect(rerun).toContain("A known reset that has passed with `startedAt` at or after it means the latest attempt finished after the reset and the limit is still reported");
    expect(rerun).toContain("so it failed, was cancelled or posted nothing: settle the item and queue a question");
    expect(rerun).toContain("A re-run that hit the limit again brings a later reset");
    expect(orchestrate).toContain("A known reset that has passed with the latest attempt started at or after it is settled, not waited on");
  });

  it("waits for a usage limit inside the turn, outside the fifteen-wait cap", () => {
    const wait = section("### 5. Wait", "### 6. Ask");
    expect(wait).toContain("Allow at most fifteen waits");
    expect(wait).toContain("A known usage-limit reset is the exception");
    expect(wait).toContain("never end the turn for either");
  });
});
