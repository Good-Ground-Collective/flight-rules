import { z } from "zod";
import type { OperationSummary } from "../operation-registry.js";

export const OperationRoutesPropsSchema = z.strictObject({
  operations: z.array(z.custom<OperationSummary>()),
});
