import { parseArgs } from "node:util";
import { z } from "zod";
import { minimumRuns } from "./rule.mjs";

const OptionsSchema = z.object({
  runs: z.coerce.number().int().positive().default(minimumRuns),
  model: z.string().min(1).default("sonnet"),
  budget: z.coerce.number().positive().default(16),
  trial: z.enum(["tools", "commands"]).optional(),
  output: z.string().min(1).optional(),
  check: z.boolean().default(false),
});

export function parseOptions(args) {
  const text = { type: "string" };
  const { values } = parseArgs({
    args,
    options: { runs: text, model: text, budget: text, trial: text, output: text, check: { type: "boolean" } },
  });
  return OptionsSchema.parse(values);
}
