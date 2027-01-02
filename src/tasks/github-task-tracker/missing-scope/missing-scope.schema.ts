import { z } from "zod";

const missingScope = /has not been granted the required scopes[\s\S]*?requires one of the following scopes: \['([^']+)'/;

/** Reads, from a failed GraphQL request, the scope to add to a token that lacks one. */
export const MissingScopeSchema = z
  .object({
    errors: z
      .array(z.object({ message: z.string().describe("GitHub's wording of one refusal") }))
      .describe("Errors GitHub returned for the request"),
  })
  .transform(({ errors }, context) => {
    const [scope] = errors.flatMap(({ message }) => missingScope.exec(message)?.[1] ?? []);
    if (scope === undefined) {
      context.addIssue("no missing scope is named");
      return z.NEVER;
    }
    return scope === "read:project" ? "project" : scope;
  })
  .describe("A token that may only read projects gets the scope that also writes them");
