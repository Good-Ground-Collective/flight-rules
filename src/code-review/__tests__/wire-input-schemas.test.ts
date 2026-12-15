import { codeReview } from "@good-ground-collective/agentic-communication-standards";
import { describe, expect, it } from "vitest";
import { ReviewSchema } from "../review.schema.js";

const sha = "a".repeat(40);
const review = {
  contract_version: 1,
  schema_revision: 1,
  head_sha: sha,
  review_complete: true,
  summary: "Reviewed.",
  outcome: "APPROVED",
  outcome_reason: "Nothing blocks.",
  remaining_risk: "None.",
  findings: [],
  prior_findings: [
    {
      id: "f-0123456789",
      status: "resolved",
      reason: "Fixed.",
      evidence: [{ kind: "code", commit_sha: sha, path: "src/a.ts", line: 3 }],
    },
  ],
};

describe("review wire schema read from the standards", () => {
  it("keeps the wire keys at every depth, which the standards schema renames", () => {
    expect(ReviewSchema.parse(review)).toEqual(review);
    expect(codeReview.schema.parse(review)).toHaveProperty("priorFindings");
  });

  it("accepts and rejects what the standards schema does", () => {
    const unknownField = { ...review, surprise: true };
    const shortSha = { ...review, head_sha: "abc" };
    for (const candidate of [review, unknownField, shortSha]) {
      expect(ReviewSchema.safeParse(candidate).success).toBe(
        codeReview.schema.safeParse(candidate).success,
      );
    }
  });
});
