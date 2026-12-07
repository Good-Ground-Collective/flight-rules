import { z } from "zod";

const HostSessionPropsSchema = z.object({
  flag: z.string().optional().describe("The `--session` value, which wins over the environment"),
  env: z.record(z.string(), z.string().optional()).default(() => process.env),
});
export type HostSessionProps = z.input<typeof HostSessionPropsSchema>;

export interface HostSession {
  resolve(props?: HostSessionProps): string | undefined;
}

/**
 * Resolves the host session id from `--session`, then `CLAUDE_CODE_SESSION_ID`,
 * then `CODEX_SESSION_ID`. `CODEX_THREAD_ID` is never read: inside a Codex
 * subagent it names the child thread, not the root session the mailbox is
 * keyed on. Empty values count as unset.
 */
export class EnvHostSession implements HostSession {
  resolve(props: HostSessionProps = {}): string | undefined {
    const parsed = HostSessionPropsSchema.parse(props);
    const candidates = [parsed.flag, parsed.env["CLAUDE_CODE_SESSION_ID"], parsed.env["CODEX_SESSION_ID"]];
    return candidates.find((value): value is string => value !== undefined && value.trim() !== "");
  }
}

export const hostSession: HostSession = new EnvHostSession();
