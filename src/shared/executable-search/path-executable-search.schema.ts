import { z } from "zod";

export const PathExecutableSearchPropsSchema = z.object({
  env: z.record(z.string(), z.string().optional()).describe("The environment whose PATH is searched"),
});

export type PathExecutableSearchProps = z.input<typeof PathExecutableSearchPropsSchema>;
