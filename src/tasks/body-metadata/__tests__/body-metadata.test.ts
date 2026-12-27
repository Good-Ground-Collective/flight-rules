import { describe, it, expect } from 'vitest'
import { BodyMetadataService } from '../body-metadata.js'

const sentinel = '<!-- flight-rules:metadata -->'

const makeBlock = (yaml: string): string =>
  `<details>\n<summary>LLM Context</summary>\n${sentinel}\n\n\`\`\`yaml\n${yaml}\n\`\`\`\n\n</details>`

describe('BodyMetadataService.parse', () => {
  it('returns empty object when no sentinel block is present', () => {
    const svc = new BodyMetadataService()
    expect(svc.parse('Some body\n\n<details>\n<summary>Notes</summary>\nstuff\n</details>')).toEqual({})
  })

  it('parses typed fields from a valid block', () => {
    const svc = new BodyMetadataService()
    const result = svc.parse(`Body\n\n${makeBlock('tddId: 42\nepicId: 10')}`)
    expect(result.tddId).toBe(42)
    expect(result.epicId).toBe(10)
  })

  it('passes unknown keys through unchanged', () => {
    const svc = new BodyMetadataService()
    const result = svc.parse(`Body\n\n${makeBlock('tddId: 42\nfoo: bar')}`)
    expect(result.tddId).toBe(42)
    expect((result as Record<string, unknown>)['foo']).toBe('bar')
  })

  it('throws on YAML that parses to a non-object', () => {
    const svc = new BodyMetadataService()
    expect(() => svc.parse(`Body\n\n${makeBlock('- item1\n- item2')}`)).toThrow(
      'malformed flight-rules metadata block',
    )
  })
})

describe('BodyMetadataService.splice', () => {
  it('appends a new sentinel block when none exists', () => {
    const svc = new BodyMetadataService()
    const result = svc.splice('Some body', { tddId: 42 })
    expect(result).toContain(sentinel)
    expect(result).toContain('tddId: 42')
    expect(result.startsWith('Some body')).toBe(true)
  })

  it('leaves content above the existing block byte-identical', () => {
    const svc = new BodyMetadataService()
    const human = 'Human content above'
    const body = `${human}\n\n${makeBlock('tddId: 1')}`
    const result = svc.splice(body, { tddId: 99 })
    expect(result.startsWith(human)).toBe(true)
    expect(result).toContain('tddId: 99')
    expect(result).not.toContain('tddId: 1')
  })

  it('preserves unknown keys from existing metadata', () => {
    const svc = new BodyMetadataService()
    const body = `Body\n\n${makeBlock('tddId: 1\nfoo: bar')}`
    const result = svc.splice(body, { tddId: 2 })
    expect(result).toContain('foo: bar')
    expect(result).toContain('tddId: 2')
  })

  it('appends a new block when multiple details blocks exist but none has the sentinel', () => {
    const svc = new BodyMetadataService()
    const body =
      '<details>\n<summary>Notes</summary>\nContent\n</details>\n\n' +
      '<details>\n<summary>More</summary>\nContent\n</details>'
    const result = svc.splice(body, { tddId: 5 })
    expect(result).toContain(sentinel)
    expect(result.indexOf('<details>')).toBe(0)
  })

  it('updates only the sentinel block when multiple details blocks exist', () => {
    const svc = new BodyMetadataService()
    const other = '<details>\n<summary>Notes</summary>\nContent\n</details>'
    const managed = makeBlock('tddId: 1')
    const body = `${other}\n\n${managed}`
    const result = svc.splice(body, { tddId: 9 })
    expect(result).toContain('<summary>Notes</summary>')
    expect(result).toContain('tddId: 9')
    expect((result.match(/<details>/g) ?? []).length).toBe(2)
  })

  it('strips a legacy size key on parse', () => {
    const svc = new BodyMetadataService()
    const parsed = svc.parse(`Body\n\n${makeBlock('size: epic\ntddId: 5')}`)
    expect((parsed as Record<string, unknown>)['size']).toBeUndefined()
    expect(parsed.tddId).toBe(5)
  })

  it('leaves a Guided Walkthrough details above the sentinel byte-identical', () => {
    const svc = new BodyMetadataService()
    const guided =
      '## High-level technical writeup\n\nStuff.\n\n' +
      '<details><summary>Guided Walkthrough</summary>\n\n' +
      '```ts\nconst x = 1\n```\n\n</details>'
    const body = `${guided}\n\n${makeBlock('tddId: 1')}`
    const result = svc.splice(body, { tddId: 2 })
    expect(result.startsWith(guided)).toBe(true)
    expect(svc.parse(result).tddId).toBe(2)
  })
})

