import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { SubagentFileNameSchema, type SubagentHarness } from "../subagent-status/subagent-status.js";
import { MissionMarkerPatchSchema, MissionMarkerSchema, type MissionMarker, type MissionMarkerPatch } from "./mission-marker.schema.js";

const MissionMarkerStorePropsSchema = z.object({
  env: z.record(z.string(), z.string().optional()).default(() => process.env),
  home: z.string().default(() => homedir()),
});
export type MissionMarkerStoreProps = z.input<typeof MissionMarkerStorePropsSchema>;

/**
 * Keeps one JSON file per harness and session under
 * `$XDG_STATE_HOME/flight-rules/missions/` (default
 * `~/.local/state/flight-rules/missions/`). A session has a file only while
 * it is running a mission, which is how the mission Stop hook knows which
 * sessions to act in. Writes go to a temp file that is renamed into place.
 */
export class MissionMarkerStore {
  private readonly env: Record<string, string | undefined>;
  private readonly home: string;

  constructor(props: MissionMarkerStoreProps = {}) {
    const parsed = MissionMarkerStorePropsSchema.parse(props);
    this.env = parsed.env;
    this.home = parsed.home;
  }

  folder(): string {
    const stateHome = this.env["XDG_STATE_HOME"];
    const base = stateHome !== undefined && stateHome !== "" ? stateHome : join(this.home, ".local", "state");
    return join(base, "flight-rules", "missions");
  }

  read(harness: SubagentHarness, sessionId: string): MissionMarker | undefined {
    try {
      const parsed = MissionMarkerSchema.safeParse(JSON.parse(readFileSync(this.pathFor(harness, sessionId), "utf-8")));
      return parsed.success ? parsed.data : undefined;
    } catch {
      return undefined;
    }
  }

  write(marker: MissionMarker): void {
    const valid = MissionMarkerSchema.parse(marker);
    const folder = this.folder();
    mkdirSync(folder, { recursive: true, mode: 0o700 });

    const temp = join(folder, `.${randomBytes(6).toString("hex")}.tmp`);
    try {
      writeFileSync(temp, JSON.stringify(valid, null, 2) + "\n", { mode: 0o600 });
      renameSync(temp, this.pathFor(valid.harness, valid.sessionId));
    } catch (error) {
      rmSync(temp, { force: true });
      throw error;
    }
  }

  /** Merges the loop guard fields into an existing marker; returns undefined when the session has none. */
  update(harness: SubagentHarness, sessionId: string, patch: MissionMarkerPatch): MissionMarker | undefined {
    const existing = this.read(harness, sessionId);
    if (existing === undefined) return undefined;

    const changes = MissionMarkerPatchSchema.parse(patch);
    const next: MissionMarker = {
      ...existing,
      consecutiveBlocks: changes.consecutiveBlocks ?? existing.consecutiveBlocks,
      lastFingerprint: changes.lastFingerprint === undefined ? existing.lastFingerprint : changes.lastFingerprint,
    };
    this.write(next);
    return next;
  }

  remove(harness: SubagentHarness, sessionId: string): void {
    rmSync(this.pathFor(harness, sessionId), { force: true });
  }

  private pathFor(harness: SubagentHarness, sessionId: string): string {
    return join(this.folder(), `${SubagentFileNameSchema.parse(`${harness}-${sessionId}`)}.json`);
  }
}
