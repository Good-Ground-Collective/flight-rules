import { z } from 'zod';
declare const PropsSchema: z.ZodObject<{
    repository: z.ZodOptional<z.ZodString>;
    tickets: z.ZodArray<z.ZodObject<{
        repository: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        trackerRepository: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type MissionRepositoryPlacementProps = z.input<typeof PropsSchema>;
/**
 * The rule for which repository a ticket belongs to. Repositories compare case-insensitively and the
 * configured `repo` folds into its own spelling. A ticket naming no repository belongs to the configured
 * `repo`, unless some ticket stores a different one: then the mission is mixed and an unset ticket is
 * never guessed. A ticket whose tracker issue lives in another repository (`trackerRepository`) is placed there when
 * it stores none, and does not make the mission mixed.
 */
export declare class MissionRepositoryPlacement {
    readonly mixed: boolean;
    private readonly spellings;
    private readonly fallback;
    constructor(props: MissionRepositoryPlacementProps);
    /** The repository, in its first-seen spelling, a ticket belongs to: its stored one, else its tracker issue's, else the fallback; null when none is known. */
    place(repository: string | null | undefined, trackerRepository?: string): string | null;
    /** True for a ticket that names no repository, stored or tracker, in a mixed mission, which is never placed. */
    isUnset(repository: string | null | undefined, trackerRepository?: string): boolean;
}
export {};
