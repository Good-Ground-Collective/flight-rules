import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { blobSectionSource, type BodySections } from '../body-sections.js'

interface RealBody {
  name: string
  body: string
  expected: { layeredBody: BodySections; bugReport: BodySections }
}

/**
 * Real tracker bodies, each with the sections the reader returned before it
 * moved onto the standards package. The expectations were recorded from that
 * reader, so these tests pin the move to the same output.
 */
const realBodies = JSON.parse(
  readFileSync(new URL('./fixtures/real-bodies.json', import.meta.url), 'utf8'),
) as RealBody[]

/**
 * Bodies whose walkthrough mentions a `<details>` tag inside inline code. The
 * standards scanner counts that tag, so the walkthrough never closes
 * (Good-Ground-Collective/dash#871). Drop the name from this list once the
 * package is fixed and this test starts failing.
 */
const knownDivergences = ['walkthrough-mentions-details-tag-in-code']

describe('BlobSectionSource.read over real bodies', () => {
  for (const { name, body, expected } of realBodies) {
    const check = knownDivergences.includes(name) ? it.fails : it

    check(`reads ${name} as it did before the standards package`, () => {
      expect(blobSectionSource.read({ body })).toStrictEqual(expected.layeredBody)
      expect(blobSectionSource.read({ body, format: 'layered-body' })).toStrictEqual(expected.layeredBody)
      expect(blobSectionSource.read({ body, format: 'bug-report' })).toStrictEqual(expected.bugReport)
    })
  }
})
