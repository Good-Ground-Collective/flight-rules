import { z } from "zod";
import type { OperationSummary } from "../operation-registry.js";
export declare const OperationRoutesPropsSchema: z.ZodObject<{
    operations: z.ZodArray<z.ZodCustom<OperationSummary, OperationSummary>>;
}, z.core.$strict>;
