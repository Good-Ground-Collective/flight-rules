import { describe, expect, it, vi } from 'vitest'
import { TrackerTicketLifecycleAdvancer, type TrackerTicketLifecycleAdvancerProps } from '../ticket-lifecycle-advancer.js'

/** A board whose reachable statuses depend on where the ticket sits, like a gated Jira workflow; a status absent from `workflow` offers nothing and accepts any move, like GitHub labels. */
type Board = { status: string; workflow?: Record<string, string[]>; failOn?: string }

const gated = {
  'To Do': ['In Progress'],
  'In Progress': ['In Review'],
  'In Review': ['Verification', 'Done'],
  Verification: ['Done'],
}

const trackerFor = (board: Board) => ({
  getTicketStatus: vi.fn(async () => board.status),
  listTransitions: vi.fn(async () => board.workflow?.[board.status] ?? []),
  transitionTicket: vi.fn(async (_id: string, status: string) => {
    const offered = board.workflow?.[board.status]
    if (status === board.failOn || (offered !== undefined && !offered.includes(status))) throw new Error(`No transition to status "${status}"`)
    board.status = status
  }),
})

const configured = { inProgressStatus: 'In Progress', inReviewStatus: 'In Review' }

const advancerFor = (board: Board, config: Omit<TrackerTicketLifecycleAdvancerProps, 'tracker'> = configured) => {
  const tracker = trackerFor(board)
  return { tracker, board, advancer: new TrackerTicketLifecycleAdvancer({ tracker, ...config }) }
}

const movedTo = (tracker: ReturnType<typeof trackerFor>) => tracker.transitionTicket.mock.calls.map(([, status]) => status)

