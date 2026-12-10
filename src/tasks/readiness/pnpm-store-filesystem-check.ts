import { execFile } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { WorktreeLocator } from "../../git/worktree-locator/worktree-locator.js";
import type { ReadinessCheck } from "./readiness.schema.js";

const defaultWorktreeRoot = ".claude/worktrees";
const checkName = "local:pnpm-store-filesystem";

const PnpmStoreFilesystemCheckPropsSchema = z.object({
  cwd: z.string(),
  env: z.record(z.string(), z.string().optional()),
  timeoutMs: z.int().positive().max(60_000).default(10_000),
  worktreeRoot: z.string().min(1).default(defaultWorktreeRoot),
});

/** Warns when ticket worktrees cannot share the pnpm store by hard link. */
export interface PnpmStoreFilesystemCheck {
  inspect(): Promise<ReadinessCheck>;
}

/**
 * pnpm installs a ticket worktree by hard-linking packages out of its store,
 * which only works when the store and the worktrees sit on one filesystem;
 * across two it copies every package, and each worktree install gets slow.
 * The check is advisory because bind mounts can share a device id and still
 * refuse hard links.
 */
export class NodePnpmStoreFilesystemCheck implements PnpmStoreFilesystemCheck {
  private readonly cwd: string;
  private readonly env: Record<string, string | undefined>;
  private readonly timeoutMs: number;
  private readonly worktreeRoot: string;

  constructor(props: z.input<typeof PnpmStoreFilesystemCheckPropsSchema>) {
    const input = PnpmStoreFilesystemCheckPropsSchema.parse({
      ...props,
      env: props.env === undefined ? undefined : { ...props.env },
    });
    this.cwd = input.cwd;
    this.env = props.env;
    this.timeoutMs = input.timeoutMs;
    this.worktreeRoot = input.worktreeRoot;
  }

  async inspect(): Promise<ReadinessCheck> {
    if (!(await this.usesPnpm())) return this.skipped("not a pnpm repository");

    const storePath = await this.storePath();
    if (storePath === undefined) return this.skipped("pnpm store path is unavailable");

    const main = new WorktreeLocator().mainCheckoutFor(this.cwd) ?? this.cwd;
    const worktreeRoot = resolve(main, this.worktreeRoot);
    const storeDevice = await this.deviceOfNearestAncestor(storePath);
    const worktreeDevice = await this.deviceOfNearestAncestor(worktreeRoot);

    if (storeDevice === worktreeDevice) {
      return {
        name: checkName,
        ok: true,
        required: false,
        code: "AVAILABLE",
        detail: "The pnpm store and the worktree root are on the same filesystem",
      };
    }
    return {
      name: checkName,
      ok: false,
      required: false,
      code: "CROSS_FILESYSTEM",
      detail: `The pnpm store (${storePath}) and the worktree root (${worktreeRoot}) are on different filesystems, so each ticket worktree install copies packages instead of linking them`,
      remedy: "set pnpm storeDir on the same filesystem as the worktree root, or mount both on one volume",
    };
  }

  private skipped(reason: string): ReadinessCheck {
    return {
      name: checkName,
      ok: true,
      required: false,
      code: "SKIPPED",
      detail: `skipped - ${reason}`,
    };
  }

  private async usesPnpm(): Promise<boolean> {
    if (await this.exists(join(this.cwd, "pnpm-lock.yaml"))) return true;
    try {
      const manifest: unknown = JSON.parse(await readFile(join(this.cwd, "package.json"), "utf8"));
      const parsed = z.object({ packageManager: z.string().startsWith("pnpm@") }).safeParse(manifest);
      return parsed.success;
    } catch {
      return false;
    }
  }

  private async storePath(): Promise<string | undefined> {
    try {
      const run = promisify(execFile);
      const { stdout } = await run("pnpm", ["store", "path"], {
        cwd: this.cwd,
        env: { ...this.env },
        timeout: this.timeoutMs,
        killSignal: "SIGKILL",
        maxBuffer: 1024 * 1024,
      });
      const path = stdout.trim();
      return path === "" ? undefined : resolve(this.cwd, path);
    } catch {
      return undefined;
    }
  }

  private async exists(path: string): Promise<boolean> {
    return stat(path).then(
      () => true,
      () => false,
    );
  }

  private async deviceOfNearestAncestor(path: string): Promise<bigint> {
    let current = path;
    for (;;) {
      try {
        return (await stat(current, { bigint: true })).dev;
      } catch {
        const parent = dirname(current);
        if (parent === current) throw new Error(`No existing ancestor of ${path}`);
        current = parent;
      }
    }
  }
}
