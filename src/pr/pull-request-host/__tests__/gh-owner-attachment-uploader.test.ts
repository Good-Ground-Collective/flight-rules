import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { describe, expect, it, vi } from 'vitest'
import { GhOwnerAttachmentUploader } from '../gh-owner-attachment-uploader.js'

describe('GhOwnerAttachmentUploader', () => {
  const body = '## What Was Changed\n\n![A](./a.png)\n'

  it('sends every attachment in one owner edit call carrying the rendered body, then removes the temp file', async () => {
    const seen: Array<{ file: string; contents: string; options: unknown; args: readonly string[] }> = []
    const execFile = vi.fn(async (_file: string, args: readonly string[], options?: unknown) => {
      const file = args[args.indexOf('--body-file') + 1] as string
      seen.push({ file, contents: await readFile(file, 'utf8'), options, args })
      return { stdout: '', stderr: '' }
    })
    const uploader = new GhOwnerAttachmentUploader({ repo: 'o/r', execFile })

    const unsent = await uploader.upload(42, ['./a.png#A', './b.png#B'], body)

    expect(unsent).toEqual([])
    expect(seen).toHaveLength(1)
    const [call] = seen
    expect(call?.args.filter((arg) => arg !== call.file)).toEqual([
      'pr', 'edit', '42', '--repo', 'o/r', '--body-file', '--attach', './a.png#A', '--attach', './b.png#B',
    ])
    expect(call?.options).toEqual({ asOwner: true })
    expect(call?.contents).toBe(body)
    expect(existsSync(call?.file ?? '')).toBe(false)
  })

  it('reports every attachment unsent with the failure reason and removes the temp file', async () => {
    let bodyFile = ''
    const execFile = vi.fn(async (_file: string, args: readonly string[]) => {
      bodyFile = args[args.indexOf('--body-file') + 1] as string
      throw Object.assign(new Error('failed'), { stderr: 'gh: not logged in\n' })
    })
    const uploader = new GhOwnerAttachmentUploader({ repo: 'o/r', execFile })

    const unsent = await uploader.upload(42, ['./a.png#A', './b.png#B'], body)

    expect(execFile).toHaveBeenCalledTimes(1)
    expect(unsent).toEqual([
      { attachment: './a.png#A', reason: 'gh: not logged in' },
      { attachment: './b.png#B', reason: 'gh: not logged in' },
    ])
    expect(bodyFile).not.toBe('')
    expect(existsSync(bodyFile)).toBe(false)
  })

  it('makes no call when there is nothing to attach', async () => {
    const execFile = vi.fn(async () => ({ stdout: '', stderr: '' }))
    const uploader = new GhOwnerAttachmentUploader({ repo: 'o/r', execFile })

    expect(await uploader.upload(42, [], body)).toEqual([])
    expect(execFile).not.toHaveBeenCalled()
  })
})
