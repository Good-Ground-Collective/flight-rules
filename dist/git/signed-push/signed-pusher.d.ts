import type { SignedPushResult } from "./signed-push-result.schema.js";
import type { SignedPushSpec } from "./signed-push-spec.schema.js";
/** Pushes the current branch to its remote so GitHub signs every commit the push brings. */
export interface SignedPusher {
    push(spec: SignedPushSpec): Promise<SignedPushResult>;
}
