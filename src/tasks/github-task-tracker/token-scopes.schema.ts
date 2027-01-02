import { z } from "zod";

/** The scopes listed in GitHub's `x-oauth-scopes` response header. */
export const TokenScopesSchema = z.string().transform((header) =>
  header
    .split(",")
    .map((scope) => scope.trim())
    .filter((scope) => scope !== ""),
);
