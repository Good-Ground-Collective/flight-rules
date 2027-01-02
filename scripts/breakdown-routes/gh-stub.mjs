import { chmodSync, writeFileSync } from "node:fs";
import { repositorySlug } from "./breakdown.mjs";

/**
 * Writes a `gh` with no login. It answers what `flight-rules check --workflow
 * break-down-work` asks of `gh` (its version, its sign-in and push rights on
 * the sample repository), and notes every other call in `refusals` and fails it.
 */
export function writeGhStub({ path, refusals }) {
  const stub = `#!/bin/sh
case "$*" in
  "--version") echo "gh version 2.99.0 (stub)" ;;
  "auth status") ;;
  "api repos/${repositorySlug} --jq .permissions.push") echo true ;;
  *)
    echo "$*" >> '${refusals}'
    echo "gh is not available here" >&2
    exit 1
    ;;
esac
`;
  writeFileSync(path, stub);
  chmodSync(path, 0o755);
}
