import { z } from "zod";
import type { NativeHost } from "../../plugins/native-installation/native-installation.js";

const HostSessionPropsSchema = z.object({
  flag: z.string().optional().describe("The `--session` value, which wins over the environment"),
  env: z.record(z.string(), z.string().optional()).default(() => process.env),
});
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
export class EnvHostSession implements HostSession {
  resolve(props: HostSessionProps = {}): ResolvedHostSession | undefined {
    const parsed = HostSessionPropsSchema.parse(props);
    const candidates: { value: string | undefined; host?: NativeHost }[] = [
      { value: parsed.flag },
      { value: parsed.env["CLAUDE_CODE_SESSION_ID"], host: "claude" },
      { value: parsed.env["CODEX_SESSION_ID"], host: "codex" },
    ];
    for (const { value, host } of candidates) {
      if (value === undefined || value.trim() === "") continue;
      return host === undefined ? { sessionId: value } : { sessionId: value, host };
    }
    return undefined;
  }
}

export const hostSession: HostSession = new EnvHostSession();
