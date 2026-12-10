import { AttributionStripper } from "../../shared/attribution-stripper/attribution-stripper.js";
import { CommitGuard, PreToolUseInputSchema } from "../commit-guard/commit-guard.js";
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
export class PreBashHook {
  private readonly mainCheckoutGuard: MainCheckoutGuard;
  private readonly guard: CommitGuard;
  private readonly forceGate: ForceGate;
  private readonly stripper: AttributionStripper;

  constructor(props: PreBashHookProps = {}) {
    this.mainCheckoutGuard = props.mainCheckoutGuard ?? new MainCheckoutGuard();
    this.guard = props.guard ?? new CommitGuard();
    this.forceGate = props.forceGate ?? new ForceGate();
    this.stripper = props.stripper ?? new AttributionStripper();
  }

  handle(payload: unknown): PreToolUseDecision | ForceGateDecision | PreToolUseRewrite | undefined {
    const blocked = this.mainCheckoutGuard.decide(payload);
    if (blocked !== undefined) return blocked;

    const denied = this.guard.decide(payload);
    if (denied !== undefined) return denied;

    const forced = this.forceGate.decide(payload);
    if (forced?.hookSpecificOutput.permissionDecision === "deny") return forced;

    const parsed = PreToolUseInputSchema.safeParse(payload);
    if (!parsed.success || parsed.data.tool_name !== "Bash") return forced;
    const toolInput = parsed.data.tool_input;
    const command = toolInput?.command;
    if (toolInput === undefined || command === undefined) return forced;

    const stripped = this.stripper.stripCommand(command);
    if (stripped === undefined) return forced;
    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        updatedInput: { ...toolInput, command: stripped },
        ...(forced === undefined
          ? {}
          : {
              permissionDecision: "ask" as const,
              permissionDecisionReason: forced.hookSpecificOutput.permissionDecisionReason,
            }),
      },
    };
  }
}
