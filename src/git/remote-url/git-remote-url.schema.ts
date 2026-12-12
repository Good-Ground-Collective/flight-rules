import { z } from 'zod'

const urlForm =
  /^(?:https?|ssh|git):\/\/(?:[^@/\s]+@)?([^/:\s]+)(?::\d+)?\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/
const scpForm = /^(?:[^@/\s]+@)?([^/:\s]+):([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/

/** The host, owner and repository name a git remote URL points at, lowercased; SSH, HTTPS and scp-style URLs all parse. */
export const GitRemoteUrlSchema = z
  .string()
  .trim()
  .transform((url, ctx) => {
    const match = urlForm.exec(url) ?? scpForm.exec(url)
    if (match === null) {
      ctx.addIssue({ code: 'custom', message: 'not a git remote URL naming a host, owner and repository' })
      return z.NEVER
    }
    const [, host = '', owner = '', name = ''] = match
    return { host: host.toLowerCase(), owner: owner.toLowerCase(), name: name.toLowerCase() }
  })

export type GitRemoteUrl = z.output<typeof GitRemoteUrlSchema>
