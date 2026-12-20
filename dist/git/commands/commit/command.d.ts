import { Command } from "commander";
import type { CommitAttribution } from "../../git-executor/commit-attribution.schema.js";
import type { ActingIdentity } from "../../../github-app/acting-identity.schema.js";
import { type GitExecutor } from "../../git-executor/git-executor.js";
import type { OperationRegistry } from "../../../operations/operation-registry.js";
import { CheckoutLeaseGuard } from "../../checkout-lease/checkout-lease-guard.js";
/**
 * `checkout`, `merge`, `commit` and `push` run under the main checkout's lease
 * when they run in the main checkout, so two sessions never change it at once.
 * `getGitExecutor` supplies the executor a forced push or forced amend runs
 * through directly: force is a CLI-only capability, so the shared git-push and
 * git-commit operations that MCP serves have no force input.
 */
export declare function createGitCommand(registry: OperationRegistry, getGitExecutor: () => GitExecutor, guard?: CheckoutLeaseGuard, getCommitAttribution?: () => Promise<CommitAttribution>, getActingIdentity?: () => ActingIdentity): Command;
