import { describe, expect, it } from 'vitest'
import { GitRemoteUrlSchema } from '../git-remote-url.schema.js'

describe('GitRemoteUrlSchema', () => {
  it.each([
    ['git@github.com:Acme/Widget.git', 'github.com', 'acme', 'widget'],
    ['git@github.com:acme/widget', 'github.com', 'acme', 'widget'],
    ['ssh://git@github.com/acme/widget.git', 'github.com', 'acme', 'widget'],
    ['ssh://git@git.example.com:2222/acme/widget.git', 'git.example.com', 'acme', 'widget'],
    ['https://github.com/acme/widget.git', 'github.com', 'acme', 'widget'],
    ['https://user@github.com/acme/widget/', 'github.com', 'acme', 'widget'],
    ['github-work:acme/widget.git', 'github-work', 'acme', 'widget'],
  ])('parses %s', (url, host, owner, name) => {
    expect(GitRemoteUrlSchema.parse(url)).toEqual({ host, owner, name })
  })

  it.each(['/srv/git/widget.git', 'file:///srv/git/widget', 'https://github.com/widget', ''])('rejects %s', (url) => {
    expect(GitRemoteUrlSchema.safeParse(url).success).toBe(false)
  })
})
