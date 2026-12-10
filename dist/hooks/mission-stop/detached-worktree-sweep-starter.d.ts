import { z } from "zod";
declare const DetachedWorktreeSweepStarterPropsSchema: z.ZodObject<{
    executable: z.ZodDefault<z.ZodString>;
    binPath: z.ZodDefault<z.ZodString>;
}, z.core.$strip>;
export type DetachedWorktreeSweepStarterProps = z.input<typeof DetachedWorktreeSweepStarterPropsSchema>;
/**
 * Starts `flight-rules worktree sweep --mission <scope> <id>` as a process of
 * its own that outlives the Stop hook. The hook process is ended as soon as it
 * answers, so a sweep run inside it would be cut off halfway.
 */
export declare class DetachedWorktreeSweepStarter {
    private readonly executable;
    private readonly binPath;
    constructor(props?: DetachedWorktreeSweepStarterProps);
    start(scope: string, id: string, repositoryRoot: string): void;
}
export {};
