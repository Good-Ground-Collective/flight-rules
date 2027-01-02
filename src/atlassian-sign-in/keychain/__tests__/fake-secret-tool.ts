import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface FakeSecretToolAnswers {
  store?: string;
  lookup?: string;
  clear?: string;
  search?: string;
}

export interface FakeSecretTool {
  /** A folder holding only the fake, named `secret-tool`, to put on `PATH`. */
  directory: string;
  path: string;
  /** One line per call: the arguments. */
  calls(): string[];
  /** Exactly what the last `store` got on standard input. */
  input(): string | undefined;
  /** The stored value of an entry, or `undefined` when there is none. */
  entry(id: string): string | undefined;
  put(id: string, value: string): void;
  /** Locks the keyring, with no one to answer its prompt. */
  lock(): void;
}

/**
 * A `secret-tool` that keeps entries as files in its own folder, and answers as 0.20.5 does with
 * gnome-keyring. It answers only these calls, each for the `service flight-rules account <id>`
 * attributes, and every other call fails: `store --label=flight-rules Jira login`, `lookup`,
 * `clear` and `search`. While locked, `lookup` and `clear` end with status 1 and say nothing,
 * `store` says why, and `search` still shows that an entry is there. An answer replaces what one
 * of the four does.
 */
export function installFakeSecretTool(directory: string, answers: FakeSecretToolAnswers = {}): FakeSecretTool {
  const path = join(directory, "secret-tool");
  const text = (name: string): string | undefined => {
    const file = join(directory, name);
    return existsSync(file) ? readFileSync(file, "utf8") : undefined;
  };
  const locked = `[ -f "$dir/locked" ]`;
  const store =
    answers.store ??
    `if ${locked}; then echo 'secret-tool: Cannot create an item in a locked collection' >&2; exit 1; fi
    /bin/cp "$dir/input" "$dir/entry-$id"`;
  const lookup =
    answers.lookup ??
    `if ${locked} || [ ! -f "$dir/entry-$id" ]; then exit 1; fi
    /bin/cat "$dir/entry-$id"`;
  const clear =
    answers.clear ??
    `if ${locked} || [ ! -f "$dir/entry-$id" ]; then exit 1; fi
    /bin/rm "$dir/entry-$id"`;
  const search =
    answers.search ??
    `if [ -f "$dir/entry-$id" ]; then
      printf '[/org/freedesktop/secrets/collection/login/1]\\nlabel = flight-rules Jira login\\n'
      if ${locked}; then echo 'secret-tool: Cannot get secret of a locked object' >&2; exit 0; fi
      printf 'secret = '; /bin/cat "$dir/entry-$id"; printf '\\n'
    fi`;

  writeFileSync(
    path,
    `#!/bin/sh
dir="${directory}"
printf '%s\\n' "$*" >> "$dir/calls.log"
all="$*"
id=\${all##* }
case "$*" in
  "store --label=flight-rules Jira login service flight-rules account $id")
    /bin/cat > "$dir/input"
    ${store} ;;
  "lookup service flight-rules account $id")
    ${lookup} ;;
  "clear service flight-rules account $id")
    ${clear} ;;
  "search service flight-rules account $id")
    ${search} ;;
  *) echo 'unexpected secret-tool call' >&2; exit 97 ;;
esac
`,
  );
  chmodSync(path, 0o755);
  rmSync(join(directory, "locked"), { force: true });

  return {
    directory,
    path,
    calls: () => text("calls.log")?.trimEnd().split("\n") ?? [],
    input: () => text("input"),
    entry: (id) => text(`entry-${id}`),
    put: (id, value) => writeFileSync(join(directory, `entry-${id}`), value),
    lock: () => writeFileSync(join(directory, "locked"), ""),
  };
}
