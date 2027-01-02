import { describe, it, expect } from 'vitest'
import {
  AttachmentSchema,
  CommentSchema,
  EntityMetadataSchema,
  TicketSchema,
  EpicSchema,
  CreateEpicInputSchema,
  CreateTicketInputSchema,
  CreateTechnicalDesignInputSchema,
  InitiativeSchema,
  CreateInitiativeInputSchema,
  TaskTrackerPartialWriteError,
} from '../task-tracker.js'

describe('CommentSchema', () => {
  it('parses a valid comment', () => {
    const result = CommentSchema.parse({
      id: 'c1',
      body: 'hello',
      author: 'alice',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    })
    expect(result.id).toBe('c1')
  })
})

describe('TicketSchema', () => {
  it('parses a valid ticket', () => {
    const result = TicketSchema.parse({
      id: '1',
      size: 'ticket',
      status: 'open',
      labels: ['bug'],
      title: 'Fix login',
      body: 'Details',
      comments: [],
      assignee: null,
      updatedAt: '2026-01-01T00:00:00Z',
    })
    expect(result.id).toBe('1')
    expect(result.assignee).toBeNull()
  })

  it('defaults blockedBy and blocking to empty arrays', () => {
    const result = TicketSchema.parse({
      id: '1',
      size: 'ticket',
      status: 'open',
      labels: [],
      title: 'T',
      body: 'B',
      comments: [],
      assignee: null,
      updatedAt: '2026-01-01T00:00:00Z',
    })
    expect(result.blockedBy).toEqual([])
    expect(result.blocking).toEqual([])
  })

  it('defaults attachments, reporter, and issueType when the keys are absent', () => {
    const result = TicketSchema.parse({
      id: '1',
      size: 'ticket',
      status: 'open',
      labels: [],
      title: 'T',
      body: 'B',
      comments: [],
      assignee: null,
      updatedAt: '2026-01-01T00:00:00Z',
    })
    expect(result.attachments).toEqual([])
    expect(result.reporter).toBeNull()
    expect(result.issueType).toBe('unknown')
  })
})

describe('AttachmentSchema', () => {
  it('parses an attachment with size omitted', () => {
    const result = AttachmentSchema.parse({
      id: 'a1',
      filename: 'screenshot.png',
      mimeType: 'image/png',
    })
    expect(result.id).toBe('a1')
    expect(result.filename).toBe('screenshot.png')
    expect(result.mimeType).toBe('image/png')
    expect(result.size).toBeUndefined()
  })
})

describe('EpicSchema', () => {
  it('parses a valid epic with no TDD', () => {
    const result = EpicSchema.parse({
      id: '10',
      size: 'epic',
      status: 'open',
      labels: [],
      title: 'Auth system',
      body: 'Big project',
      childIssues: [],
      comments: [],
      updatedAt: '2026-01-01T00:00:00Z',
    })
    expect(result.tdd).toBeUndefined()
  })
})

describe('CreateEpicInputSchema', () => {
  it('defaults labels to empty array', () => {
    const result = CreateEpicInputSchema.parse({ title: 'T', body: 'B' })
    expect(result.labels).toEqual([])
  })
})

describe('CreateTicketInputSchema', () => {
  it('defaults labels to empty array', () => {
    const result = CreateTicketInputSchema.parse({ title: 'T', body: 'B', epicId: '1' })
    expect(result.labels).toEqual([])
  })
})

describe('CreateTechnicalDesignInputSchema', () => {
  it('parses all fields', () => {
    const result = CreateTechnicalDesignInputSchema.parse({ title: 'T', body: 'B', epicId: '1' })
    expect(result.epicId).toBe('1')
  })
})

