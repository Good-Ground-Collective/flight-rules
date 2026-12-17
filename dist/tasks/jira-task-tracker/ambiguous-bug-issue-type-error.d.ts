import { z } from "zod";
declare const AmbiguousBugIssueTypeErrorPropsSchema: z.ZodObject<{
    project: z.ZodString;
    candidates: z.ZodArray<z.ZodString>;
}, z.core.$strip>;
export type AmbiguousBugIssueTypeErrorProps = z.infer<typeof AmbiguousBugIssueTypeErrorPropsSchema>;
/** Thrown when a project's mappings name more than one available issue type as its bug type. */
export declare class AmbiguousBugIssueTypeError extends Error {
    readonly project: string;
    readonly candidates: string[];
    constructor(props: AmbiguousBugIssueTypeErrorProps);
}
export {};
