import { describe, expect, it } from "vitest";
import { MissingScopeSchema } from "../missing-scope.schema.js";

describe("MissingScopeSchema", () => {
  const refusal = (scope: string): { errors: Array<{ message: string }> } => ({
    errors: [
      {
        message: `Your token has not been granted the required scopes to execute this query. The 'id' field requires one of the following scopes: ['${scope}'], but your token has only been granted the: ['repo'] scopes.`,
      },
    ],
  });

  it("reads the scope GitHub names", () => {
    expect(MissingScopeSchema.parse(refusal("read:org"))).toBe("read:org");
  });

  it("asks for project when GitHub names read:project", () => {
    expect(MissingScopeSchema.parse(refusal("read:project"))).toBe("project");
  });

  it("does not read a scope from another kind of error", () => {
    const other = { errors: [{ message: "Could not resolve to a Repository with the name 'acme/proj'." }] };

    expect(MissingScopeSchema.safeParse(other).success).toBe(false);
  });
});
