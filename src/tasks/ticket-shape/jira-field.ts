import { z } from "zod";

export const JiraFieldTypeSchema = z.object({
  type: z.string().describe("Jira's type name for the field, such as string, option or array"),
  items: z.string().optional().describe("For an array field, the type of each element"),
  custom: z.string().optional().describe("For a custom field, the plugin key that defines it"),
});
export type JiraFieldType = z.infer<typeof JiraFieldTypeSchema>;

export const JiraFieldSchema = z.object({
  id: z.string(),
  name: z.string(),
  schema: JiraFieldTypeSchema.optional(),
});
export type JiraField = z.infer<typeof JiraFieldSchema>;

export const JiraFieldListSchema = z.array(JiraFieldSchema);

export const JiraCreateFieldSchema = z
  .object({
    fieldId: z.string(),
    name: z.string(),
    schema: JiraFieldTypeSchema.optional(),
  })
  .describe("A field a project's issue type accepts when creating an issue");
export type JiraCreateField = z.infer<typeof JiraCreateFieldSchema>;