describe('EntityMetadataSchema', () => {
  it('parses known fields', () => {
    const result = EntityMetadataSchema.parse({ tddId: 1, epicId: 2, notes: 'hi' })
    expect(result.tddId).toBe(1)
    expect(result.epicId).toBe(2)
    expect(result.notes).toBe('hi')
  })

  it('keeps a repository, even a malformed one, so reads stay lenient', () => {
    expect(EntityMetadataSchema.parse({ repository: 'acme/widget' }).repository).toBe('acme/widget')
    expect(EntityMetadataSchema.parse({ repository: 'nope' }).repository).toBe('nope')
    expect(EntityMetadataSchema.parse({ repository: 5 }).repository).toBe(5)
    expect(EntityMetadataSchema.parse({ repository: ['a/b'] }).repository).toEqual(['a/b'])
  })

  it('passes unknown keys through', () => {
    const result = EntityMetadataSchema.parse({ tddId: 1, foo: 'bar' })
    expect((result as Record<string, unknown>)['foo']).toBe('bar')
  })
})

describe('InitiativeSchema', () => {
  it('parses an initiative with linked epics', () => {
    const result = InitiativeSchema.parse({
      id: '5',
      size: 'initiative',
      title: 'Q3 Platform',
      body: 'The big push',
      epics: [{ id: '19', title: 'Decomposition' }],
    })
    expect(result.id).toBe('5')
    expect(result.epics).toEqual([{ id: '19', title: 'Decomposition' }])
  })

  it('defaults epics to an empty array when omitted', () => {
    const result = InitiativeSchema.parse({ id: '5', size: 'initiative', title: 'T', body: 'B' })
    expect(result.epics).toEqual([])
  })

  it('parses create input', () => {
    const result = CreateInitiativeInputSchema.parse({ title: 'T', body: 'B' })
    expect(result.title).toBe('T')
  })
})

describe('EpicSchema metadata', () => {
  it('defaults metadata to empty object', () => {
    const result = EpicSchema.parse({
      id: '10',
      size: 'epic',
      status: 'open',
      labels: [],
      title: 'T',
      body: 'B',
      childIssues: [],
      comments: [],
      updatedAt: '2026-01-01T00:00:00Z',
    })
    expect(result.metadata).toEqual({})
  })
})

describe('TicketSchema metadata', () => {
  it('defaults metadata to empty object', () => {
    const result = TicketSchema.parse({
      id: '1',
      size: 'ticket',
      status: 'open',
      labels: [],
      title: 'T',
      body: 'B',
      comments: [],
      assignee: null,
      updatedAt: '2026-01-01T00:00:00Z',
    })
    expect(result.metadata).toEqual({})
  })
})

describe("sandbox metadata", () => {
  it.each(["host", "container"])("reads a stored %s", (sandbox) => {
    expect(EntityMetadataSchema.parse({ sandbox }).sandbox).toBe(sandbox);
  });

  it.each(["vm", "HOST", null, 3, ["host"]])("reads the unknown value %j as absent", (sandbox) => {
    expect(EntityMetadataSchema.parse({ sandbox, notes: "n" })).toEqual({ notes: "n" });
  });

  it("adds no key when the value is absent", () => {
    expect(EntityMetadataSchema.parse({})).toStrictEqual({});
  });

  it.each([CreateTicketInputSchema, CreateEpicInputSchema])("refuses an unknown value on create", (schema) => {
    const input = { title: "T", body: "B", metadata: { sandbox: "vm" } };

    expect(schema.safeParse(input).success).toBe(false);
  });
});

describe('TaskTrackerPartialWriteError.isPartialWrite', () => {
  const failure = (extra: Record<string, unknown>) =>
    Object.assign(new Error('readback failed'), { name: 'TaskTrackerPartialWriteError', id: '7' }, extra)

  it.each([
    ['string warnings', { warnings: ['not applied'] }],
    ['no warnings key', {}],
    ['undefined warnings', { warnings: undefined }],
  ])('accepts an error with %s', (_, extra) => {
    expect(TaskTrackerPartialWriteError.isPartialWrite(failure(extra))).toBe(true)
  })

  it('rejects an error whose warnings are not a list', () => {
    expect(TaskTrackerPartialWriteError.isPartialWrite(failure({ warnings: 'not-an-array' }))).toBe(false)
  })
})
