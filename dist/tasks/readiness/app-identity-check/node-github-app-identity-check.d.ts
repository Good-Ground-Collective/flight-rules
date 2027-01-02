import { type AppIdentityCheckProps } from "./app-identity-check.schema.js";
import type { GitHubAppIdentityCheck, IdentityInspectOptions } from "./github-app-identity-check.js";
import type { ReadinessCheck } from "../readiness.schema.js";
/**
 * Walks the app identity from key file to granted permissions, one check per step.
 * A step that cannot run because an earlier one failed is reported as failed with the reason,
 * so the first failure in the list is the one to fix.
 */
export declare class NodeGitHubAppIdentityCheck implements GitHubAppIdentityCheck {
    private readonly identity;
    private readonly diagnostics;
    constructor(props: AppIdentityCheckProps);
    appLogin(): string | undefined;
    inspect(repo: string, options: IdentityInspectOptions): Promise<ReadinessCheck[]>;
    private bounded;
    private inspectKey;
    private inspectEnvToken;
    private inspectFileToken;
    /** Advisory, because whoever supplies the token owns the file. */
    private tokenFileMode;
    private keyNeverRead;
    private permissionsUnlisted;
    private keyMode;
    private lookup;
    private notInstalled;
    private tokenFailure;
    private remedyFor;
    private permissions;
    private suppliedTokenReadsRepository;
    private failed;
}
