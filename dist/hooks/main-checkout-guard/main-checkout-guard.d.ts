import { z } from "zod";
import { type PreToolUseDecision } from "../commit-guard/commit-guard.js";
import type { MissionMarker } from "../mission-marker/mission-marker.schema.js";
import type { SubagentHarness } from "../subagent-status/subagent-status.js";
import type { MainCheckoutDetector } from "./main-checkout-detector.js";
/** Reports whether a session is running a mission. */
export interface MissionSessionReader {
    read(harness: SubagentHarness, sessionId: string): MissionMarker | undefined;
}
declare const MainCheckoutGuardPropsSchema: z.ZodObject<{
    env: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
    markers: z.ZodOptional<z.ZodCustom<MissionSessionReader, MissionSessionReader>>;
    detector: z.ZodOptional<z.ZodCustom<MainCheckoutDetector, MainCheckoutDetector>>;
}, z.core.$strip>;
export type MainCheckoutGuardProps = z.input<typeof MainCheckoutGuardPropsSchema>;
/**
 * Keeps a ticket subagent out of the main checkout while a mission runs.
 * Once ticket work happens in linked worktrees, a mutating git command run
 * in the main checkout would move HEAD under every other ticket, so a
 * subagent's `git checkout`, `commit`, `merge` and the like, or the
 * matching `flight-rules git` verb, is denied there and pointed at the
 * ticket's worktree. Every main checkout the mission recorded is guarded, not
 * only the one it started in. The orchestrating session, sessions with no
 * mission, and read-only git are never restricted. Directory tracking follows
 * `cd`, `pushd` and `git -C`; anything it cannot resolve is allowed. It is a
 * guardrail, not a security boundary.
 */
export declare class MainCheckoutGuard {
    private readonly env;
    private readonly markers;
    private readonly detector;
    private readonly forceGate;
    constructor(props?: MainCheckoutGuardProps);
    decide(payload: unknown): PreToolUseDecision | undefined;
    private evaluate;
    private guardedCheckouts;
    private sameDirectory;
    private realPath;
    private withoutPrefixes;
    private skipPrefixOptions;
    private blockedCommand;
    private mutates;
    private deny;
}
export {};
