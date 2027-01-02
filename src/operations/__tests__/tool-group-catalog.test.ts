import { describe, expect, it } from "vitest";
import { cliRouteCoverage } from "../cli-coverage.js";
import { ToolGroupSchema } from "../operation.schema.js";
import { toolGroupOperations } from "../tool-group-catalog.js";

describe("toolGroupOperations", () => {
  it("lists every tracker and pull request operation exactly once", () => {
    const served = cliRouteCoverage
      .list()
      .flatMap((entry) => (entry.status === "supported" ? [entry.operationId] : []))
      .filter((id) => /^(ticket|epic|initiative|tdd|mission|users|pr)-/.test(id));
    const grouped = ToolGroupSchema.options.flatMap((group) => {
      const { reads, nonDestructiveWrites, destructiveWrites } = toolGroupOperations[group];
      return [...reads, ...nonDestructiveWrites, ...destructiveWrites];
    });

    expect(grouped.toSorted()).toEqual(served.toSorted());
  });
});
