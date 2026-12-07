import { describe, expect, it } from "vitest";
import { EvalIssueSchema } from "../eval-case.schema.js";

describe("EvalIssueSchema", () => {
  it("rejects an inverted or file-level issue range", () => {
    const base = { id: "i", path: "src/a.ts", description: "Bad." };

    const inverted = EvalIssueSchema.safeParse({
      ...base,
      start_line: 12,
      line: 10,
    });
    const fileLevel = EvalIssueSchema.safeParse({
      ...base,
      start_line: 3,
      line: 0,
    });
    const valid = EvalIssueSchema.safeParse({
      ...base,
      start_line: 10,
      line: 10,
    });

    expect(inverted.success).toBe(false);
    expect(fileLevel.success).toBe(false);
    expect(inverted.error?.issues[0]?.message).toContain("start_line");
    expect(valid.success).toBe(true);
  });

  it("rejects an inverted also_at anchor and accepts a valid one", () => {
    const base = { id: "i", path: "src/a.ts", line: 10, description: "Bad." };

    const inverted = EvalIssueSchema.safeParse({
      ...base,
      also_at: [{ path: "src/a.test.ts", start_line: 9, line: 4 }],
    });
    const valid = EvalIssueSchema.safeParse({
      ...base,
      also_at: [{ path: "src/a.test.ts", line: 0 }],
    });

    expect(inverted.success).toBe(false);
    expect(inverted.error?.issues[0]?.path).toEqual([
      "also_at",
      0,
      "start_line",
    ]);
    expect(valid.success).toBe(true);
  });
});
