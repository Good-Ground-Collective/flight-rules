import { z } from "zod";
export interface ForceGateDecision {
    hookSpecificOutput: {
        hookEventName: "PreToolUse";
        permissionDecision: "deny" | "ask";
        permissionDecisionReason: string;
    };
}
declare const ForceGatePropsSchema: z.ZodObject<{
    env: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
}, z.core.$strip>;
export interface GitVerb {
    name: string;
    args: string[];
}
/**
 * Keeps history rewrites a human decision. An agent's `flight-rules git push
 * --force` or `flight-rules git commit --amend --force` asks the human for
 * approval through Claude Code's permission prompt, unless the human holds a
 * live force grant for the repo. Any agent attempt to run `force-grant` is
 * denied, because a grant only means something when the human made it.
 * Command parsing is best-effort: anything it cannot read passes untouched.
 */
export declare class ForceGate {
    private readonly env;
    constructor(props?: z.input<typeof ForceGatePropsSchema>);
    decide(payload: unknown): ForceGateDecision | undefined;
    /** The flight-rules git verbs one simple command runs, looking through the same wrappers `decide` does. */
    verbsOf(tokens: string[]): GitVerb[];
    private gitVerbs;
    /**
     * The flight-rules git verbs a simple command runs, looking through the
     * wrappers an agent could put in front of it: command prefixes, `npx`,
     * `node <script>`, and shells or `eval` running a string, which is parsed
     * again up to a small depth.
     */
    private segmentVerbs;
    private reparse;
    private shellScript;
    private skipPrefixOptions;
    private skipOptions;
    private verbAfterGlobalOptions;
    private nodeScriptVerbs;
    private npxVerbs;
    private forces;
    private hasLiveGrant;
    private denyGrant;
    private askForForce;
}
export {};
