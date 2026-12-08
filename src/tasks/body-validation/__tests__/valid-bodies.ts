/** A body that follows the layered body format, with `note` as its Problem Statement. */
export function layeredBody(note: string): string {
  return `## Problem Statement\n\n${note}\n\n## Solution\n\nAddress it.\n\n## Acceptance Criteria\n\n- [ ] It is addressed.\n`
}

/** A body that follows the bug report format, with `note` as its Symptom. */
export function bugReportBody(note: string): string {
  return [
    `## Symptom\n\n${note}`,
    '## Steps To Reproduce\n\n1. Run the command.',
    '## Expected vs Actual\n\nIt should pass; it fails.',
    '## Fixed When\n\n- [ ] The command passes.',
  ].join('\n\n') + '\n'
}
