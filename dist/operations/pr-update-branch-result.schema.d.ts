import { z } from "zod";
export declare const PrUpdateBranchResultSchema: z.ZodObject<{
    number: z.ZodNumber;
    expectedHeadSha: z.ZodString;
    status: z.ZodEnum<{
        accepted: "accepted";
        rejected: "rejected";
    }>;
    message: z.ZodString;
}, z.core.$strict>;
