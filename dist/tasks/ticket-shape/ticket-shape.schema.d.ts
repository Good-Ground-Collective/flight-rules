import { z } from "zod";
import type { BodyFormat } from "../body-sections/body-sections.js";
export declare const SectionFieldSchema: z.ZodUnion<readonly [z.ZodString, z.ZodRecord<z.ZodString, z.ZodString>]>;
export type SectionField = z.infer<typeof SectionFieldSchema>;
export declare const JiraMappingSchema: z.ZodObject<{
    site: z.ZodString;
    project: z.ZodString;
    issueTypes: z.ZodOptional<z.ZodArray<z.ZodString>>;
    format: z.ZodOptional<z.ZodCustom<BodyFormat, BodyFormat>>;
    sections: z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodRecord<z.ZodString, z.ZodString>]>>;
}, z.core.$strict>;
export type JiraMapping = z.infer<typeof JiraMappingSchema>;
export declare const TicketShapeFileSchema: z.ZodObject<{
    jira: z.ZodDefault<z.ZodArray<z.ZodObject<{
        site: z.ZodString;
        project: z.ZodString;
        issueTypes: z.ZodOptional<z.ZodArray<z.ZodString>>;
        format: z.ZodOptional<z.ZodCustom<BodyFormat, BodyFormat>>;
        sections: z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodRecord<z.ZodString, z.ZodString>]>>;
    }, z.core.$strict>>>;
}, z.core.$strict>;
export type TicketShapeFile = z.infer<typeof TicketShapeFileSchema>;
export declare const TicketShapeJsonSchema: z.ZodPipe<z.ZodPipe<z.ZodString, z.ZodTransform<unknown, string>>, z.ZodObject<{
    jira: z.ZodDefault<z.ZodArray<z.ZodObject<{
        site: z.ZodString;
        project: z.ZodString;
        issueTypes: z.ZodOptional<z.ZodArray<z.ZodString>>;
        format: z.ZodOptional<z.ZodCustom<BodyFormat, BodyFormat>>;
        sections: z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodRecord<z.ZodString, z.ZodString>]>>;
    }, z.core.$strict>>>;
}, z.core.$strict>>;
