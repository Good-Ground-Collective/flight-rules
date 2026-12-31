import { z } from "zod";
import { OrchestrationTextSchema } from "./orchestration.schema.js";

const issueTextSchema = (limit: number) => OrchestrationTextSchema.pipe(z.string().max(limit));

export const IssueSchema = z.strictObject({
  kind: z.enum(["problem", "improvement"]),
  area: issueTextSchema(64),
  component: issueTextSchema(200).optional(),
  summary: issueTextSchema(200),
  details: issueTextSchema(4000),
  workaround: issueTextSchema(1000).optional(),
  suggestion: issueTextSchema(1000).optional(),
});
export const IssuesSchema = z.array(IssueSchema).max(5);

export type Issue = z.infer<typeof IssueSchema>;
