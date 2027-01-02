import { spawn, type ChildProcess } from "node:child_process";
import { AbortableTimeLimit } from "../../shared/time-limit/abortable-time-limit.js";
import type { TimeLimit } from "../../shared/time-limit/time-limit.js";
import type { CommandVersion } from "./command-version.js";
import { PathCommandVersionPropsSchema, type PathCommandVersionProps } from "./path-command-version.schema.js";
import { PlainVersionSchema } from "./plain-version.schema.js";

/** How long `flight-rules --version` may take; the hook that waits for it has a longer timeout. */
export const commandVersionTimeoutMs = 2000;

const outputLimit = 1024;

/**
 * Asks the command on PATH for `--version`. It runs in its own process group, which is killed once the limit passes,
 * because the command is often a shell shim whose own child holds the output pipe open.
 */
export class PathCommandVersion implements CommandVersion {
  private readonly cwd: string;
  private readonly env: Record<string, string | undefined>;
  private readonly limit: TimeLimit = new AbortableTimeLimit({
    timeoutMs: commandVersionTimeoutMs,
    expiryMessage: "flight-rules --version did not answer in time",
  });

  constructor(props: PathCommandVersionProps) {
    const parsed = PathCommandVersionPropsSchema.parse(props);
    this.cwd = parsed.cwd;
    this.env = parsed.env;
  }

  async read(): Promise<string | undefined> {
    try {
      const output = await this.limit.run((signal) => this.output(signal));
      return PlainVersionSchema.safeParse(output).data;
    } catch {
      return undefined;
    }
  }

  private output(signal: AbortSignal): Promise<string | undefined> {
    return new Promise((resolve, reject) => {
      const child = spawn("flight-rules", ["--version"], {
        cwd: this.cwd,
        env: this.env,
        detached: true,
        stdio: ["ignore", "pipe", "ignore"],
      });
      let output = "";

      child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
        output = (output + chunk).slice(0, outputLimit);
      });
      child.on("error", reject);
      child.on("close", (code) => resolve(code === 0 ? output : undefined));
      signal.addEventListener("abort", () => this.abandon(child), { once: true });
    });
  }

  private abandon(child: ChildProcess): void {
    child.stdout?.destroy();
    child.unref();
    if (child.pid === undefined) return;
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      return;
    }
  }
}
