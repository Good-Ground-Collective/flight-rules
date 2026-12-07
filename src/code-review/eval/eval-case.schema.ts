import { z } from "zod";
import {
  CategorySchema,
  ReviewPathSchema,
  SeveritySchema,
} from "../review.schema.js";

const anchorRangeValidator = (anchor: {
  start_line?: number | undefined;
  line: number;
}): boolean =>
  anchor.start_line === undefined ||
  (anchor.line > 0 && anchor.start_line <= anchor.line);
const anchorRangeMessage = {
  message:
    "start_line must not exceed a positive line anchor; a file-level issue (line 0) has no start_line",
  path: ["start_line"],
};

export const EvalAnchorSchema = z
  .strictObject({
    path: ReviewPathSchema,
    start_line: z.number().int().positive().optional(),
    line: z
      .number()
      .int()
      .nonnegative()
      .describe("Zero marks a file-level anchor."),
  })
  .refine(anchorRangeValidator, anchorRangeMessage);

export const EvalIssueSchema = z
  .strictObject({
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
    also_at: z
      .array(EvalAnchorSchema)
      .optional()
      .describe(
        "Other places a finding for this defect may legitimately anchor, such as the test file as well as the untested code for a missing test.",
      ),
  })
  .refine(anchorRangeValidator, anchorRangeMessage);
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

export type EvalAnchor = z.infer<typeof EvalAnchorSchema>;
export type EvalIssue = z.infer<typeof EvalIssueSchema>;
export type EvalCase = z.infer<typeof EvalCaseSchema>;
export type EvalCaseInput = z.input<typeof EvalCaseSchema>;
