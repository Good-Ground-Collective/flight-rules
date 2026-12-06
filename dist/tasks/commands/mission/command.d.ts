import { Command } from "commander";
export declare class InvalidMissionIdError extends Error {
    name: string;
}
/**
 * `mission start` and `mission stop` only acknowledge. The session's
 * mission-marker hook sees the command in the shell payload and records or
 * clears the marker, so a skill never handles a session id.
 */
export declare function createMissionCommand(): Command;
