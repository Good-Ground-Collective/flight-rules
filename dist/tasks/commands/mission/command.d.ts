import { Command } from "commander";
import { z } from "zod";
import type { PullRequestHost } from "../../../pr/pull-request-host/pull-request-host.js";
import type { Config } from "../../../shared/config.js";
import type { OperationRegistry } from "../../../operations/operation-registry.js";
import type { TaskTracker } from "../../task-tracker/task-tracker.js";
import { MissionMarkerStore } from "../../../hooks/mission-marker/mission-marker-store.js";
import { type HostSession } from "../../../session-mailbox/host-session/host-session.js";
import { GitRepositoryRootFinder } from "../../../hooks/mission-marker/repository-root-finder.js";
import { MissionRunStore } from "../../mission-run/mission-run-store.js";
import { MissionRunError } from "../../mission-run/mission-run-error.js";
import { MissionQuestionStore } from "../../mission-question/mission-question-store.js";
import { MissionQuestionError } from "../../mission-question/mission-question-error.js";
import { RepositoryLeaseStore } from "../../../git/repository-lease/repository-lease-store.js";
export declare class InvalidMissionIdError extends Error {
    name: string;
}
export declare class MissionCycleError extends Error {
    name: string;
}
export { MissionRunError, MissionQuestionError };
declare const MissionCommandLocalPropsSchema: z.ZodObject<{
    runs: z.ZodDefault<z.ZodInstanceOf<MissionRunStore>>;
    questions: z.ZodDefault<z.ZodInstanceOf<MissionQuestionStore>>;
    repositoryRoots: z.ZodDefault<z.ZodInstanceOf<GitRepositoryRootFinder>>;
    trackerIdentity: z.ZodDefault<z.ZodCustom<() => string, () => string>>;
    directoryTrackerIdentity: z.ZodDefault<z.ZodCustom<(directory: string) => string | undefined, (directory: string) => string | undefined>>;
    markers: z.ZodDefault<z.ZodInstanceOf<MissionMarkerStore>>;
    leases: z.ZodDefault<z.ZodInstanceOf<RepositoryLeaseStore>>;
    session: z.ZodDefault<z.ZodCustom<HostSession, HostSession>>;
    env: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
    cwd: z.ZodDefault<z.ZodCustom<() => string, () => string>>;
    now: z.ZodDefault<z.ZodCustom<() => Date, () => Date>>;
}, z.core.$strip>;
export type MissionCommandLocalProps = z.input<typeof MissionCommandLocalPropsSchema>;
export declare const missingSessionIdMessage = "no session id; run this from a Claude Code or Codex session, or pass `--session <id>`";
/**
 * A mission is identified by the tracker it reads, its scope and its id, so
 * every command runs from any directory, inside a git checkout or not. A run
 * stored before that, under the checkout it started in, is found through the
 * checkout the command runs in or by scanning, and adopted under the new key.
 * `mission status` prints a mission's classified state as JSON, with the run
 * stored for it. `mission start` records the go-ahead for the
 * scope, or with `--resume` reads back the one already stored. `mission settle` records an item the run has given up on.
 * `mission hold` and `mission unhold` pause the run and lift the pause.
 * `mission question` records, lists and closes the questions put to a person
 * while the mission runs, in a file of their own that `start` and `stop` leave
 * alone. `mission stop` removes the stored run itself, so a stop clears it even where
 * no hook fires, such as in a sub-agent. The session's mission-marker hook sees
 * `mission start` and `mission stop` in the shell payload and records or clears
 * the session's marker, so a skill never handles a session id. `mission start`
 * also takes the scope's lease, which another live session holding it refuses,
 * and `mission stop` releases it, then sweeps the mission's worktrees in every
 * repository the run recorded, and reports what each sweep did, an error in one
 * not stopping the others. `mission lease acquire` and `mission lease
 * release` take and release the same scope lease for the calling session
 * without a run or a session marker, for a skill that drains a scope within one
 * turn and must not keep the session going past it.
 */
export declare function createMissionCommand(getTracker: () => TaskTracker, getPrHost: () => PullRequestHost, getConfig?: () => Pick<Config, "inProgressStatus" | "inReviewStatus" | "verificationStatus" | "doneStatus" | "maxTicketsInFlight">, registry?: OperationRegistry, localProps?: MissionCommandLocalProps): Command;
