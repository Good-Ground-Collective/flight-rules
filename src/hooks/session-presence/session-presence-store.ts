import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { z } from "zod";
import { SubagentFileNameSchema, SubagentHarnessSchema, type SubagentHarness } from "../subagent-status/subagent-status.js";

/**
 * A session that makes no tool call for this long no longer counts as working
 * in its directory. Every tool call refreshes the record, so a working
 * session is never close to the limit; it lapses for a session that is idle
 * or gone without a SessionEnd. It is three times the 10 minute scope lease,
 * because losing a session's directory is worse than keeping a worktree a
 * little longer, and an idle session is still protected while a person reads
 * its answer.
 */
export const sessionPresenceWindowMs = 30 * 60_000;

/** A tool call rewrites its session's record at most this often, unless the directory changed. */
export const sessionPresenceTouchIntervalMs = 30_000;

const maxAgeMs = 24 * 60 * 60_000;

export const SessionPresenceSchema = z.looseObject({
  v: z.literal(1),
  harness: SubagentHarnessSchema,
  sessionId: z.string().min(1),
  agentId: z.string().nullable(),
  cwd: z.string().min(1),
  updatedAt: z.string(),
});
export type SessionPresence = z.infer<typeof SessionPresenceSchema>;

const ToolCallPayloadSchema = z.looseObject({
  hook_event_name: z.enum(["PostToolUse", "PostToolUseFailure", "SessionEnd", "SubagentStop"]),
  session_id: z.string().min(1),
  agent_id: z.string().optional(),
  cwd: z.string().optional(),
});

const SessionPresenceStorePropsSchema = z.object({
  env: z.record(z.string(), z.string().optional()).default(() => process.env),
  home: z.string().default(() => homedir()),
  now: z.custom<() => number>((value) => typeof value === "function").default(() => Date.now),
});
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
export class SessionPresenceStore {
  private readonly env: Record<string, string | undefined>;
  private readonly home: string;
  private readonly now: () => number;

  constructor(props: SessionPresenceStoreProps = {}) {
    const parsed = SessionPresenceStorePropsSchema.parse(props);
    this.env = parsed.env;
    this.home = parsed.home;
    this.now = parsed.now;
  }

  folder(): string {
    const stateHome = this.env["XDG_STATE_HOME"];
    const base = stateHome !== undefined && stateHome !== "" ? stateHome : join(this.home, ".local", "state");
    return join(base, "flight-rules", "sessions");
  }

  handle(harness: SubagentHarness, payload: unknown): void {
    try {
      const parsed = ToolCallPayloadSchema.safeParse(payload);
      if (!parsed.success) return;
      const input = parsed.data;
      if (input.hook_event_name === "SessionEnd") {
        this.forget(harness, input.session_id);
        return;
      }
      if (input.hook_event_name === "SubagentStop") {
        if (input.agent_id !== undefined) rmSync(this.pathFor(harness, input.session_id, input.agent_id), { force: true });
        return;
      }
      if (input.cwd === undefined || !isAbsolute(input.cwd)) return;
      this.touch({ harness, sessionId: input.session_id, agentId: input.agent_id ?? null, cwd: input.cwd });
      this.prune();
    } catch {
      return;
    }
  }

  /** Directories of every record refreshed within the window. */
  activeDirectories(): string[] {
    const cutoff = this.now() - sessionPresenceWindowMs;
    return this.records()
      .filter((record) => Date.parse(record.updatedAt) >= cutoff)
      .map((record) => record.cwd);
  }

  private touch(entry: { harness: SubagentHarness; sessionId: string; agentId: string | null; cwd: string }): void {
    const path = this.pathFor(entry.harness, entry.sessionId, entry.agentId);
    const existing = this.readPath(path);
    if (existing !== undefined && existing.cwd === entry.cwd && this.now() - Date.parse(existing.updatedAt) < sessionPresenceTouchIntervalMs) return;
    const record: SessionPresence = { v: 1, ...entry, updatedAt: new Date(this.now()).toISOString() };
    const folder = this.folder();
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const temp = join(folder, `.${randomBytes(6).toString("hex")}.tmp`);
    try {
      writeFileSync(temp, JSON.stringify(record, null, 2) + "\n", { mode: 0o600 });
      renameSync(temp, path);
    } catch (error) {
      rmSync(temp, { force: true });
      throw error;
    }
  }

  private forget(harness: SubagentHarness, sessionId: string): void {
    for (const name of this.names()) {
      const path = join(this.folder(), name);
      const record = this.readPath(path);
      if (record !== undefined && record.harness === harness && record.sessionId === sessionId) rmSync(path, { force: true });
    }
  }

  private prune(): void {
    const cutoff = this.now() - maxAgeMs;
    for (const name of this.names()) {
      const path = join(this.folder(), name);
      const record = this.readPath(path);
      if (record === undefined || Date.parse(record.updatedAt) < cutoff) rmSync(path, { force: true });
    }
  }

  private records(): SessionPresence[] {
    return this.names().flatMap((name) => {
      const record = this.readPath(join(this.folder(), name));
      return record === undefined ? [] : [record];
    });
  }

  private names(): string[] {
    try {
      return readdirSync(this.folder()).filter((name) => name.endsWith(".json") && !name.startsWith("."));
    } catch {
      return [];
    }
  }

  private pathFor(harness: SubagentHarness, sessionId: string, agentId: string | null): string {
    return join(this.folder(), `${SubagentFileNameSchema.parse(`${harness}-${sessionId}-${agentId ?? "main"}`)}.json`);
  }

  private readPath(path: string): SessionPresence | undefined {
    try {
      const parsed = SessionPresenceSchema.safeParse(JSON.parse(readFileSync(path, "utf-8")));
      return parsed.success ? parsed.data : undefined;
    } catch {
      return undefined;
    }
  }
}
