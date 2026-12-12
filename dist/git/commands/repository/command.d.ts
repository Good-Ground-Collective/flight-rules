import { Command } from "commander";
import type { OperationRegistry } from "../../../operations/operation-registry.js";
/** `repository locate` tells a skill where a repository is cloned on this machine. */
export declare function createRepositoryCommand(registry: OperationRegistry): Command;
