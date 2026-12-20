import { type GitDataSignedPusherProps } from "./git-data-signed-pusher.schema.js";
import type { SignedPushResult } from "./signed-push-result.schema.js";
import { type SignedPushSpec } from "./signed-push-spec.schema.js";
import type { SignedPusher } from "./signed-pusher.js";
/**
 * Pushes as the app by recreating each local commit through GitHub's Git Data
 * API with no author or committer, which is the only way GitHub signs an
 * app's commit. Every recreated commit must come back verified before the
 * branch moves, and the branch moves once, as a fast-forward. The local
 * branch is then reset to the commit GitHub made, so the app's own pushes
 * leave nothing unpushed and nothing diverged.
 */
export declare class GitDataSignedPusher implements SignedPusher {
    private readonly props;
    private readonly reader;
    private readonly blobLimitBytes;
    private readonly submoduleMode;
    constructor(props: GitDataSignedPusherProps);
    push(spec: SignedPushSpec): Promise<SignedPushResult>;
    private requireFastForward;
    private plan;
    private requireWithinBlobLimit;
    private recreate;
    private entryFor;
    private asText;
    private resetLocal;
}
