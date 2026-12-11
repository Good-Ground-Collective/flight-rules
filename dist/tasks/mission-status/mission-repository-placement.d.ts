import { z } from 'zod';
declare const PropsSchema: z.ZodObject<{
    repository: z.ZodOptional<z.ZodString>;
    tickets: z.ZodArray<z.ZodObject<{
        repository: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type MissionRepositoryPlacementProps = z.input<typeof PropsSchema>;
/**
 * The rule for which repository a ticket belongs to. Repositories compare case-insensitively and the
 * configured `repo` folds into its own spelling. A ticket naming no repository belongs to the configured
 * `repo`, unless some ticket names a different one: then the mission is mixed and an unset ticket is
 * never guessed.
 */
export declare class MissionRepositoryPlacement {
    readonly mixed: boolean;
    private readonly spellings;
    private readonly fallback;
    constructor(props: MissionRepositoryPlacementProps);
    /** The repository, in its first-seen spelling, a ticket naming `repository` belongs to; null when none is known. */
    place(repository: string | null | undefined): string | null;
    /** True for a ticket that names no repository in a mixed mission, which is never placed. */
    isUnset(repository: string | null | undefined): boolean;
}
export {};
