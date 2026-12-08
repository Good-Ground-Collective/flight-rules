import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { DefaultPullRequestBuilder, type PullRequestTemplate, type RenderedPullRequest } from '../pr-template.js'

interface RealPullRequestBody {
  name: string
  template: PullRequestTemplate
  expected: RenderedPullRequest
}

/**
 * Templates read back from real pull request bodies that `pr create` opened,
 * with the title and body the builder rendered before it moved onto the
 * standards package. Each expected body is the opening of the real body, byte
 * for byte; ticket URLs point at a placeholder repository.
 */
const realBodies = JSON.parse(
  readFileSync(new URL('./fixtures/real-pr-bodies.json', import.meta.url), 'utf8'),
) as RealPullRequestBody[]

describe('DefaultPullRequestBuilder over real bodies', () => {
  for (const { name, template, expected } of realBodies) {
    it(`renders ${name} byte for byte as before`, () => {
      expect(new DefaultPullRequestBuilder().build(template)).toStrictEqual(expected)
    })
  }
})
