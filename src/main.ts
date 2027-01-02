#!/usr/bin/env node
// Separate from cli.ts so the bundle always runs when invoked, without argv-based main-module sniffing that breaks when the binary is renamed.
import { CommanderError } from 'commander'
import { loginRenewals } from './atlassian-sign-in/renewal/in-process-login-renewals.js'
import { run } from './cli/cli.js'
import { createFlightRules } from './flight-rules/flight-rules.js'
import { ExitCodeError } from './session-mailbox/errors.js'

export { agentFrontmatterParser } from './agents/agent-frontmatter/agent-frontmatter.js'

run(process.argv.slice(2), createFlightRules({ ghLogin: true, jiraLogin: true })).catch(async (err: unknown) => {
  await loginRenewals.finish()
  if (err instanceof CommanderError) {
    // Commander already wrote help/usage/error output; just honor its exit code.
    process.exit(err.exitCode)
  }
  if (err instanceof ExitCodeError) {
    if (err.message !== '') process.stderr.write(`${err.message}\n`)
    process.exit(err.exitCode)
  }
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`)
  process.exit(1)
})
