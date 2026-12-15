import { randomBytes } from "node:crypto";
import { closeSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import type {
  subagentStatus} from "@good-ground-collective/agentic-communication-standards";
import {
  subagentHarnesses,
  validateSubagentStatus,
  type SubagentStatus,
} from "@good-ground-collective/agentic-communication-standards";
import { z } from "zod";
import { TicketKeyExtractor } from "../../shared/ticket-key-extractor.js";

export const SubagentHarnessSchema = z.enum(subagentHarnesses);
export type SubagentHarness = z.infer<typeof SubagentHarnessSchema>;

/** The run states the standards define for a sub-agent status record. */
export type SubagentRunState = SubagentStatus["status"];

/**
 * The record as it is written to disk: the standards' wire shape, snake_case
 * keys and every unknown field kept. The standards own the format, so this is
 * derived from their schema and states none of the fields itself.
 */
export type SubagentStatusRecord = z.input<typeof subagentStatus.schema>;

/** Finished records, and working records nothing has refreshed, are deleted after a day. */
export const subagentStatusMaxAgeMs = 24 * 60 * 60_000;

/** A tool call refreshes `updated_at` at most this often, so busy sub-agents don't rewrite their file on every call. */
export const subagentTouchIntervalMs = 30_000;

const maxDescriptionLength = 120;

const transcriptHeadBytes = 64 * 1024;
const failedTaskStatuses: ReadonlySet<string> = new Set(["failed", "error", "errored"]);

const HookPayloadSchema = z.looseObject({
  hook_event_name: z.string().optional(),
  session_id: z.string().min(1),
  agent_id: z.string().optional(),
  agent_type: z.string().optional(),
  cwd: z.string().optional(),
  transcript_path: z.string().nullable().optional(),
  agent_transcript_path: z.string().nullable().optional(),
  description: z.string().optional(),
  prompt: z.string().optional(),
  status: z.string().optional(),
  error: z.unknown().optional(),
  background_tasks: z.array(z.looseObject({ id: z.string().optional(), status: z.string().optional(), description: z.string().optional() })).optional(),
});
type HookPayload = z.infer<typeof HookPayloadSchema>;

const ClaudeSubagentMetaSchema = z.looseObject({ agentType: z.string().optional(), description: z.string().optional() });

const TranscriptLineSchema = z.looseObject({
  type: z.string().optional(),
  message: z.looseObject({ role: z.string().optional(), content: z.unknown() }).optional(),
});

export interface SubagentStatusRecorderProps {
  env?: Record<string, string | undefined>;
  home?: string;
  now?: () => number;
  extractor?: TicketKeyExtractor;
  readBranch?: (cwd: string) => string | undefined;
}

/** Ids become one file name each, limited to `[A-Za-z0-9._-]`. */
export const SubagentFileNameSchema = z.string().transform((value) => value.replaceAll(/[^A-Za-z0-9._-]/g, "_"));

/**
 * Keeps one JSON file per sub-agent run under
 * `$XDG_STATE_HOME/flight-rules/agents/` (default
 * `~/.local/state/flight-rules/agents/`), so a terminal multiplexer can nest
 * in-process sub-agents under the terminal that runs them. Each hook event
 * from Claude Code or Codex maps to one transition; every write is atomic and
 * every call prunes stale records. Nothing here throws to the caller.
 */
export class SubagentStatusRecorder {
  private readonly env: Record<string, string | undefined>;
  private readonly home: string;
  private readonly now: () => number;
  private readonly extractor: TicketKeyExtractor;
  private readonly readBranch: (cwd: string) => string | undefined;

  constructor(props: SubagentStatusRecorderProps = {}) {
    this.env = props.env ?? process.env;
    this.home = props.home ?? homedir();
    this.now = props.now ?? Date.now;
    this.extractor = props.extractor ?? new TicketKeyExtractor();
    this.readBranch = props.readBranch ?? ((cwd) => new GitHeadReader().branch(cwd));
  }

  folder(): string {
    const stateHome = this.env["XDG_STATE_HOME"];
    const base = stateHome !== undefined && stateHome !== "" ? stateHome : join(this.home, ".local", "state");
    return join(base, "flight-rules", "agents");
  }

  /** Routes a hook payload by its `hook_event_name`. */
  handle(harness: SubagentHarness, payload: unknown): void {
    const parsed = HookPayloadSchema.safeParse(payload);
    if (parsed.success) {
      const input = parsed.data;
      switch (input.hook_event_name) {
        case "SubagentStart":
          this.start(harness, input);
          break;
        case "SubagentStop":
          this.stop(harness, input, this.failed(input) ? "error" : "done");
          break;
        case "StopFailure":
          this.stop(harness, input, "error");
          break;
        case "PostToolUse":
        case "PostToolUseFailure":
          this.touch(harness, input);
          break;
        case "SessionEnd":
          this.endSession(harness, input.session_id);
          break;
      }
    }
    this.prune();
  }

  read(harness: SubagentHarness, session: string, agent: string): SubagentStatusRecord | undefined {
    return this.readPath(this.pathFor(harness, session, agent));
  }

  list(): SubagentStatusRecord[] {
    const records: SubagentStatusRecord[] = [];
    for (const name of this.entries()) {
      if (!this.isRecordName(name)) continue;
      const record = this.readPath(join(this.folder(), name));
      if (record !== undefined) records.push(record);
    }
    return records;
  }

  prune(): void {
    const cutoff = this.now() - subagentStatusMaxAgeMs;
    for (const name of this.entries()) {
      const path = join(this.folder(), name);
      if (this.isRecordName(name)) {
        if (!this.expired(path, cutoff)) continue;
        for (const marker of this.markers(path)) rmSync(marker, { force: true });
        rmSync(path, { force: true });
      } else if (this.mtime(path) < cutoff) {
        rmSync(path, { force: true });
      }
    }
  }

  private start(harness: SubagentHarness, input: HookPayload): void {
    const agent = input.agent_id;
    if (agent === undefined) return;
    const path = this.pathFor(harness, input.session_id, agent);
    for (const marker of this.markers(path)) rmSync(marker, { force: true });
    const at = this.timestamp();
    const base = this.readPath(path) ?? this.fresh(harness, input, agent, at);
    this.commit(path, this.enrich({ ...base, status: "working", updated_at: at, ended_at: null }, input));
  }

  private stop(harness: SubagentHarness, input: HookPayload, status: Exclude<SubagentRunState, "working">): void {
    const agent = input.agent_id;
    if (agent === undefined) return;
    const path = this.pathFor(harness, input.session_id, agent);
    const at = this.timestamp();
    const ended = this.end(path, status, at);
    const base = this.readPath(path) ?? this.fresh(harness, input, agent, at);
    this.commit(path, this.enrich({ ...base, ...ended, updated_at: at }, input));
  }

  private touch(harness: SubagentHarness, input: HookPayload): void {
    const agent = input.agent_id;
    if (agent === undefined) return;
    const path = this.pathFor(harness, input.session_id, agent);
    if (this.terminal(path) !== undefined) return;
    const existing = this.readPath(path);
    if (existing !== undefined && (existing.status !== "working" || (this.recent(existing) && this.resolved(existing)))) return;
    const at = this.timestamp();
    const next = this.enrich({ ...(existing ?? this.fresh(harness, input, agent, at)), updated_at: at }, input);
    if (existing !== undefined && this.recent(existing) && next.description === existing.description && next.ticket === existing.ticket) return;
    this.commit(path, next);
  }

  private endSession(harness: SubagentHarness, session: string): void {
    const at = this.timestamp();
    for (const name of this.entries()) {
      if (!this.isRecordName(name)) continue;
      const path = join(this.folder(), name);
      const record = this.readPath(path);
      if (record === undefined || record.harness !== harness || record.session_id !== session || record.status !== "working") continue;
      this.commit(path, { ...record, ...this.end(path, "done", at), updated_at: at });
    }
  }

  /**
   * Hook processes can run at once (a sub-agent's last tool call beside its
   * stop, SessionEnd beside a failure), so a finished state is never left to
   * the last rename. Each end creates `.<record>.done` or `.<record>.error`
   * with an exclusive create before it writes, and every writer re-reads the
   * markers after its rename and rewrites the record if they disagree. Error
   * outranks done, and the first marker of each kind keeps its time.
   */
  private end(path: string, status: Exclude<SubagentRunState, "working">, at: string): { status: SubagentRunState; ended_at: string } {
    try {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
      writeFileSync(this.markerPath(path, status), at, { flag: "wx", mode: 0o600 });
    } catch {
      // The marker already exists, and its first time stands.
    }
    return this.terminal(path) ?? { status, ended_at: at };
  }

  private terminal(path: string): { status: SubagentRunState; ended_at: string } | undefined {
    for (const status of ["error", "done"] as const) {
      try {
        const ended = readFileSync(this.markerPath(path, status), "utf-8").trim();
        if (ended !== "") return { status, ended_at: ended };
      } catch {
        continue;
      }
    }
    return undefined;
  }

  private commit(path: string, record: SubagentStatusRecord): void {
    let next = record;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      this.write(path, next);
      const ended = this.terminal(path);
      if (ended === undefined || (next.status === ended.status && next.ended_at === ended.ended_at)) return;
      next = { ...(this.readPath(path) ?? next), ...ended, updated_at: ended.ended_at > next.updated_at ? ended.ended_at : next.updated_at };
    }
  }

  private markerPath(path: string, status: Exclude<SubagentRunState, "working">): string {
    return join(dirname(path), `.${basename(path)}.${status}`);
  }

  private markers(path: string): string[] {
    return [this.markerPath(path, "done"), this.markerPath(path, "error")];
  }

  private expired(path: string, cutoff: number): boolean {
    const record = this.readPath(path);
    const last = record === undefined ? this.mtime(path) : Date.parse(record.ended_at ?? record.updated_at);
    const marked = Math.max(...this.markers(path).map((marker) => Date.parse(this.readText(marker) ?? "")).filter(Number.isFinite), -Infinity);
    return (!Number.isFinite(last) || last < cutoff) && marked < cutoff;
  }

  private readText(path: string): string | undefined {
    try {
      return readFileSync(path, "utf-8").trim();
    } catch {
      return undefined;
    }
  }

  private recent(record: SubagentStatusRecord): boolean {
    return this.now() - Date.parse(record.updated_at) < subagentTouchIntervalMs;
  }

  /** Nothing can outrank a key in the description, so only then is there nothing left to look up. */
  private resolved(record: SubagentStatusRecord): boolean {
    return record.description !== "" && this.extractor.firstKey(record.description) !== undefined;
  }

  private fresh(harness: SubagentHarness, input: HookPayload, agent: string, at: string): SubagentStatusRecord {
    const terminal = this.env["HC_TERMINAL_ID"];
    return {
      v: 1,
      harness,
      hc_terminal: terminal !== undefined && terminal !== "" ? terminal : null,
      session_id: input.session_id,
      agent_id: agent,
      agent_type: input.agent_type !== undefined && input.agent_type !== "" ? input.agent_type : "subagent",
      description: "",
      ticket: null,
      status: "working",
      cwd: input.cwd !== undefined && isAbsolute(input.cwd) ? input.cwd : process.cwd(),
      started_at: at,
      updated_at: at,
      ended_at: null,
    };
  }

  /**
   * Fills the description and ticket once the harness has written something
   * to read them from. A key in the description, then the first prompt, wins
   * over one in the branch, so a branch ticket found early is replaced later.
   */
  private enrich(record: SubagentStatusRecord, input: HookPayload): SubagentStatusRecord {
    const next = { ...record };
    if (next.agent_type === "subagent" && input.agent_type !== undefined && input.agent_type !== "") next.agent_type = input.agent_type;
    if (this.resolved(next)) return next;
    const meta = this.claudeMeta(input, record.agent_id);
    if (next.agent_type === "subagent" && meta?.agentType !== undefined) next.agent_type = meta.agentType;
    if (next.description === "") {
      next.description = this.clip(
        input.description ?? meta?.description ?? input.background_tasks?.find((task) => task.id === record.agent_id)?.description ?? "",
      );
    }
    const fromText = this.extractor.fromDispatch(next.description, input.prompt ?? this.firstPrompt(input, record.agent_id));
    next.ticket = fromText ?? next.ticket ?? this.extractor.firstKey(this.readBranch(next.cwd)) ?? null;
    return next;
  }

  private failed(input: HookPayload): boolean {
    if (input.status !== undefined && failedTaskStatuses.has(input.status.toLowerCase())) return true;
    if (input.error !== undefined && input.error !== null && input.error !== false && input.error !== "") return true;
    const task = input.background_tasks?.find((entry) => entry.id === input.agent_id);
    return task?.status !== undefined && failedTaskStatuses.has(task.status.toLowerCase());
  }

  /** Claude Code keeps each sub-agent's sidecar beside the session transcript: `<transcript>/subagents/agent-<id>.meta.json`. */
  private claudeMeta(input: HookPayload, agent: string): z.infer<typeof ClaudeSubagentMetaSchema> | undefined {
    const dir = this.claudeSubagentsDir(input);
    if (dir === undefined) return undefined;
    try {
      const parsed = ClaudeSubagentMetaSchema.safeParse(JSON.parse(readFileSync(join(dir, `agent-${SubagentFileNameSchema.parse(agent)}.meta.json`), "utf-8")));
      return parsed.success ? parsed.data : undefined;
    } catch {
      return undefined;
    }
  }

  private firstPrompt(input: HookPayload, agent: string): string | undefined {
    const dir = this.claudeSubagentsDir(input);
    const path = input.agent_transcript_path ?? (dir !== undefined ? join(dir, `agent-${SubagentFileNameSchema.parse(agent)}.jsonl`) : undefined);
    if (path === undefined || path === null) return undefined;
    const head = this.readHead(path);
    if (head === undefined) return undefined;
    for (const line of head.split("\n")) {
      try {
        const parsed = TranscriptLineSchema.safeParse(JSON.parse(line));
        if (!parsed.success || parsed.data.message?.role !== "user") continue;
        const text = this.contentText(parsed.data.message.content);
        if (text !== undefined) return text;
      } catch {
        continue;
      }
    }
    return undefined;
  }

  private claudeSubagentsDir(input: HookPayload): string | undefined {
    if (input.agent_transcript_path !== undefined && input.agent_transcript_path !== null) return dirname(input.agent_transcript_path);
    const transcript = input.transcript_path;
    if (transcript === undefined || transcript === null || !transcript.endsWith(".jsonl")) return undefined;
    return join(transcript.slice(0, -".jsonl".length), "subagents");
  }

  private pathFor(harness: SubagentHarness, session: string, agent: string): string {
    return join(this.folder(), `${SubagentFileNameSchema.parse(`${harness}-${session}-${agent}`)}.json`);
  }

  private readPath(path: string): SubagentStatusRecord | undefined {
    try {
      const json: unknown = JSON.parse(readFileSync(path, "utf-8"));
      return this.followsStandards(json) ? json : undefined;
    } catch {
      return undefined;
    }
  }

  /** Narrows to the wire record only when the standards' validator accepts it. */
  private followsStandards(value: unknown): value is SubagentStatusRecord {
    return validateSubagentStatus(value).ok;
  }

  private write(path: string, record: SubagentStatusRecord): void {
    const problems = validateSubagentStatus(record);
    if (!problems.ok) throw new Error(`Sub-agent status does not follow the standards: ${problems.problems.map((problem) => `${problem.path} ${problem.message}`).join("; ")}`);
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

  private isRecordName(name: string): boolean {
    return name.endsWith(".json") && !name.startsWith(".");
  }

  private mtime(path: string): number {
    try {
      return statSync(path).mtimeMs;
    } catch {
      return Number.NaN;
    }
  }

  private entries(): string[] {
    try {
      return readdirSync(this.folder());
    } catch {
      return [];
    }
  }

  private timestamp(): string {
    return new Date(this.now()).toISOString().replace(/\.\d{3}Z$/, "Z");
  }

  private clip(text: string): string {
    const flat = text.replaceAll(/\s+/g, " ").trim();
    return flat.length > maxDescriptionLength ? flat.slice(0, maxDescriptionLength) : flat;
  }

  private contentText(content: unknown): string | undefined {
    if (typeof content === "string") return content;
    if (!Array.isArray(content)) return undefined;
    const parts = content.flatMap((part: unknown) =>
      typeof part === "object" && part !== null && "text" in part && typeof part.text === "string" ? [part.text] : [],
    );
    return parts.length > 0 ? parts.join("\n") : undefined;
  }

  /** The transcript's first bytes only, so the read never grows with the transcript. */
  private readHead(path: string): string | undefined {
    let fd: number | undefined;
    try {
      fd = openSync(path, "r");
      const buffer = Buffer.alloc(transcriptHeadBytes);
      const read = readSync(fd, buffer, 0, transcriptHeadBytes, 0);
      return buffer.subarray(0, read).toString("utf-8");
    } catch {
      return undefined;
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  }
}

/** Reads the checked-out branch from `.git/HEAD` without starting git, following a worktree's `gitdir:` pointer. */
export class GitHeadReader {
  branch(cwd: string): string | undefined {
    let dir = resolve(cwd);
    for (;;) {
      const dotGit = join(dir, ".git");
      const isDirectory = this.isDirectory(dotGit);
      if (isDirectory !== undefined) return this.headBranch(dir, dotGit, isDirectory);
      const parent = dirname(dir);
      if (parent === dir) return undefined;
      dir = parent;
    }
  }

  private isDirectory(path: string): boolean | undefined {
    try {
      return statSync(path).isDirectory();
    } catch {
      return undefined;
    }
  }

  private headBranch(dir: string, dotGit: string, isDirectory: boolean): string | undefined {
    try {
      const pointer = isDirectory ? undefined : /^gitdir:\s*(.+)$/m.exec(readFileSync(dotGit, "utf-8"))?.[1]?.trim();
      const gitDir = isDirectory ? dotGit : pointer !== undefined ? resolve(dir, pointer) : undefined;
      if (gitDir === undefined) return undefined;
      return /^ref:\s*refs\/heads\/(.+)$/m.exec(readFileSync(join(gitDir, "HEAD"), "utf-8"))?.[1]?.trim();
    } catch {
      return undefined;
    }
  }
}
