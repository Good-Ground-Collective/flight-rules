import { z } from "zod";
export declare const JiraFieldTypeSchema: z.ZodObject<{
    type: z.ZodString;
    items: z.ZodOptional<z.ZodString>;
    custom: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const JiraLenientFieldTypeSchema: z.ZodObject<{
    type: z.ZodOptional<z.ZodString>;
    items: z.ZodOptional<z.ZodString>;
    custom: z.ZodOptional<z.ZodString>;
    system: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type JiraFieldType = z.infer<typeof JiraLenientFieldTypeSchema>;
export declare const JiraFieldSchema: z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    schema: z.ZodOptional<z.ZodObject<{
        type: z.ZodOptional<z.ZodString>;
        items: z.ZodOptional<z.ZodString>;
        custom: z.ZodOptional<z.ZodString>;
        system: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type JiraField = z.infer<typeof JiraFieldSchema>;
export declare const JiraFieldListSchema: z.ZodArray<z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    schema: z.ZodOptional<z.ZodObject<{
        type: z.ZodOptional<z.ZodString>;
        items: z.ZodOptional<z.ZodString>;
        custom: z.ZodOptional<z.ZodString>;
        system: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>;
}, z.core.$strip>>;
export declare const JiraTypedFieldListSchema: z.ZodArray<z.ZodObject<{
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
export declare const JiraCreateRequirementSchema: z.ZodObject<{
    fieldId: z.ZodString;
    name: z.ZodString;
    required: z.ZodDefault<z.ZodBoolean>;
    hasDefaultValue: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>;
export type JiraCreateRequirement = z.infer<typeof JiraCreateRequirementSchema>;
