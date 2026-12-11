import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { MissionMarkerStore } from "../../../hooks/mission-marker/mission-marker-store.js";
import type { MissionRepository, MissionScope } from "../../../hooks/mission-marker/mission-marker.schema.js";
import { MissionRunStore } from "../../../tasks/mission-run/mission-run-store.js";
import { EnvHostSession, type HostSession } from "../../../session-mailbox/host-session/host-session.js";
import { GitRemoteUrlSchema } from "../../remote-url/git-remote-url.schema.js";

const execFileAsync = promisify(execFile);

const MissionRepositoryRecorderPropsSchema = z.object({
  runs: z.instanceof(MissionRunStore).default(() => new MissionRunStore()),
  markers: z.instanceof(MissionMarkerStore).default(() => new MissionMarkerStore()),
  session: z.custom<HostSession>((value) => typeof value === "object" && value !== null).default(() => new EnvHostSession()),
  env: z.record(z.string(), z.string().optional()).default(() => process.env),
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
 * It never throws, so recording never fails a worktree that already exists.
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
      if (repository === undefined) return;
      this.recordOnRun(mission, { repository, mainCheckout });
      this.recordOnMarker(mission, { repository, mainCheckout });
    } catch {
      return;
    }
  }

  private recordOnRun(mission: { scope: MissionScope; id: string }, entry: MissionRepository): void {
    const trackerIdentity = this.trackerIdentity();
    if (trackerIdentity === undefined) return;
    const run = this.runs.read({ trackerIdentity, ...mission }, entry.mainCheckout);
    if (run === undefined) return;
    const repositories = this.added(run.repositories, entry);
    if (repositories !== undefined) this.runs.write({ ...run, repositories });
  }

  private recordOnMarker(mission: { scope: MissionScope; id: string }, entry: MissionRepository): void {
    const session = this.session.resolve({ env: this.env });
    if (session === undefined) return;
    const marker = this.markers.read(session.host === "codex" ? "codex" : "claude-code", session.sessionId);
    if (marker === undefined || marker.scope !== mission.scope || marker.id !== mission.id) return;
    const repositories = this.added(marker.repositories, entry);
    if (repositories !== undefined) this.markers.write({ ...marker, repositories });
  }

  /** The list with `entry` appended, or undefined when the repository is already on it. */
  private added(current: MissionRepository[] | undefined, entry: MissionRepository): MissionRepository[] | undefined {
    const existing = current ?? [];
    return existing.some((candidate) => candidate.repository === entry.repository && candidate.mainCheckout === entry.mainCheckout) ? undefined : [...existing, entry];
  }

  private async repositoryOf(mainCheckout: string): Promise<string | undefined> {
    const { stdout } = await execFileAsync("git", ["config", "--get", "remote.origin.url"], { cwd: mainCheckout });
    const remote = GitRemoteUrlSchema.safeParse(stdout);
    return remote.success ? `${remote.data.owner}/${remote.data.name}` : undefined;
  }
}
