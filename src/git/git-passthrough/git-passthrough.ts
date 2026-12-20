import { spawn } from "node:child_process";
import { z } from "zod";

type SpawnFn = typeof spawn;

const NodeGitPassthroughPropsSchema = z.object({
  cwd: z.string().min(1).optional(),
  env: z.record(z.string(), z.string().optional()).default(() => ({ ...process.env })),
  extraEnv: z.record(z.string(), z.string()).default({}),
  spawn: z.custom<SpawnFn>((value) => typeof value === "function").default(() => spawn),
});

export type NodeGitPassthroughProps = z.input<typeof NodeGitPassthroughPropsSchema>;

/** Runs git exactly as given, with the terminal attached, and reports how it exited. */
export interface GitPassthrough {
  run(args: readonly string[]): Promise<number>;
}

/** Spawns the host git with inherited stdio so the person at the terminal sees git's own output and prompts. */
export class NodeGitPassthrough implements GitPassthrough {
  private readonly cwd: string | undefined;
  private readonly env: NodeJS.ProcessEnv;
  private readonly extraEnv: Record<string, string>;
  private readonly spawnProcess: SpawnFn;

  constructor(props: NodeGitPassthroughProps = {}) {
    const valid = NodeGitPassthroughPropsSchema.parse(props);
    this.cwd = valid.cwd;
    this.env = valid.env;
    this.extraEnv = valid.extraEnv;
    this.spawnProcess = valid.spawn;
  }

  run(args: readonly string[]): Promise<number> {
    return new Promise((resolvePromise, reject) => {
      const child = this.spawnProcess("git", [...args], {
        stdio: "inherit",
        env: { ...this.env, ...this.extraEnv },
        ...(this.cwd === undefined ? {} : { cwd: this.cwd }),
      });
      child.once("error", reject);
      child.once("close", (code, signal) => {
        resolvePromise(code ?? (signal === null ? 1 : 128));
      });
    });
  }
}
