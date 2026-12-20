import { z } from "zod";

export const DiffTreeHeaderSchema = z
  .string()
  .regex(/^:[0-7]{6} [0-7]{6} [0-9a-f]{40,64} [0-9a-f]{40,64} [A-Z]$/, "Expected a raw diff-tree header")
  .transform((header) => {
    const [oldMode = "", newMode = "", , newSha = ""] = header.slice(1).split(" ");
    return { oldMode, newMode, newSha };
  })
  .describe("The raw `git diff-tree -z` header that precedes a path: modes, object ids and status");
