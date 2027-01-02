import { z } from "zod";
/** Where a site tells anyone, without a sign-in, what its cloud id is. */
export declare const jiraTenantInfoPath = "/_edge/tenant_info";
/** An Atlassian site's cloud id, which addresses the site on Atlassian's gateway. */
export declare const JiraCloudIdSchema: z.ZodGUID;
