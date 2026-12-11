import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { semanticTypes } from "../../git/semantic-types.js";

const root = join(import.meta.dirname, "..", "..", "..");
const flat = (value: string): string => value.replace(/\s+/g, " ");
const executeWork = flat(readFileSync(join(root, "skills", "execute-work", "SKILL.md"), "utf8"));
const remediateReview = flat(
  readFileSync(join(root, "skills", "remediate-review", "SKILL.md"), "utf8"),
);
const doc = flat(readFileSync(join(root, "docs", "review-remediation.md"), "utf8"));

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

  it("names the thread commands and the caller-specific points", () => {
    expect(doc).toContain("flight-rules pr threads <number> --trusted-author");
    expect(doc).toContain("flight-rules pr thread-reply <thread-id> --body-file");
    expect(doc).toContain("## Caller-specific");
  });
});

describe("review remediation gates", () => {
  it("orders gate criteria between the original and review criteria", () => {
    const original = doc.indexOf("Every original acceptance criterion");
    const gate = doc.indexOf(
      "The gate criteria, one `[gate:<name>] <command> introduces no new failures",
    );
    const review = doc.indexOf("One criterion per accepted finding");
    expect(original).toBeGreaterThanOrEqual(0);
    expect(gate).toBeGreaterThan(original);
    expect(review).toBeGreaterThan(gate);
    expect(doc).toContain("the `execute-work` skill, step 5, \"Repository gates\"");
  });

  it("pins the gate base at the merge base with a shallow fallback", () => {
    expect(doc).toContain("`git merge-base HEAD origin/<base>`");
    expect(doc).toContain("pin `git rev-parse origin/<base>` and report the fallback");
  });
});
