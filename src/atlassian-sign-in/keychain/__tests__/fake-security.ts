import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface FakeSecurityAnswers {
  add?: string;
  find?: string;
  remove?: string;
}

export interface FakeSecurity {
  path: string;
  /** One line per call: the arguments. */
  calls(): string[];
  /** One line per line written to `security -i`. */
  input(): string[];
  /** The stored value of an entry, or `undefined` when there is none. */
  entry(id: string): string | undefined;
  put(id: string, value: string): void;
}

/**
 * A `security` that keeps entries as files in its own folder. It answers only `-i` with an
 * `add-generic-password` line, and `find-` and `delete-generic-password` for the flight-rules
 * service; every other call fails. An answer replaces what one of the three does.
 */
export function installFakeSecurity(directory: string, answers: FakeSecurityAnswers = {}): FakeSecurity {
  const path = join(directory, "fake-security");
  const lines = (name: string): string[] => {
    const file = join(directory, name);
    return existsSync(file) ? readFileSync(file, "utf8").trimEnd().split("\n") : [];
  };
  const add = answers.add ?? `printf '%s\\n' "$value" > "$dir/entry-$id"`;
  const find = answers.find ?? `if [ -f "$dir/entry-$id" ]; then /bin/cat "$dir/entry-$id"; else exit 44; fi`;
  const remove = answers.remove ?? `if [ -f "$dir/entry-$id" ]; then /bin/rm "$dir/entry-$id"; else exit 44; fi`;

  writeFileSync(
    path,
    `#!/bin/sh
dir="${directory}"
printf '%s\\n' "$*" >> "$dir/calls.log"
unexpected() { printf 'unexpected security call\\n' >&2; exit 97; }
case "$*" in
  "-i")
    IFS= read -r line
    printf '%s\\n' "$line" >> "$dir/input.log"
    set -- $line
    [ "$1 $2 $3 $4 $5 $7 $#" = "add-generic-password -U -s flight-rules -a -w 8" ] || unexpected
    id=$6; value=$8
    ${add} ;;
  "find-generic-password -s flight-rules -a "*" -w")
    id=$5
    ${find} ;;
  "delete-generic-password -s flight-rules -a "*)
    id=$5
    ${remove} ;;
  *) unexpected ;;
esac
`,
  );
  chmodSync(path, 0o755);

  return {
    path,
    calls: () => lines("calls.log"),
    input: () => lines("input.log"),
    entry: (id) => lines(`entry-${id}`)[0],
    put: (id, value) => writeFileSync(join(directory, `entry-${id}`), `${value}\n`),
  };
}
