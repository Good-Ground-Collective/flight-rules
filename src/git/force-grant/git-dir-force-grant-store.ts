import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { ForceGrantRepositoryError } from "./force-grant-errors.js";
import { ForceGrantHoursSchema } from "./force-grant-hours.js";
import type { ForceGrantStore } from "./force-grant-store.js";

const GitDirForceGrantStorePropsSchema = z.object({
  cwd: z.string().min(1).describe("Any directory inside the repository; every worktree of it shares one grant"),
});

const StoredGrantSchema = z.object({
  expiresAt: z.iso.datetime().transform((value) => Date.parse(value)),
});

const maxGrantLifetimeMs = 24 * 3_600_000;

/**
 * Keeps the grant as `flight-rules/force-grant.json` in the repository's
 * common git dir, which the main checkout and every linked worktree share
 * and which the working tree never tracks. A grant file whose expiry lies
 * more than 24 hours ahead is not live, so a hand-written file cannot grant
 * force indefinitely.
 */
export class GitDirForceGrantStore implements ForceGrantStore {
  private readonly cwd: string;

  constructor(props: z.input<typeof GitDirForceGrantStorePropsSchema>) {
    this.cwd = GitDirForceGrantStorePropsSchema.parse(props).cwd;
  }

  /** The absolute path the grant is stored at; throws `ForceGrantRepositoryError` outside a repository. */
  path(): string {
    try {
      const commonDir = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
        cwd: this.cwd,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
      return join(commonDir, "flight-rules", "force-grant.json");
    } catch (cause) {
      throw new ForceGrantRepositoryError({ cwd: this.cwd, cause });
    }
  }

  grant(hours: number): Date {
    const validHours = ForceGrantHoursSchema.parse(hours);
    const file = this.path();
    const expiresAt = new Date(Date.now() + validHours * 3_600_000);

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ expiresAt: expiresAt.toISOString() }) + "\n");
    return expiresAt;
  }

  revoke(): boolean {
    const file = this.path();
    const existed = this.isLive();
    rmSync(file, { force: true });
    return existed;
  }

  isLive(): boolean {
    try {
      const stored = StoredGrantSchema.parse(JSON.parse(readFileSync(this.path(), "utf8")));
      const now = Date.now();
      return stored.expiresAt > now && stored.expiresAt - now <= maxGrantLifetimeMs;
    } catch {
      return false;
    }
  }
}
