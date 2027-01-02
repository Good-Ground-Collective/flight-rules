import { describe, expect, it } from "vitest";
import { callCounts } from "../call-counts.mjs";

describe("one route's calls", () => {
  it("count a retry only for a failed call whose operation is called again", () => {
    const calls = [
      { operation: "ticket-create", failed: true },
      { operation: "ticket-block", failed: true },
      { operation: "ticket-create", failed: false },
    ];

    expect(callCounts(calls)).toEqual({ made: 3, failed: ["ticket-create", "ticket-block"], retries: 1 });
  });
});
