import { z } from "zod";
import type { ActingIdentity } from "../../../github-app/acting-identity.schema.js";
export declare const AppIdentityCheckPropsSchema: z.ZodObject<{
    identity: z.ZodCustom<ActingIdentity, ActingIdentity>;
}, z.core.$strip>;
export type AppIdentityCheckProps = z.input<typeof AppIdentityCheckPropsSchema>;
