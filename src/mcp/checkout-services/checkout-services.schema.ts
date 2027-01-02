import { z } from "zod";
import { OperationEffectSchema } from "../../operations/operation.schema.js";
import { ReviewOperationsLaunchPropsSchema } from "../../operations/review-operations.js";
import { configScopes } from "../../shared/config-store.js";

/** One checkout's folder and the settings from launch that govern what runs in it. */
export const CheckoutServicesPropsSchema = z.strictObject({
  cwd: z.string().min(1),
  env: z.record(z.string(), z.string().optional()),
  allowedOperationIds: z.array(z.string()).default([]),
  allowedEffects: z.array(OperationEffectSchema).default(["read", "process", "network"]),
  allowedConfigScopes: z.array(z.enum(configScopes)).default([]),
  jiraLogin: z.boolean().default(false).describe("Lets the Jira tools use the saved Jira login"),
  ...ReviewOperationsLaunchPropsSchema.pick({
    trustedRef: true,
    owners: true,
    requireMapping: true,
  }).shape,
});
