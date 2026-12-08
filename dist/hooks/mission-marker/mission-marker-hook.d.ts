import { z } from "zod";
import type { SubagentHarness } from "../subagent-status/subagent-status.js";
import { MissionMarkerStore } from "./mission-marker-store.js";
import { GitRepositoryRootFinder } from "./repository-root-finder.js";
import { MissionRunStore } from "../../tasks/mission-run/mission-run-store.js";
declare const MissionMarkerHookPropsSchema: z.ZodObject<{
    store: z.ZodDefault<z.ZodInstanceOf<MissionMarkerStore>>;
    repositoryRoots: z.ZodDefault<z.ZodInstanceOf<GitRepositoryRootFinder>>;
    runs: z.ZodDefault<z.ZodInstanceOf<MissionRunStore>>;
}, z.core.$strip>;
export type MissionMarkerHookProps = z.input<typeof MissionMarkerHookPropsSchema>;
/**
 * PostToolUse handler that arms and disarms a session's mission marker; on
 * stop it also removes the run stored for the marker's checkout and scope. A
 * stop that names another scope, or runs in another checkout, leaves the
 * session's marker and run alone. It
 * acts only on a successful `flight-rules mission start` or `mission stop`
 * run by the session itself; a sub-agent, any other command, a failed one or
 * a malformed payload changes nothing. It never throws.
 */
export declare class MissionMarkerHook {
    private readonly store;
    private readonly repositoryRoots;
    private readonly runs;
    private readonly detector;
    constructor(props?: MissionMarkerHookProps);
    handle(harness: SubagentHarness, payload: unknown): void;
    private apply;
    private applyCommand;
    private failed;
    private failedText;
}
export {};
