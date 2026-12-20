import { z } from "zod";
export declare const OctokitGitDataApiPropsSchema: z.ZodObject<{
    token: z.ZodString;
    owner: z.ZodString;
    repo: z.ZodString;
}, z.core.$strip>;
export type OctokitGitDataApiProps = z.input<typeof OctokitGitDataApiPropsSchema>;
