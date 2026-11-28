import { Command } from "commander";
import { type GitExecutor } from "../../git-executor/git-executor.js";
import type { OperationRegistry } from "../../../operations/operation-registry.js";
/**
 * `getGitExecutor` supplies the executor a forced push runs through directly:
 * force is a CLI-only capability, so the shared push operation that MCP serves
 * has no force input.
 */
export declare function createGitCommand(registry: OperationRegistry, getGitExecutor?: () => GitExecutor): Command;
