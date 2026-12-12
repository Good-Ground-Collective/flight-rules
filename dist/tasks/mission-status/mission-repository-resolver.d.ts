import { z } from 'zod';
import type { CloneLocator } from '../../git/clone-locator/clone-locator.js';
import type { CloneLocation } from '../../git/clone-locator/clone-locator.schema.js';
import type { MissionTicket } from './mission-classifier.js';
declare const PropsSchema: z.ZodObject<{
    repository: z.ZodOptional<z.ZodString>;
    cwd: z.ZodString;
    getCloneLocator: z.ZodOptional<z.ZodCustom<() => CloneLocator, () => CloneLocator>>;
    getOriginRepository: z.ZodCustom<(cwd: string) => Promise<string | null>, (cwd: string) => Promise<string | null>>;
}, z.core.$strip>;
export type MissionRepositoryResolverProps = z.input<typeof PropsSchema>;
/** A ticket as the tracker reports it, before its repository is resolved. */
export type MissionScopeTicket = Pick<MissionTicket, 'id' | 'title' | 'status' | 'epicId' | 'repository' | 'blockedBy' | 'statusLabels'> & {
    /** The `owner/repo` the tracker issue lives in when that is not the configured repository; not a stored placement. */
    trackerRepository?: string | undefined;
};
export interface ResolvedRepository {
    repository: string;
    location: CloneLocation;
}
export interface ResolvedMission {
    tickets: MissionTicket[];
    repositories: ResolvedRepository[];
    warnings: string[];
}
/**
 * Decides which repository each open ticket belongs to and where its clone is. A ticket with no
 * `repository` belongs to the configured `repo`, unless some ticket names a different repository: then
 * the mission is mixed and an unset ticket is never guessed. The launch directory is the clone of the
 * configured `repo` only when its `origin` is that repository; otherwise the clone locator finds it, as it does every other repository.
 */
export declare class MissionRepositoryResolver {
    private readonly props;
    constructor(props: MissionRepositoryResolverProps);
    resolve(tickets: MissionScopeTicket[], isOpen: (ticket: MissionScopeTicket) => boolean): Promise<ResolvedMission>;
    private locate;
    private launchIsClone;
    private resolveTicket;
}
export {};
