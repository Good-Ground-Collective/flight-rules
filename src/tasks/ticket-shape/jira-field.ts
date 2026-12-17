import { z } from "zod";

export const JiraFieldTypeSchema = z.object({
  type: z.string().describe("Jira's type name for the field, such as string, option or array"),
  items: z.string().optional().describe("For an array field, the type of each element"),
  custom: z.string().optional().describe("For a custom field, the plugin key that defines it"),
});

export const JiraLenientFieldTypeSchema = z.object({
  type: z.string().optional().describe("Jira's type name for the field, absent when Jira does not report one"),
  items: z.string().optional().describe("For an array field, the type of each element"),
  custom: z.string().optional().describe("For a custom field, the plugin key that defines it"),
  system: z.string().optional().describe("For a built-in field, the name Jira gives it"),
});
export type JiraFieldType = z.infer<typeof JiraLenientFieldTypeSchema>;

export const JiraFieldSchema = z.object({
  id: z.string(),
  name: z.string(),
  schema: JiraLenientFieldTypeSchema.optional(),
});
export type JiraField = z.infer<typeof JiraFieldSchema>;

export const JiraFieldListSchema = z.array(JiraFieldSchema);

export const JiraTypedFieldListSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    schema: JiraFieldTypeSchema.optional(),
  }),
);

export const JiraCreateFieldSchema = z
  .object({
    fieldId: z.string(),
    name: z.string(),
    schema: JiraFieldTypeSchema.optional(),
  })
  .describe("A field a project's issue type accepts when creating an issue");
export type JiraCreateField = z.infer<typeof JiraCreateFieldSchema>;

export const JiraCreateRequirementSchema = z
  .object({
    fieldId: z.string(),
    name: z.string(),
    required: z.boolean().default(false),
    hasDefaultValue: z.boolean().default(false),
  })
  .describe("A field a project's issue type accepts when creating an issue, with whether Jira insists on it");
export type JiraCreateRequirement = z.infer<typeof JiraCreateRequirementSchema>;
