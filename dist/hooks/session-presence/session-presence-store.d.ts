import { z } from "zod";
import { type SubagentHarness } from "../subagent-status/subagent-status.js";
/**
 * A session that makes no tool call for this long no longer counts as working
 * in its directory. Every tool call refreshes the record, so a working
 * session is never close to the limit; it lapses for a session that is idle
 * or gone without a SessionEnd. It is three times the 10 minute scope lease,
 * because losing a session's directory is worse than keeping a worktree a
 * little longer, and an idle session is still protected while a person reads
 * its answer.
 */
export declare const sessionPresenceWindowMs: number;
/** A tool call rewrites its session's record at most this often, unless the directory changed. */
export declare const sessionPresenceTouchIntervalMs = 30000;
export declare const SessionPresenceSchema: z.ZodObject<{
    v: z.ZodLiteral<1>;
    harness: z.ZodEnum<{
        codex: "codex";
        "claude-code": "claude-code";
    }>;
    sessionId: z.ZodString;
    agentId: z.ZodNullable<z.ZodString>;
    cwd: z.ZodString;
    updatedAt: z.ZodString;
}, z.core.$loose>;
export type SessionPresence = z.infer<typeof SessionPresenceSchema>;
declare const SessionPresenceStorePropsSchema: z.ZodObject<{
    env: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
    home: z.ZodDefault<z.ZodString>;
    now: z.ZodDefault<z.ZodCustom<() => number, () => number>>;
}, z.core.$strip>;
export type SessionPresenceStoreProps = z.input<typeof SessionPresenceStorePropsSchema>;
/**
 * Records the directory each session and sub-agent last worked in, one JSON
 * file per harness, session and agent under `$XDG_STATE_HOME/flight-rules/sessions/`
 * (default `~/.local/state/flight-rules/sessions/`), written from the
 * PostToolUse hook and removed by SessionEnd, or for a sub-agent by its SubagentStop. The worktree sweeper treats
 * every record seen within `sessionPresenceWindowMs` as a directory in use, so
 * a sweep run by another process, such as the detached sweep the Stop hook
 * starts, still spares the directories of live sessions on this host. It sees
 * only this host's state; a session in another container is covered by the
 * mission scope lease alone. Nothing here throws to the caller.
 */
export declare class SessionPresenceStore {
    private readonly env;
    private readonly home;
    private readonly now;
    constructor(props?: SessionPresenceStoreProps);
    folder(): string;
    handle(harness: SubagentHarness, payload: unknown): void;
    /** Directories of every record refreshed within the window. */
    activeDirectories(): string[];
    private touch;
    private forget;
    private prune;
    private records;
    private names;
    private pathFor;
    private readPath;
}
export {};
