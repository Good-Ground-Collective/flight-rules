import { z } from "zod";
import type { BodyFormat } from "../body-sections/body-sections.js";
import { sectionSlugCatalog } from "../body-sections/body-format-section-slug-catalog.js";

export const SectionFieldSchema = z
  .union([
    z.string().trim().min(1),
    z
      .record(z.string().min(1), z.string().trim().min(1))
      .refine((labels) => Object.keys(labels).length > 0, "a label-to-field object needs at least one entry"),
  ])
  .describe("A field id or name, or an ordered object of label to field id or name");
export type SectionField = z.infer<typeof SectionFieldSchema>;

const BodyFormatNameSchema = z
  .custom<BodyFormat>(
    (value) => sectionSlugCatalog.formats().some((format) => format === value),
    { message: `expected one of: ${sectionSlugCatalog.formats().join(", ")}` },
  )
  .describe("The body format the sections belong to");

export const JiraMappingSchema = z
  .strictObject({
    site: z.string().trim().min(1).describe("The Jira site, as a host name or its URL"),
    project: z.string().trim().min(1).describe("The Jira project key"),
    issueTypes: z
      .array(z.string().trim().min(1))
      .min(1)
      .optional()
      .describe("Issue types, by name or id, the mapping applies to; every type when absent"),
    format: BodyFormatNameSchema.optional(),
    sections: z
      .record(z.string(), SectionFieldSchema)
      .refine((sections) => Object.keys(sections).length > 0, "sections needs at least one entry")
      .describe("Section slug to the field, or fields, that hold it"),
  })
  .superRefine((mapping, ctx) => {
    const known = sectionSlugCatalog.all();
    const allowed =
      mapping.format === undefined
        ? known
        : sectionSlugCatalog.forFormat(mapping.format);

    for (const slug of Object.keys(mapping.sections)) {
      if (!known.includes(slug)) {
        ctx.addIssue({
          code: "custom",
          path: ["sections", slug],
          message: `unknown section slug "${slug}" (expected one of: ${known.join(", ")})`,
        });
      } else if (!allowed.includes(slug)) {
        ctx.addIssue({
          code: "custom",
          path: ["sections", slug],
          message: `section slug "${slug}" does not belong to the ${mapping.format} format (expected one of: ${allowed.join(", ")})`,
        });
      }
    }
  });
export type JiraMapping = z.infer<typeof JiraMappingSchema>;

export const TicketShapeFileSchema = z.strictObject({
  jira: z.array(JiraMappingSchema).default([]).describe("Jira ticket shape mappings"),
});
export type TicketShapeFile = z.infer<typeof TicketShapeFileSchema>;

export const TicketShapeJsonSchema = z
  .string()
  .transform((text, ctx) => {
    try {
      const value: unknown = JSON.parse(text);
      return value;
    } catch (error) {
      ctx.issues.push({
        code: "custom",
        input: text,
        message: `not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
      });
      return z.NEVER;
    }
  })
  .pipe(TicketShapeFileSchema);
