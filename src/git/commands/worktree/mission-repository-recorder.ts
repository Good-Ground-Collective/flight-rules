import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { MissionMarkerStore } from "../../../hooks/mission-marker/mission-marker-store.js";
import type { MissionMarker, MissionRepository, MissionScope } from "../../../hooks/mission-marker/mission-marker.schema.js";
import { MissionRunStore } from "../../../tasks/mission-run/mission-run-store.js";
import { EnvHostSession, type HostSession } from "../../../session-mailbox/host-session/host-session.js";
import { GitRemoteUrlSchema } from "../../remote-url/git-remote-url.schema.js";

const execFileAsync = promisify(execFile);

const MissionRepositoryRecorderPropsSchema = z.object({
  runs: z.instanceof(MissionRunStore).default(() => new MissionRunStore()),
  markers: z.instanceof(MissionMarkerStore).default(() => new MissionMarkerStore()),
  session: z.custom<HostSession>((value) => typeof value === "object" && value !== null).default(() => new EnvHostSession()),
  env: z.record(z.string(), z.string().optional()),
  trackerIdentity: z
    .custom<() => string | undefined>((value) => typeof value === "function")
    .describe("The tracker the mission is keyed by; when it cannot be resolved the run is left alone"),
});
export type MissionRepositoryRecorderProps = z.input<typeof MissionRepositoryRecorderPropsSchema>;

/**
 * Adds the repository a mission worktree was created in, named by its
 * `origin` remote, to the mission's stored run and to the calling session's
 * marker, once per repository. A repository without a usable origin is not
 * recorded, and the run or marker the mission does not have is left absent.
 * It never throws, writing a one-line warning to stderr when it cannot record,
 * so recording never fails a worktree that already exists.
 */
export class MissionRepositoryRecorder {
  private readonly runs: MissionRunStore;
  private readonly markers: MissionMarkerStore;
  private readonly session: HostSession;
  private readonly env: Record<string, string | undefined>;
  private readonly trackerIdentity: () => string | undefined;

  constructor(props: MissionRepositoryRecorderProps) {
    const parsed = MissionRepositoryRecorderPropsSchema.parse(props);
    this.runs = parsed.runs;
    this.markers = parsed.markers;
    this.session = parsed.session;
    this.env = parsed.env;
    this.trackerIdentity = parsed.trackerIdentity;
  }

  async record(mission: { scope: MissionScope; id: string }, mainCheckout: string): Promise<void> {
    try {
      const repository = await this.repositoryOf(mainCheckout);
      if (repository === undefined) {
        this.warn(mainCheckout, "its origin remote is missing or not a recognised repository URL");
        return;
      }
      this.recordOnRun(mission, { repository, mainCheckout });
      this.recordOnMarker(mission, { repository, mainCheckout });
    } catch (error) {
      this.warn(mainCheckout, error instanceof Error ? error.message : String(error));
    }
  }

  private warn(mainCheckout: string, reason: string): void {
    process.stderr.write(`warning: ${mainCheckout} was not recorded on the mission: ${reason.split("\n")[0]?.trim() ?? reason}\n`);
  }

  private recordOnRun(mission: { scope: MissionScope; id: string }, entry: MissionRepository): void {
    const trackerIdentity = this.currentMarker(mission)?.trackerIdentity ?? this.trackerIdentity();
    if (trackerIdentity === undefined) return;
    const key = { trackerIdentity, ...mission };
    this.persist(
      entry,
      () => this.runs.adoptIfUnambiguous(key, entry.mainCheckout),
      (run) => this.runs.write(run),
    );
  }

  private recordOnMarker(mission: { scope: MissionScope; id: string }, entry: MissionRepository): void {
    this.persist(
      entry,
      () => this.currentMarker(mission),
      (marker) => this.markers.write(marker),
    );
  }

  /** The calling session's marker, when it belongs to this mission. */
  private currentMarker(mission: { scope: MissionScope; id: string }): MissionMarker | undefined {
    const session = this.session.resolve({ env: this.env });
    if (session === undefined) return undefined;
    const marker = this.markers.read(session.host === "codex" ? "codex" : "claude-code", session.sessionId);
    return marker !== undefined && marker.scope === mission.scope && marker.id === mission.id ? marker : undefined;
  }

  /**
   * Re-reads the record just before writing so a concurrent entry is merged
   * rather than overwritten, then checks the entry persisted and tries once more if it did not.
   */
  private persist<T extends { repositories?: MissionRepository[] | undefined }>(
    entry: MissionRepository,
    read: () => T | undefined,
    write: (next: T) => void,
  ): void {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const current = read();
      if (current === undefined) return;
      const repositories = this.withNewRepository(current.repositories, entry);
      if (repositories === undefined) return;
      write({ ...current, repositories });
      if (this.withNewRepository(read()?.repositories, entry) === undefined) return;
    }
  }

  /** The list with `entry` appended, or undefined when the repository is already on it. */
  private withNewRepository(current: MissionRepository[] | undefined, entry: MissionRepository): MissionRepository[] | undefined {
    const existing = current ?? [];
    return existing.some((candidate) => candidate.repository === entry.repository && candidate.mainCheckout === entry.mainCheckout) ? undefined : [...existing, entry];
  }

  private async repositoryOf(mainCheckout: string): Promise<string | undefined> {
    const { stdout } = await execFileAsync("git", ["config", "--get", "remote.origin.url"], { cwd: mainCheckout });
    const remote = GitRemoteUrlSchema.safeParse(stdout);
    return remote.success ? `${remote.data.owner}/${remote.data.name}` : undefined;
  }
}
