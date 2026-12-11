import { describe, expect, it } from 'vitest'
import { RepositorySlugSchema } from '../repository-slug.schema.js'

describe('RepositorySlugSchema', () => {
  it.each(['acme/widget', 'fixture/example', 'a.b-c_d/e.f-g_h'])('accepts %s', (slug) => {
    expect(RepositorySlugSchema.safeParse(slug).success).toBe(true)
  })

  it.each(['fixture', 'a/b/c', 'a/b=c', 'a b/c', '/repo', 'owner/'])('rejects %s', (slug) => {
    const result = RepositorySlugSchema.safeParse(slug)
    expect(result.success).toBe(false)
  })
})
