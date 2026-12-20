import { z } from "zod";
export declare const GitDataRequestFailureSchema: z.ZodObject<{
    status: z.ZodOptional<z.ZodNumber>;
    message: z.ZodDefault<z.ZodString>;
    response: z.ZodOptional<z.ZodObject<{
        headers: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    }, z.core.$strip>>;
}, z.core.$strip>;
