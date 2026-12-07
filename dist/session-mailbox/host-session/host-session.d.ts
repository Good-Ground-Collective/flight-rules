import { z } from "zod";
import type { NativeHost } from "../../plugins/native-installation/native-installation.js";
declare const HostSessionPropsSchema: z.ZodObject<{
    flag: z.ZodOptional<z.ZodString>;
    env: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
}, z.core.$strip>;
export type HostSessionProps = z.input<typeof HostSessionPropsSchema>;
export interface ResolvedHostSession {
    sessionId: string;
    /** The host whose environment variable supplied the id; absent when `--session` did. */
    host?: NativeHost;
}
export interface HostSession {
    resolve(props?: HostSessionProps): ResolvedHostSession | undefined;
}
/**
 * Resolves the host session id from `--session`, then `CLAUDE_CODE_SESSION_ID`,
 * then `CODEX_SESSION_ID`. `CODEX_THREAD_ID` is never read: inside a Codex
 * subagent it names the child thread, not the root session the mailbox is
 * keyed on. Empty values count as unset.
 */
export declare class EnvHostSession implements HostSession {
    resolve(props?: HostSessionProps): ResolvedHostSession | undefined;
}
export declare const hostSession: HostSession;
export {};