describe('BodyMetadataService sandbox', () => {
  const svc = new BodyMetadataService()
  const stored = `Old body\n\n${makeBlock('sandbox: vm\nnotes: n')}`
  const editBody = (body: string): string => svc.splice(body, svc.parse(stored))

  it.each(['host', 'container'])('round-trips %s', (sandbox) => {
    const body = svc.splice('Body', svc.parse(makeBlock(`sandbox: ${sandbox}`)))

    expect(body).toContain(`sandbox: ${sandbox}`)
    expect(svc.parse(body).sandbox).toBe(sandbox)
  })

  it.each([
    ['a body edit', () => editBody('New body')],
    ['a body edit whose body still holds the unknown value', () => editBody(`New body\n\n${makeBlock('sandbox: vm')}`)],
    ['a repository edit', () => svc.splice(stored, { repository: 'acme/widget' })],
  ])('leaves no sandbox behind after %s of an unknown stored value', (_name, edit) => {
    const result = edit()

    expect(result).not.toContain('sandbox')
    expect(svc.parse(result)).not.toHaveProperty('sandbox')
    expect(svc.parse(result).notes).toBe('n')
  })

  it('writes the requested value over an unknown stored one', () => {
    expect(svc.parse(svc.splice(stored, { sandbox: 'host' })).sandbox).toBe('host')
  })

  it('appends no block to a new body when the unknown value is all that was stored', () => {
    expect(svc.splice('New body', svc.parse(makeBlock('sandbox: vm')))).toBe('New body')
  })

  it('keeps a stored value when the new body omits it', () => {
    const body = svc.splice('New body', svc.parse(makeBlock('sandbox: host')))

    expect(svc.parse(body).sandbox).toBe('host')
  })
})

describe('BodyMetadataService CRLF bodies', () => {
  const svc = new BodyMetadataService()
  const toCrlf = (text: string): string => text.replaceAll('\n', '\r\n')
  const before = 'Human content\r\n\r\n'
  const after = '\r\n\r\nTrailing content\r\n'
  const blocks = (body: string): number => body.split('<summary>LLM Context</summary>').length - 1

  it.each([
    ['a CRLF block', toCrlf(makeBlock('sandbox: host\nnotes: n'))],
    ['an LF block', makeBlock('sandbox: host\nnotes: n')],
  ])('reads and updates %s in place', (_name, block) => {
    const body = `${before}${block}${after}`

    expect(svc.parse(body).sandbox).toBe('host')

    const result = svc.splice(body, { sandbox: 'container' })

    expect(blocks(result)).toBe(1)
    expect(result.startsWith(`${before}<details>`)).toBe(true)
    expect(result.endsWith(`</details>${after}`)).toBe(true)
    expect(svc.parse(result)).toEqual({ sandbox: 'container', notes: 'n' })
  })

  it('appends one block to a body that has none', () => {
    const body = `${before}More content`

    expect(svc.parse(body)).toEqual({})

    const result = svc.splice(body, { sandbox: 'host' })

    expect(blocks(result)).toBe(1)
    expect(result.startsWith(body)).toBe(true)
    expect(svc.parse(result).sandbox).toBe('host')
  })
})
