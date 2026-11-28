import { z } from "zod";
import {
  CategorySchema,
  ReviewPathSchema,
  SeveritySchema,
} from "../review.schema.js";

export const EvalIssueSchema = z.strictObject({
  id: z
    .string()
    .min(1)
    .describe("Stable within the case; reported in matches and misses."),
  path: ReviewPathSchema,
  start_line: z.number().int().positive().optional(),
  line: z
    .number()
    .int()
    .nonnegative()
    .describe("Zero marks a file-level issue."),
  category: CategorySchema.optional(),
  severity: SeveritySchema.optional(),
  description: z
    .string()
    .min(1)
    .describe("What is wrong, in the words a judge compares against."),
}).refine(
  (issue) =>
    issue.start_line === undefined ||
    (issue.line > 0 && issue.start_line <= issue.line),
  {
    message:
      "start_line must not exceed a positive line anchor; a file-level issue (line 0) has no start_line",
    path: ["start_line"],
  },
);
export const EvalCaseSchema = z.strictObject({
  id: z.string().min(1),
  repo: z.string().min(1),
  base_sha: z.string().regex(/^[a-f0-9]{40}$/),
  head_sha: z.string().regex(/^[a-f0-9]{40}$/),
  dataset: z.string().min(1),
  exhaustive: z
    .boolean()
    .default(false)
    .describe(
      "True only when the issues list is the complete ground truth; enables precision.",
    ),
  issues: z.array(EvalIssueSchema),
});

export type EvalIssue = z.infer<typeof EvalIssueSchema>;
export type EvalCase = z.infer<typeof EvalCaseSchema>;
export type EvalCaseInput = z.input<typeof EvalCaseSchema>;
