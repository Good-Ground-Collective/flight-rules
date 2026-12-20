import { z } from "zod";
import type { ActingIdentity } from "../../../github-app/acting-identity.schema.js";

export const AppIdentityCheckPropsSchema = z.object({
  identity: z
    .custom<ActingIdentity>((value) => typeof value === "object" && value !== null)
    .describe("The identity commands act as; when it is the owner, the check yields no checks."),
});

export type AppIdentityCheckProps = z.input<typeof AppIdentityCheckPropsSchema>;