describe('TrackerTicketLifecycleAdvancer', () => {
  it('moves a to-do ticket to in progress when work starts', async () => {
    const { advancer } = advancerFor({ status: 'To Do', workflow: gated })
    expect(await advancer.advance('FRT-1', 'started')).toEqual({
      id: 'FRT-1', event: 'started', outcome: 'moved', from: 'To Do', moved: ['In Progress'], reason: null,
    })
  })

  it('steps through in progress when a PR opens on a to-do ticket in a gated workflow', async () => {
    const { tracker, advancer } = advancerFor({ status: 'To Do', workflow: gated })
    expect(await advancer.advance('FRT-1', 'pr-opened')).toMatchObject({ outcome: 'moved', moved: ['In Progress', 'In Review'] })
    expect(movedTo(tracker)).toEqual(['In Progress', 'In Review'])
  })

  it('jumps straight to the target when the workflow offers it', async () => {
    const { tracker, advancer } = advancerFor({ status: 'In Progress', workflow: { 'In Progress': ['In Review', 'Done'] } })
    expect(await advancer.advance('FRT-1', 'merged')).toMatchObject({ outcome: 'moved', moved: ['Done'] })
    expect(movedTo(tracker)).toEqual(['Done'])
  })

  it('tries the target directly when the tracker lists nothing, as GitHub does before a status label exists', async () => {
    const { advancer } = advancerFor({ status: 'open' }, { inProgressStatus: 'in progress', inReviewStatus: 'in review' })
    expect(await advancer.advance('7', 'pr-opened')).toMatchObject({ outcome: 'moved', moved: ['in review'] })
  })

  it('never moves a ticket backward', async () => {
    const { tracker, advancer } = advancerFor({ status: 'In Review', workflow: gated })
    expect(await advancer.advance('FRT-1', 'started')).toMatchObject({ outcome: 'unchanged', moved: [], reason: 'already at or past in-progress' })
    expect(tracker.transitionTicket).not.toHaveBeenCalled()
  })

  it('re-reads the status just before writing and does not overwrite a later move', async () => {
    const { tracker, board, advancer } = advancerFor({ status: 'To Do', workflow: gated }, { ...configured, verificationStatus: 'Verification' })
    tracker.listTransitions.mockImplementationOnce(async () => {
      board.status = 'Verification'
      return ['In Progress']
    })
    expect(await advancer.advance('FRT-1', 'started')).toMatchObject({ outcome: 'unchanged', moved: [] })
    expect(board.status).toBe('Verification')
    expect(tracker.transitionTicket).not.toHaveBeenCalled()
  })

  it('moves a merged ticket to the configured done status when the workflow names it differently', async () => {
    const { advancer } = advancerFor({ status: 'In Review', workflow: { 'In Review': ['Shipped'] } }, { ...configured, doneStatus: 'Shipped' })
    expect(await advancer.advance('FRT-1', 'merged')).toMatchObject({ outcome: 'moved', moved: ['Shipped'] })
  })

  it('refuses to move a ticket from a status it does not recognize', async () => {
    const { tracker, advancer } = advancerFor({ status: 'QA', workflow: { QA: ['In Progress'] } })
    expect(await advancer.advance('FRT-1', 'started')).toMatchObject({ outcome: 'failed', reason: expect.stringContaining('status "QA" is not one flight-rules knows') })
    expect(tracker.transitionTicket).not.toHaveBeenCalled()
  })

  it('moves a merged ticket to the configured verification status', async () => {
    const { advancer } = advancerFor({ status: 'In Review', workflow: gated }, { ...configured, verificationStatus: 'Verification' })
    expect(await advancer.advance('FRT-1', 'merged')).toMatchObject({ outcome: 'moved', moved: ['Verification'] })
  })

  it('moves a merged ticket to a done status the workflow offers when verification is not configured', async () => {
    const { advancer } = advancerFor({ status: 'In Review', workflow: { 'In Review': ["Won't Do", 'Done'] } })
    expect(await advancer.advance('FRT-1', 'merged')).toMatchObject({ outcome: 'moved', moved: ['Done'] })
  })

  it('leaves a ticket already in verification alone on merge, even without a configured verification status', async () => {
    const { tracker, advancer } = advancerFor({ status: 'Verification', workflow: gated })
    expect(await advancer.advance('FRT-1', 'merged')).toMatchObject({ outcome: 'unchanged', reason: 'already at or past verification' })
    expect(tracker.transitionTicket).not.toHaveBeenCalled()
  })

  it('leaves a done ticket alone on merge when verification is configured', async () => {
    const { tracker, advancer } = advancerFor({ status: 'Done' }, { ...configured, verificationStatus: 'Verification' })
    expect(await advancer.advance('FRT-1', 'merged')).toMatchObject({ outcome: 'unchanged' })
    expect(tracker.transitionTicket).not.toHaveBeenCalled()
  })

  it('fails without moving when no transition reaches a done status', async () => {
    const { tracker, advancer } = advancerFor({ status: 'In Review', workflow: { 'In Review': ['Blocked'] } })
    expect(await advancer.advance('FRT-1', 'merged')).toMatchObject({ outcome: 'failed', moved: [], reason: 'no transition from "In Review" reaches done (available: Blocked)' })
    expect(tracker.transitionTicket).not.toHaveBeenCalled()
  })

  it('reports the unconfigured key instead of guessing a status name', async () => {
    const { tracker, advancer } = advancerFor({ status: 'To Do' }, {})
    expect(await advancer.advance('FRT-1', 'started')).toMatchObject({ outcome: 'failed', reason: 'inProgressStatus is not configured' })
    expect(tracker.transitionTicket).not.toHaveBeenCalled()
  })

  it('returns a failure with the moves it made instead of throwing when the tracker refuses a step', async () => {
    const { advancer } = advancerFor({ status: 'To Do', workflow: gated, failOn: 'In Review' })
    expect(await advancer.advance('FRT-1', 'pr-opened')).toMatchObject({
      outcome: 'failed', moved: ['In Progress'], reason: 'could not move to "In Review": No transition to status "In Review"',
    })
  })

  it('returns a failure when the status cannot be read', async () => {
    const tracker = trackerFor({ status: 'To Do' })
    tracker.getTicketStatus.mockRejectedValue(new Error('404'))
    const result = await new TrackerTicketLifecycleAdvancer({ tracker, ...configured }).advance('FRT-1', 'started')
    expect(result).toMatchObject({ outcome: 'failed', from: null, reason: "could not read the ticket's status: 404" })
  })

  it('matches GitHub status slugs against configured display names', async () => {
    const { tracker, advancer } = advancerFor({ status: 'in-review' }, { inProgressStatus: 'in progress', inReviewStatus: 'in review' })
    expect(await advancer.advance('7', 'pr-opened')).toMatchObject({ outcome: 'unchanged' })
    expect(tracker.transitionTicket).not.toHaveBeenCalled()
  })
})
