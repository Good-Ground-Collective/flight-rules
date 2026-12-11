import { describe, expect, it, vi } from 'vitest'
import { TicketLifecycleAdvancer, type TicketLifecycleAdvancerProps } from '../ticket-lifecycle-advancer.js'

type Board = { status: string; transitions?: string[]; failOn?: string }

const trackerFor = (board: Board) => ({
  getTicketStatus: vi.fn(async () => board.status),
  listTransitions: vi.fn(async () => board.transitions ?? []),
  transitionTicket: vi.fn(async (_id: string, status: string) => {
    if (status === board.failOn) throw new Error(`No transition to status "${status}"`)
    board.status = status
  }),
})

const configured = { inProgressStatus: 'In Progress', inReviewStatus: 'In Review' }

const advancerFor = (board: Board, config: Omit<TicketLifecycleAdvancerProps, 'tracker'> = configured) => {
  const tracker = trackerFor(board)
  return { tracker, advancer: new TicketLifecycleAdvancer({ tracker, ...config }) }
}

describe('TicketLifecycleAdvancer', () => {
  it('moves a to-do ticket to in progress when work starts', async () => {
    const { tracker, advancer } = advancerFor({ status: 'To Do' })
    expect(await advancer.advance('FRT-1', 'started')).toEqual({
      id: 'FRT-1', event: 'started', outcome: 'moved', from: 'To Do', moved: ['In Progress'], reason: null,
    })
    expect(tracker.transitionTicket).toHaveBeenCalledWith('FRT-1', 'In Progress')
  })

  it('steps through in progress when a PR opens on a ticket still in to do', async () => {
    const { tracker, advancer } = advancerFor({ status: 'To Do' })
    expect(await advancer.advance('FRT-1', 'pr-opened')).toMatchObject({ outcome: 'moved', moved: ['In Progress', 'In Review'] })
    expect(tracker.transitionTicket.mock.calls.map(([, status]) => status)).toEqual(['In Progress', 'In Review'])
  })

  it('never moves a ticket backward', async () => {
    const { tracker, advancer } = advancerFor({ status: 'In Review' })
    expect(await advancer.advance('FRT-1', 'started')).toMatchObject({ outcome: 'unchanged', moved: [], reason: 'already at or past in-progress' })
    expect(tracker.transitionTicket).not.toHaveBeenCalled()
  })

  it('moves a merged ticket to the configured verification status', async () => {
    const { tracker, advancer } = advancerFor({ status: 'In Review' }, { ...configured, verificationStatus: 'Verification' })
    expect(await advancer.advance('FRT-1', 'merged')).toMatchObject({ outcome: 'moved', moved: ['Verification'] })
    expect(tracker.listTransitions).not.toHaveBeenCalled()
  })

  it('moves a merged ticket to a done status the workflow offers when verification is not configured', async () => {
    const { advancer } = advancerFor({ status: 'In Review', transitions: ["Won't Do", 'Done'] })
    expect(await advancer.advance('FRT-1', 'merged')).toMatchObject({ outcome: 'moved', moved: ['Done'] })
  })

  it('leaves a ticket already in verification alone on merge, even without a configured verification status', async () => {
    const { tracker, advancer } = advancerFor({ status: 'Verification', transitions: ['Done'] })
    expect(await advancer.advance('FRT-1', 'merged')).toMatchObject({ outcome: 'unchanged' })
    expect(tracker.transitionTicket).not.toHaveBeenCalled()
  })

  it('leaves a done ticket alone on merge when verification is configured', async () => {
    const { tracker, advancer } = advancerFor({ status: 'Done' }, { ...configured, verificationStatus: 'Verification' })
    expect(await advancer.advance('FRT-1', 'merged')).toMatchObject({ outcome: 'unchanged' })
    expect(tracker.transitionTicket).not.toHaveBeenCalled()
  })

  it('fails without moving when no transition reaches a done status', async () => {
    const { tracker, advancer } = advancerFor({ status: 'In Review', transitions: ['Blocked'] })
    expect(await advancer.advance('FRT-1', 'merged')).toMatchObject({ outcome: 'failed', moved: [], reason: 'no transition reaches a done status' })
    expect(tracker.transitionTicket).not.toHaveBeenCalled()
  })

  it('reports the unconfigured key instead of guessing a status name', async () => {
    const { tracker, advancer } = advancerFor({ status: 'To Do' }, {})
    expect(await advancer.advance('FRT-1', 'started')).toMatchObject({ outcome: 'unchanged', reason: 'inProgressStatus is not configured' })
    expect(tracker.transitionTicket).not.toHaveBeenCalled()
  })

  it('skips an unconfigured intermediate status and still reaches the target', async () => {
    const { advancer } = advancerFor({ status: 'To Do' }, { inReviewStatus: 'In Review' })
    expect(await advancer.advance('FRT-1', 'pr-opened')).toMatchObject({ outcome: 'moved', moved: ['In Review'] })
  })

  it('returns a failure with the moves it made instead of throwing when the tracker refuses a step', async () => {
    const { advancer } = advancerFor({ status: 'To Do', failOn: 'In Review' })
    expect(await advancer.advance('FRT-1', 'pr-opened')).toMatchObject({
      outcome: 'failed', moved: ['In Progress'], reason: 'could not move to "In Review": No transition to status "In Review"',
    })
  })

  it('returns a failure when the status cannot be read', async () => {
    const tracker = trackerFor({ status: 'To Do' })
    tracker.getTicketStatus.mockRejectedValue(new Error('404'))
    const result = await new TicketLifecycleAdvancer({ tracker, ...configured }).advance('FRT-1', 'started')
    expect(result).toMatchObject({ outcome: 'failed', from: null, reason: "could not read the ticket's status: 404" })
  })

  it('matches GitHub status slugs against configured display names', async () => {
    const { tracker, advancer } = advancerFor({ status: 'in-review' }, { inProgressStatus: 'in progress', inReviewStatus: 'in review' })
    expect(await advancer.advance('7', 'pr-opened')).toMatchObject({ outcome: 'unchanged' })
    expect(tracker.transitionTicket).not.toHaveBeenCalled()
  })
})
