import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface FakeGh {
  /** A PATH holding only this fake, so no real `gh` can be reached. */
  path: string;
  /** One line per call: the arguments and the variables `gh` was given. */
  calls(): string[];
}

/** Answers `auth token` with a new made-up token on each call. */
export const numberedToken = `n=0; while read -r _; do n=$((n+1)); done < "$log"; printf 'gho_fake_%s\\n' "$n"`;

/** A `gh` that answers only `auth token --hostname github.com`, by running `answer`; every other call fails. */
export function installFakeGh(directory: string, answer: string = numberedToken): FakeGh {
  const bin = join(directory, "fake-gh-bin");
  const log = join(directory, "fake-gh.log");
  mkdirSync(bin, { recursive: true });
  writeFileSync(
    join(bin, "gh"),
    `#!/bin/sh
log="${log}"
printf '%s|%s|%s|%s\\n' "$*" "\${GH_TOKEN-unset}" "\${GITHUB_TOKEN-unset}" "\${GH_PROMPT_DISABLED-unset}" >> "$log"
case "$*" in
  "auth token --hostname github.com") ${answer} ;;
  *) printf 'unexpected gh call: %s\\n' "$*" >&2; exit 97 ;;
esac
`,
  );
  chmodSync(join(bin, "gh"), 0o755);
  return {
    path: bin,
    calls: () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []),
  };
}
