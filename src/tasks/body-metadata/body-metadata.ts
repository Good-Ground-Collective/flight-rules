import { parse as parseYaml, stringify as stringifyYaml } from 'yaml'
import { z } from 'zod'
import { EntityMetadataSchema, type EntityMetadata } from '../task-tracker/task-tracker.js'

const sentinelComment = '<!-- flight-rules:metadata -->'

const detailsBlockRe =
  /<details>\r?\n<summary>LLM Context<\/summary>\r?\n<!-- flight-rules:metadata -->\r?\n\r?\n```yaml\r?\n([\s\S]*?)\r?\n```\r?\n\r?\n<\/details>/

export class BodyMetadataService {
  parse(body: string): EntityMetadata {
    const metadata = EntityMetadataSchema.parse(this.readBlock(body))
    if (metadata.sandbox === undefined) delete metadata.sandbox
    return metadata
  }

  /** The LLM Context block's values as stored, for write checks that must see what a read would drop. */
  readBlock(body: string): Record<string, unknown> {
    const match = detailsBlockRe.exec(body)
    if (match === null || match[1] === undefined) return {}
    const content = match[1].trim()
    if (content === '') return {}
    const raw: unknown = parseYaml(content)
    if (raw === null || raw === undefined) return {}
    if (typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('malformed flight-rules metadata block')
    }
    // `size` is derived from the entity's kind, so a legacy stored copy is dropped rather than read.
    Reflect.deleteProperty(raw, 'size')
    return z.record(z.string(), z.unknown()).parse(raw)
  }

  splice(body: string, patch: Partial<EntityMetadata>): string {
    const existing = this.parse(body)
    const hasBlock = detailsBlockRe.test(body)

    const merged: Record<string, unknown> = { ...existing }
    for (const [k, v] of Object.entries(patch)) {
      if (v !== undefined) merged[k] = v
    }

    if (Object.keys(merged).length === 0 && !hasBlock) return body

    const yaml = stringifyYaml(merged).trimEnd()
    const block = [
      '<details>',
      '<summary>LLM Context</summary>',
      sentinelComment,
      '',
      '```yaml',
      yaml,
      '```',
      '',
      '</details>',
    ].join('\n')

    if (hasBlock) return body.replace(detailsBlockRe, block)
    return `${body}\n\n${block}`
  }
}
