import { readFileSync, rmSync, statSync } from "node:fs";
import { SystemErrorCodeSchema } from "../system-error-code.schema.js";
import { WatchedLockFilePropsSchema, type WatchedLockFileProps } from "./watched-lock-file.schema.js";

/**
 * One waiter's view of a lock file, judging whether whoever made it is gone. A live holder keeps
 * changing the file's time, so a file is abandoned only after it has been seen to stay the same on
 * the monotonic clock: the file's date alone is wrong when the wall clock jumps. A date far from
 * now, in either direction, only shortens how long it is watched.
 *
 * The monotonic clock can run while the machine sleeps, when neither waiter nor holder does. So a
 * gap between two looks longer than half of `confirmMs` starts the watch again, which gives a live
 * holder time to refresh.
 */
export class WatchedLockFile {
  private readonly path: string;
  private readonly confirmMs: number;
  private readonly staleMs: number;
  private seen: { mark: string; since: number; lookedAt: number } | undefined;

  constructor(props: WatchedLockFileProps) {
    const parsed = WatchedLockFilePropsSchema.parse(props);
    this.path = parsed.path;
    this.confirmMs = parsed.confirmMs;
    this.staleMs = parsed.staleMs;
  }

  /** Looks at the file, and gives what it saw only when the file is abandoned. */
  abandonedMark(): string | undefined {
    const file = this.look();
    if (file === undefined) return undefined;
    const now = performance.now();
    const last = this.seen;
    const since = last?.mark === file.mark && now - last.lookedAt <= this.confirmMs / 2 ? last.since : now;
    this.seen = { mark: file.mark, since, lookedAt: now };

    const datedFarOff = Math.abs(Date.now() - file.modifiedMs) > this.staleMs;
    const watchedMs = now - since;
    return watchedMs >= (datedFarOff ? this.confirmMs : this.staleMs) ? file.mark : undefined;
  }

  /** Removes the file only while it is still as it was seen. */
  removeIfStill(mark: string): void {
    if (this.look()?.mark === mark) rmSync(this.path, { force: true });
  }

  private look(): { mark: string; modifiedMs: number } | undefined {
    try {
      const modifiedMs = statSync(this.path).mtimeMs;
      return { mark: `${modifiedMs}:${readFileSync(this.path, "utf8")}`, modifiedMs };
    } catch (error) {
      if (SystemErrorCodeSchema.parse(error) === "ENOENT") return undefined;
      throw error;
    }
  }
}
