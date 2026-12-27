import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createUsersCommand } from '../command.js'
import type { TaskTracker } from '../../../task-tracker/task-tracker.js'

const makeTracker = (): TaskTracker => ({
  createEpic: vi.fn(),
  getEpic: vi.fn(),
  getEpicProgress: vi.fn(),
  getTicketStatus: vi.fn(),
  getTicketFormatSignals: vi.fn(),
  createTicket: vi.fn(),
  getTicket: vi.fn(),
  linkTicketToEpic: vi.fn(),
  getTicketEpicId: vi.fn(),
  blockTicket: vi.fn(),
  unblockTicket: vi.fn(),
  transitionTicket: vi.fn(),
  closeEpic: vi.fn(),
  listTransitions: vi.fn().mockResolvedValue([]),
  addLabel: vi.fn(),
  removeLabel: vi.fn(),
  updateEpicMetadata: vi.fn(),
  updateTicketMetadata: vi.fn(),
  updateTddMetadata: vi.fn(),
  updateInitiativeMetadata: vi.fn(),
  updateEpicDescription: vi.fn(),
  updateTicketDescription: vi.fn(),
  updateInitiativeDescription: vi.fn(),
  createTechnicalDesign: vi.fn(),
  updateTechnicalDesign: vi.fn(),
  createInitiative: vi.fn(),
  getInitiative: vi.fn(),
  linkEpicToInitiative: vi.fn(),
  getTechnicalDesign: vi.fn(),
  addComment: vi.fn(),
  addTechnicalDesignComment: vi.fn(),
  assertTechnicalDesignAttachments: vi.fn(),
  addTechnicalDesignAttachment: vi.fn(),
  addAttachment: vi.fn(),
  getUsers: vi.fn(),
  ping: vi.fn(),
})

const run = (tracker: TaskTracker, args: string[]) =>
  createUsersCommand(() => tracker).exitOverride().parseAsync(args, { from: 'user' })

describe('users get', () => {
  beforeEach(() => vi.clearAllMocks())

  it('writes a JSON array of accountId/displayName objects to stdout', async () => {
    const tracker = makeTracker()
    vi.mocked(tracker.getUsers).mockResolvedValue([
      { accountId: 'a1', displayName: 'Ada Lovelace' },
      { accountId: 'a2', displayName: 'Alan Turing' },
    ])
    const output = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    await run(tracker, ['get'])
    expect(output).toHaveBeenCalledWith(
      '[{"accountId":"a1","displayName":"Ada Lovelace"},{"accountId":"a2","displayName":"Alan Turing"}]\n',
    )
  })

  it('writes empty array when org has no members', async () => {
    const tracker = makeTracker()
    vi.mocked(tracker.getUsers).mockResolvedValue([])
    const output = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    await run(tracker, ['get'])
    expect(output).toHaveBeenCalledWith('[]\n')
  })
})
