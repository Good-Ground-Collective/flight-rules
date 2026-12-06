import { Command } from "commander";
import type { PullRequestHost } from "../../../pr/pull-request-host/pull-request-host.js";
import type { Config } from "../../../shared/config.js";
import type { OperationRegistry } from "../../../operations/operation-registry.js";
import type { TaskTracker } from "../../task-tracker/task-tracker.js";
export declare class InvalidMissionIdError extends Error {
    name: string;
}
export declare class MissionCycleError extends Error {
    name: string;
}
/**
 * `mission status` prints a mission's classified state as JSON.
 * `mission start` and `mission stop` only acknowledge. The session's
 * mission-marker hook sees the command in the shell payload and records or
 * clears the marker, so a skill never handles a session id.
 */
export declare function createMissionCommand(getTracker: () => TaskTracker, getPrHost: () => PullRequestHost, getConfig?: () => Pick<Config, "inProgressStatus" | "inReviewStatus">, registry?: OperationRegistry): Command;
