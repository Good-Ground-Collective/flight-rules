import { z } from "zod";
declare const EpicCloseTransitionErrorPropsSchema: z.ZodObject<{
    epicId: z.ZodString;
    doneTransitions: z.ZodNumber;
    available: z.ZodArray<z.ZodString>;
}, z.core.$strip>;
export type EpicCloseTransitionErrorProps = z.infer<typeof EpicCloseTransitionErrorPropsSchema>;
/** Thrown when an epic has no single transition into a done status category. */
export declare class EpicCloseTransitionError extends Error {
    readonly epicId: string;
    readonly doneTransitions: number;
    readonly available: string[];
    constructor(props: EpicCloseTransitionErrorProps);
}
export {};
