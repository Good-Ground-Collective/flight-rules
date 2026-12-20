import { z } from "zod";

const ObjectIdSchema = z.string().regex(/^[0-9a-f]{40,64}$/, "Expected a full object id");

export const RangeCommitLineSchema = z
  .string()
  .transform((line) => line.split(" "))
  .pipe(z.tuple([ObjectIdSchema]).rest(ObjectIdSchema))
  .transform(([sha, ...parents]) => ({ sha, parents }))
  .describe("One `git rev-list --parents` line: a commit followed by its parents, space separated");
