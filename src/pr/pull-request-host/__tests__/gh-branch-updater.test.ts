import { describe, expect, it, vi } from 'vitest'
import { GhBranchUpdater } from '../gh-branch-updater.js'

describe('GhBranchUpdater', () => {
  const updateArgs = ['api', '--method', 'PUT', 'repos/o/r/pulls/7/update-branch', '-f', 'expected_head_sha=abc123']

  it('puts the expected head and reports GitHub\'s message when it accepts', async () => {
    const execFileFn = vi.fn(async () => ({ stdout: '{"message":"Updating pull request branch.","url":"u"}', stderr: '' }))
    const updater = new GhBranchUpdater({ repo: 'o/r', execFile: execFileFn })
    expect(await updater.update(7, 'abc123')).toEqual({ status: 'accepted', message: 'Updating pull request branch.' })
    expect(execFileFn).toHaveBeenCalledWith('gh', updateArgs)
  })

  it.each(['', '{"url":"u"}', 'not json'])('falls back to the default message when stdout %j has no usable message', async (stdout) => {
    const execFileFn = vi.fn(async () => ({ stdout, stderr: '' }))
    const updater = new GhBranchUpdater({ repo: 'o/r', execFile: execFileFn })
    expect(await updater.update(7, 'abc123')).toEqual({ status: 'accepted', message: 'Updating pull request branch.' })
  })

  it('returns a GitHub message that differs from the fallback verbatim', async () => {
    const execFileFn = vi.fn(async () => ({ stdout: '{"message":"Queued for update."}', stderr: '' }))
    const updater = new GhBranchUpdater({ repo: 'o/r', execFile: execFileFn })
    expect(await updater.update(7, 'abc123')).toEqual({ status: 'accepted', message: 'Queued for update.' })
  })

  it('reports a 422 as rejected with GitHub\'s message, once', async () => {
    const execFileFn = vi.fn(async () => {
      throw Object.assign(new Error('failed'), { stdout: '{"message":"merge conflict between base and head"}', stderr: 'gh: merge conflict (HTTP 422)' })
    })
    const updater = new GhBranchUpdater({ repo: 'o/r', execFile: execFileFn })
    expect(await updater.update(7, 'abc123')).toEqual({ status: 'rejected', message: 'merge conflict between base and head' })
    expect(execFileFn).toHaveBeenCalledTimes(1)
  })

  it('falls back to the first stderr line when a 422 body has no message', async () => {
    const execFileFn = vi.fn(async () => {
      throw Object.assign(new Error('failed'), { stdout: '', stderr: 'gh: head moved (HTTP 422)\nmore' })
    })
    const updater = new GhBranchUpdater({ repo: 'o/r', execFile: execFileFn })
    expect(await updater.update(7, 'abc123')).toEqual({ status: 'rejected', message: 'gh: head moved (HTTP 422)' })
  })

  it('rethrows failures other than a 422', async () => {
    const execFileFn = vi.fn(async () => {
      throw Object.assign(new Error('forbidden'), { stdout: '', stderr: 'gh: Forbidden (HTTP 403)' })
    })
    const updater = new GhBranchUpdater({ repo: 'o/r', execFile: execFileFn })
    await expect(updater.update(7, 'abc123')).rejects.toThrow('forbidden')
  })
})
