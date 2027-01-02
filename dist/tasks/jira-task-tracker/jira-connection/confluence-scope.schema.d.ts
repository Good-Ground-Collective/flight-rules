import { z } from "zod";
/** The Atlassian scopes that let a sign-in use Confluence; holding any one of them counts as Confluence approved. */
export declare const ConfluenceScopeSchema: z.ZodEnum<{
    "read:page:confluence": "read:page:confluence";
    "write:page:confluence": "write:page:confluence";
    "read:space:confluence": "read:space:confluence";
    "read:comment:confluence": "read:comment:confluence";
    "write:comment:confluence": "write:comment:confluence";
    "read:attachment:confluence": "read:attachment:confluence";
    "write:attachment:confluence": "write:attachment:confluence";
    "read:content-details:confluence": "read:content-details:confluence";
}>;
/** Whether a sign-in's scopes, listed or space-separated, have Confluence approved. */
export declare const ConfluenceApprovalSchema: z.ZodPreprocess<z.ZodPipe<z.ZodArray<z.ZodString>, z.ZodTransform<boolean, string[]>>, unknown>;
