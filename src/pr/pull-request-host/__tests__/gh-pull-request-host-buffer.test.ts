import { describe, it, expect, vi } from 'vitest'

const captured: { options?: { maxBuffer?: number } } = {}

vi.mock('node:child_process', async () => {
  const { promisify } = await import('node:util')
  const execFile = () => undefined
  Object.defineProperty(execFile, promisify.custom, {
    value: async (_file: string, _args: string[], options: { maxBuffer?: number }) => {
      captured.options = options
      return { stdout: 'main\n', stderr: '' }
    },
  })
  return { execFile }
})

import { GhPullRequestHost, defaultMaxBuffer } from '../gh-pull-request-host.js'

describe('GhPullRequestHost default executor', () => {
  it('passes a maxBuffer of at least 64 MiB to execFile', async () => {
    const host = new GhPullRequestHost({ repo: 'o/r' })
    await host.defaultBranch()
    expect(defaultMaxBuffer).toBeGreaterThanOrEqual(64 * 1024 * 1024)
    expect(captured.options?.maxBuffer).toBe(defaultMaxBuffer)
  })
})
