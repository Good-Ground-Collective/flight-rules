import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { semanticTypes } from "../../git/semantic-types.js";

const root = join(import.meta.dirname, "..", "..", "..");
const executeWork = readFileSync(join(root, "skills", "execute-work", "SKILL.md"), "utf8");
const remediateReview = readFileSync(join(root, "skills", "remediate-review", "SKILL.md"), "utf8");
const orchestrate = readFileSync(join(root, "skills", "orchestrate", "SKILL.md"), "utf8");
const doc = readFileSync(join(root, "docs", "review-remediation.md"), "utf8");

describe("review remediation doc", () => {
  it("is loaded by execute-work", () => {
    expect(executeWork).toContain("flight-rules doc review-remediation");
  });

  it("is loaded by remediate-review", () => {
    expect(remediateReview).toContain("flight-rules doc review-remediation");
  });

  it.each([
    "formatted `[review:<id>] <criterion>`",
    "Dispatch a fresh `code-verifier` with `mode: triage`",
    "Maximum three remediation attempts",
    "Reconcile the current PR head before pushing",
  ])('keeps "%s" out of execute-work and in the doc', (sentence) => {
    expect(executeWork).not.toContain(sentence);
    expect(doc).toContain(sentence);
  });

  it("derives the remediation commit type instead of hardcoding fix", () => {
    expect(remediateReview).not.toContain("--type fix");
    expect(remediateReview).toContain("flight-rules git commit --type <type> --scope <key>");
  });

  it("derives the commit type from every semantic type", () => {
    expect(remediateReview).toContain(`^(${semanticTypes.join("|")})(\\([^)]*\\))?!?:`);
  });

  it.each([
    "A check-fix pass covers only failing checks whose link names a GitHub Actions",
    "`Check-Fix: <check name>` line",
    "`flight-rules git commit --type <type> --scope <key>`",
    "check-fix pass pushed or made no change",
  ])('keeps "%s" in the orchestrate check-fix route', (sentence) => {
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
    const route = orchestrate.slice(
      orchestrate.indexOf("- `checks-failed`, with or without review threads"),
      orchestrate.indexOf("- `conflicting` or `draft`"),
    );
    expect(route).not.toMatch(/review-bot check is not\s+a CI failure/);
    expect(route.indexOf("Decide the thread pass")).toBeLessThan(route.indexOf("Settle last"));
    expect(route).toContain("whatever steps 3 to 5 decided");
    expect(route).toContain("`outdated-threads` reason alone");
  });

  it("names the thread commands and the caller-specific points", () => {
    expect(doc).toContain("flight-rules pr threads <number> --trusted-author");
    expect(doc).toContain("flight-rules pr thread-reply <thread-id> --body-file");
    expect(doc).toContain("## Caller-specific");
  });
});
