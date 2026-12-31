import { describe, expect, it } from "vitest";
import { IssueSchema, IssuesSchema } from "../issues.schema.js";

const issue = {
  kind: "problem",
  area: "sandbox",
  summary: "The container has no image tool",
  details: "Installing one took most of the run",
};
const limits = [
  ["area", 64],
  ["component", 200],
  ["summary", 200],
  ["details", 4000],
  ["workaround", 1000],
  ["suggestion", 1000],
] as const;

describe("issues schema", () => {
  it("accepts up to 5 issues", () => {
    expect(IssuesSchema.parse(Array(5).fill(issue))).toHaveLength(5);
    expect(IssuesSchema.parse([])).toEqual([]);
  });

  it("rejects a sixth issue", () => {
    expect(IssuesSchema.safeParse(Array(6).fill(issue)).success).toBe(false);
  });

  it("accepts an improvement and rejects any other kind", () => {
    expect(IssueSchema.safeParse({ ...issue, kind: "improvement" }).success).toBe(true);
    expect(IssueSchema.safeParse({ ...issue, kind: "bug" }).success).toBe(false);
  });

  it.each(["kind", "area", "summary", "details"] as const)("requires %s", (field) => {
    expect(IssueSchema.safeParse({ ...issue, [field]: undefined }).success).toBe(false);
  });

  it.each(limits)("accepts %s up to %i characters", (field, limit) => {
    expect(IssueSchema.safeParse({ ...issue, [field]: "x".repeat(limit) }).success).toBe(true);
    expect(IssueSchema.safeParse({ ...issue, [field]: "x".repeat(limit + 1) }).success).toBe(false);
  });

  it.each(limits)("rejects a blank %s", (field) => {
    expect(IssueSchema.safeParse({ ...issue, [field]: "" }).success).toBe(false);
    expect(IssueSchema.safeParse({ ...issue, [field]: " \n\t " }).success).toBe(false);
  });

  it("rejects an unknown field", () => {
    expect(IssueSchema.safeParse({ ...issue, ticket: "1" }).success).toBe(false);
  });
});
