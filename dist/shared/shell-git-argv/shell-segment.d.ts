/**
 * One simple command from a shell line, split on operators outside quotes.
 * `unresolved[i]` is true when `tokens[i]` held an unknown variable or a
 * command substitution, so its text is not the value the shell would use.
 */
export interface ShellSegment {
    tokens: string[];
    unresolved: boolean[];
}
