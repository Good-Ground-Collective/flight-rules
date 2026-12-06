import { z } from "zod";
import type { SubagentHarness } from "../subagent-status/subagent-status.js";
import { MissionMarkerStore } from "./mission-marker-store.js";
import { GitRepositoryRootFinder } from "./repository-root-finder.js";
declare const MissionMarkerHookPropsSchema: z.ZodObject<{
    store: z.ZodDefault<z.ZodInstanceOf<MissionMarkerStore>>;
    repositoryRoots: z.ZodDefault<z.ZodInstanceOf<GitRepositoryRootFinder>>;
}, z.core.$strip>;
export type MissionMarkerHookProps = z.input<typeof MissionMarkerHookPropsSchema>;
/**
 * PostToolUse handler that arms and disarms a session's mission marker. It
 * acts only on a successful `flight-rules mission start` or `mission stop`
 * run by the session itself; a sub-agent, any other command, a failed one or
 * a malformed payload changes nothing. It never throws.
 */
export declare class MissionMarkerHook {
    private readonly store;
    private readonly repositoryRoots;
    private readonly detector;
    constructor(props?: MissionMarkerHookProps);
    handle(harness: SubagentHarness, payload: unknown): void;
    private apply;
    private applyCommand;
    private failed;
    private failedText;
}
export {};
