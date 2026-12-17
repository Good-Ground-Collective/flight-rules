import { z } from "zod";
import type { SubagentHarness } from "../subagent-status/subagent-status.js";
import { MissionMarkerStore } from "./mission-marker-store.js";
import { GitRepositoryRootFinder } from "./repository-root-finder.js";
import { MissionRunStore } from "../../tasks/mission-run/mission-run-store.js";
import { RepositoryLeaseStore } from "../../git/repository-lease/repository-lease-store.js";
import { SessionLeaseHolders } from "../../git/repository-lease/session-lease-holders.js";
declare const MissionMarkerHookPropsSchema: z.ZodObject<{
    store: z.ZodDefault<z.ZodInstanceOf<MissionMarkerStore>>;
    repositoryRoots: z.ZodDefault<z.ZodInstanceOf<GitRepositoryRootFinder>>;
    runs: z.ZodDefault<z.ZodInstanceOf<MissionRunStore>>;
    leases: z.ZodDefault<z.ZodInstanceOf<RepositoryLeaseStore>>;
    holders: z.ZodDefault<z.ZodInstanceOf<SessionLeaseHolders>>;
    trackerIdentity: z.ZodDefault<z.ZodCustom<(launchDir: string) => string | undefined, (launchDir: string) => string | undefined>>;
}, z.core.$strip>;
export type MissionMarkerHookProps = z.input<typeof MissionMarkerHookPropsSchema>;
/**
 * PostToolUse handler that arms and disarms a session's mission marker, from
 * inside a repository or outside one; the marker records the directory the
 * mission was launched from and the tracker it reads. A stop acts on the
 * session named by `--session`, or on the calling session when none is named:
 * it removes that session's marker and the run stored for the marker's tracker
 * and scope, and releases the scope lease that session holds. A stop that names
 * another scope, or runs against another tracker, leaves the marker and run
 * alone. It acts only on a successful `flight-rules mission start` or `mission stop`
 * run by a session; a sub-agent, any other command, a failed one or
 * a malformed payload changes nothing. It never throws.
 */
export declare class MissionMarkerHook {
    private readonly store;
    private readonly repositoryRoots;
    private readonly runs;
    private readonly leases;
    private readonly holders;
    private readonly trackerIdentity;
    private readonly detector;
    constructor(props?: MissionMarkerHookProps);
    handle(harness: SubagentHarness, payload: unknown): void;
    private apply;
    private applyCommand;
    /** The repositories already recorded for this scope and id: the stored run's, then the session's existing marker's, each once. */
    private recordedRepositories;
    private applyStop;
    private markerDirectoryIdentity;
    private failed;
    private failedText;
}
export {};
