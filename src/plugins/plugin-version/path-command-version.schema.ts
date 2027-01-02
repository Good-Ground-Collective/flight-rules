import { z } from "zod";

export const PathCommandVersionPropsSchema = z.object({
  cwd: z.string().min(1),
  env: z.record(z.string(), z.string().optional()).describe("The environment the command runs in, PATH included"),
});
export type PathCommandVersionProps = z.input<typeof PathCommandVersionPropsSchema>;
