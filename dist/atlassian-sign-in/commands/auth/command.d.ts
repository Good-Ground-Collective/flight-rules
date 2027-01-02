import { Command } from "commander";
import { type AuthCommandProps } from "./command.schema.js";
/**
 * `auth login jira` signs the person in through their browser and saves the login for this computer
 * account, `auth status` shows that login and `auth logout` removes it. They are commands only,
 * never operations: approving a sign-in takes a person.
 */
export declare function createAuthCommand(props: AuthCommandProps): Command;
