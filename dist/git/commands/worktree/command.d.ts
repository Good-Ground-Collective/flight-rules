import { Command } from "commander";
import { z } from "zod";
import type { PackageInstaller } from "../../package-installer/package-installer.js";
import { SessionLeaseHolders } from "../../repository-lease/session-lease-holders.js";
import { MissionMarkerStore } from "../../../hooks/mission-marker/mission-marker-store.js";
import { MissionRunStore } from "../../../tasks/mission-run/mission-run-store.js";
import { type HostSession } from "../../../session-mailbox/host-session/host-session.js";
import type { Config } from "../../../shared/config.js";
import { type TicketLifecycleAdvancer } from "../../../tasks/ticket-lifecycle/ticket-lifecycle-advancer.js";
declare const WorktreeCommandLocalPropsSchema: z.ZodObject<{
    installer: z.ZodDefault<z.ZodCustom<PackageInstaller, PackageInstaller>>;
    cwd: z.ZodDefault<z.ZodCustom<() => string, () => string>>;
    now: z.ZodDefault<z.ZodCustom<() => Date, () => Date>>;
    env: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
    holders: z.ZodDefault<z.ZodInstanceOf<SessionLeaseHolders>>;
    runs: z.ZodDefault<z.ZodInstanceOf<MissionRunStore>>;
    markers: z.ZodDefault<z.ZodInstanceOf<MissionMarkerStore>>;
    session: z.ZodDefault<z.ZodCustom<HostSession, HostSession>>;
    trackerIdentity: z.ZodOptional<z.ZodCustom<() => string, () => string>>;
    getAdvancer: z.ZodOptional<z.ZodCustom<() => TicketLifecycleAdvancer, () => TicketLifecycleAdvancer>>;
}, z.core.$strip>;
export type WorktreeCommandLocalProps = z.input<typeof WorktreeCommandLocalPropsSchema>;
/**
 * `worktree add` gives a ticket its own git worktree under the main
 * checkout's worktree root, on a branch cut from the freshly fetched
 * `origin/<base>`, and installs its dependencies. `worktree list` shows what
 * has been recorded for the repository. `worktree remove` takes a worktree
 * away only when nothing in it would be lost. `worktree sweep` takes a
 * mission's or a ticket's worktrees away after parking any unfinished work on a
 * local branch, and `worktree prune` clears out what no mission still holds.
 * `worktree add --mission` also records the repository on the mission's run and
 * the session's marker, once per repository.
 * Worktrees are never created
 * from, or switch to, the base branch itself.
 */
export declare function createWorktreeCommand(getConfig?: () => Pick<Config, "worktreeRoot">, localProps?: WorktreeCommandLocalProps): Command;
export {};
