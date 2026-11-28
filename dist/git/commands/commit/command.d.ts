import { Command } from "commander";
import { type GitExecutor } from "../../git-executor/git-executor.js";
import type { OperationRegistry } from "../../../operations/operation-registry.js";
/**
 * `getGitExecutor` supplies the executor a forced push or forced amend runs
 * through directly: force is a CLI-only capability, so the shared git-push and
 * git-commit operations that MCP serves have no force input.
 */
export declare function createGitCommand(registry: OperationRegistry, getGitExecutor: () => GitExecutor): Command;
