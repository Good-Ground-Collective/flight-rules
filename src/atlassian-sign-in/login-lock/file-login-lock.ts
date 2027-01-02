import { randomUUID } from "node:crypto";
import { utimesSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { mailboxFiles } from "../../session-mailbox/mailbox-files/mailbox-files.js";
import { SystemErrorCodeSchema } from "../system-error-code.schema.js";
import { FileLoginLockPropsSchema, type FileLoginLockProps } from "./file-login-lock.schema.js";
import { LoginLockBusyError, LoginLockUnavailableError } from "./login-lock-errors.js";
import type { LoginLock, LoginLockRequest } from "./login-lock.js";
import { WatchedLockFile } from "./watched-lock-file.js";

/**
 * A lock file beside the login, holding its holder's random token, that stays held across
 * `await`s. The holder refreshes it, and a waiter breaks one that has stopped changing, under a
 * short-lived guard file named for the lock being broken. Process ids play no part, because
 * containers can share a home folder.
 */
export class FileLoginLock implements LoginLock {
  private readonly path: string;
  private readonly refreshMs: number;
  private readonly confirmMs: number;
  private readonly staleMs: number;
  private readonly pollMs: number;

  constructor(props: FileLoginLockProps) {
    const parsed = FileLoginLockPropsSchema.parse(props);
    this.path = `${parsed.loginPath}.lock`;
    this.refreshMs = parsed.refreshMs;
    this.confirmMs = parsed.confirmMs;
    this.staleMs = parsed.staleMs;
    this.pollMs = parsed.pollMs;
  }

  async exclusive<T>(request: LoginLockRequest<T>): Promise<T> {
    const token = randomUUID();
    const lock = this.watch(this.path);
    const guards = new Map<string, WatchedLockFile>();
    const deadline = performance.now() + request.waitMs;

    while (!this.claim(token, lock, guards)) {
      const instead = await request.whileBusy?.();
      if (instead !== undefined) return instead;

      const leftMs = deadline - performance.now();
      if (leftMs <= 0) throw new LoginLockBusyError({ path: this.path, waitMs: request.waitMs });
      await delay(Math.min(leftMs, this.pollMs * (1 + Math.random())));
    }

    const refresh = setInterval(() => this.refresh(token), this.refreshMs).unref();
    try {
      return await request.action({ stillHeld: () => this.holds(this.path, token) });
    } finally {
      clearInterval(refresh);
      this.release(this.path, token);
    }
  }

  private watch(path: string): WatchedLockFile {
    return new WatchedLockFile({ path, confirmMs: this.confirmMs, staleMs: this.staleMs });
  }

  /** One try at the lock, clearing away what dead processes left. */
  private claim(token: string, lock: WatchedLockFile, guards: Map<string, WatchedLockFile>): boolean {
    try {
      if (mailboxFiles.createExclusive(this.path, token)) return true;

      this.breakIfAbandoned(token, lock, guards);
      return mailboxFiles.createExclusive(this.path, token);
    } catch (error) {
      throw new LoginLockUnavailableError({ path: this.path, code: SystemErrorCodeSchema.parse(error) });
    }
  }

  /**
   * Breaks an abandoned lock under a guard named for the lock as it was seen. A dead breaker's
   * guard is not cleared to be made again, which two waiters could do over each other: the next
   * breaker makes the guard with the next number. The dead ones are removed only by the breaker
   * that removed the lock, and a waiter that makes one anew after that finds another lock.
   *
   * The guards are looked at while the lock is still being watched, so that a dead guard and a
   * dead lock are waited out together.
   */
  private breakIfAbandoned(token: string, lock: WatchedLockFile, guards: Map<string, WatchedLockFile>): void {
    const seen = lock.observe();
    if (seen === undefined) return;

    const deadGuards: string[] = [];
    let guardPath = lock.breakGuardPath(seen.mark, 0);
    for (;;) {
      const watch = guards.get(guardPath) ?? this.watch(guardPath);
      guards.set(guardPath, watch);
      const guard = watch.observe();
      if (guard === undefined) break;
      if (!guard.abandoned) return;

      deadGuards.push(guardPath);
      guardPath = lock.breakGuardPath(seen.mark, deadGuards.length);
    }

    if (!seen.abandoned || !mailboxFiles.createExclusive(guardPath, token)) return;
    try {
      if (lock.removeIfStill(seen.mark)) {
        for (const dead of deadGuards) mailboxFiles.remove(dead);
      }
    } finally {
      this.release(guardPath, token);
    }
  }

  private holds(path: string, token: string): boolean {
    try {
      return mailboxFiles.read(path) === token;
    } catch {
      return false;
    }
  }

  /** A failed refresh is dropped: at worst the lock is taken over, which `stillHeld` then reports. */
  private refresh(token: string): void {
    if (!this.holds(this.path, token)) return;
    try {
      const now = new Date(Date.now());
      utimesSync(this.path, now, now);
    } catch {
      return;
    }
  }

  /** Removes only a file holding this token. A failure is dropped so that it hides no result of the action. */
  private release(path: string, token: string): void {
    if (!this.holds(path, token)) return;
    try {
      mailboxFiles.remove(path);
    } catch {
      return;
    }
  }
}
