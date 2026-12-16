import { z } from "zod";
export declare const JiraFieldTypeSchema: z.ZodObject<{
    type: z.ZodString;
    items: z.ZodOptional<z.ZodString>;
    custom: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type JiraFieldType = z.infer<typeof JiraFieldTypeSchema>;
export declare const JiraFieldSchema: z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    schema: z.ZodOptional<z.ZodObject<{
        type: z.ZodString;
        items: z.ZodOptional<z.ZodString>;
        custom: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type JiraField = z.infer<typeof JiraFieldSchema>;
export declare const JiraFieldListSchema: z.ZodArray<z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    schema: z.ZodOptional<z.ZodObject<{
        type: z.ZodString;
        items: z.ZodOptional<z.ZodString>;
        custom: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>;
}, z.core.$strip>>;
export declare const JiraCreateFieldSchema: z.ZodObject<{
    fieldId: z.ZodString;
    name: z.ZodString;
    schema: z.ZodOptional<z.ZodObject<{
        type: z.ZodString;
        items: z.ZodOptional<z.ZodString>;
        custom: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type JiraCreateField = z.infer<typeof JiraCreateFieldSchema>;
