import { AttributionStripper } from "../../shared/attribution-stripper/attribution-stripper.js";
import { CommitGuard } from "../commit-guard/commit-guard.js";
import type { PreToolUseDecision } from "../commit-guard/commit-guard.js";
import { MainCheckoutGuard } from "../main-checkout-guard/main-checkout-guard.js";
import { ForceGate } from "../force-gate/force-gate.js";
import type { ForceGateDecision } from "../force-gate/force-gate.js";
export interface PreToolUseRewrite {
    hookSpecificOutput: {
        hookEventName: "PreToolUse";
        updatedInput: Record<string, unknown>;
        permissionDecision?: "ask";
        permissionDecisionReason?: string;
    };
}
export interface PreBashHookProps {
    mainCheckoutGuard?: MainCheckoutGuard;
    guard?: CommitGuard;
    forceGate?: ForceGate;
    stripper?: AttributionStripper;
}
/**
 * The plugin's PreToolUse(Bash) handler. The main checkout guard runs first, then
 * the commit guard, and a deny wins; then the force gate's deny or ask; otherwise a commit or PR
 * command has Claude's attribution trailers removed. A rewrite carries no
 * permission decision unless the force gate asked, in which case the ask is
 * kept alongside the rewrite.
 */
export declare class PreBashHook {
    private readonly mainCheckoutGuard;
    private readonly guard;
    private readonly forceGate;
    private readonly stripper;
    constructor(props?: PreBashHookProps);
    handle(payload: unknown): PreToolUseDecision | ForceGateDecision | PreToolUseRewrite | undefined;
}
