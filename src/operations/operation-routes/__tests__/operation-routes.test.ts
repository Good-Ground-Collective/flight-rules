import { describe, expect, it } from "vitest";
import type { OperationSummary } from "../../operation-registry.js";
import { CliOperationRoutes } from "../operation-routes.js";

const operation = (id: string, path: string[], aliases: string[] = []): OperationSummary => ({
  id,
  description: "",
  effects: ["read"],
  cli: { path, aliases },
});

describe("CliOperationRoutes", () => {
  it("lists a route for the path and each alias, longest first", () => {
    const routes = new CliOperationRoutes({
      operations: [operation("check", ["check"]), operation("hook-pre-bash", ["hook", "pre-bash"], ["guard-commit"])],
    });

    expect(routes.list().map(({ command, operationId }) => [command, operationId])).toEqual([
      ["flight-rules hook pre-bash", "hook-pre-bash"],
      ["flight-rules hook guard-commit", "hook-pre-bash"],
      ["flight-rules check", "check"],
    ]);
  });

  it("names one command per operation, from its own path, in the order given", () => {
    const operations = [operation("check", ["check"]), operation("hook-pre-bash", ["hook", "pre-bash"], ["guard-commit"])];

    expect(new CliOperationRoutes({ operations }).commandPerOperation()).toEqual([
      { operation: operations[0], command: "flight-rules check" },
      { operation: operations[1], command: "flight-rules hook pre-bash" },
    ]);
  });
});
