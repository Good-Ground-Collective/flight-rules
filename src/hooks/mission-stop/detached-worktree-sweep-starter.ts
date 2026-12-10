import { spawn } from "node:child_process";
import { z } from "zod";

const DetachedWorktreeSweepStarterPropsSchema = z.object({
  executable: z.string().min(1).default(() => process.execPath),
  binPath: z.string().min(1).default(() => process.argv[1] ?? "flight-rules"),
});
export type DetachedWorktreeSweepStarterProps = z.input<typeof DetachedWorktreeSweepStarterPropsSchema>;

/**
 * Starts `flight-rules worktree sweep --mission <scope> <id>` as a process of
 * its own that outlives the Stop hook. The hook process is ended as soon as it
 * answers, so a sweep run inside it would be cut off halfway.
 */
export class DetachedWorktreeSweepStarter {
  private readonly executable: string;
  private readonly binPath: string;

  constructor(props: DetachedWorktreeSweepStarterProps = {}) {
    const parsed = DetachedWorktreeSweepStarterPropsSchema.parse(props);
    this.executable = parsed.executable;
    this.binPath = parsed.binPath;
  }

  start(scope: string, id: string, repositoryRoot: string): void {
    const child = spawn(this.executable, [this.binPath, "worktree", "sweep", "--mission", scope, id], {
      cwd: repositoryRoot,
      detached: true,
      stdio: "ignore",
    });
    child.on("error", () => undefined);
    child.unref();
  }
}
