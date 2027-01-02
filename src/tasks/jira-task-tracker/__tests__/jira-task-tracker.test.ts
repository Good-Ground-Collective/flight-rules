import { describe, it, expect, vi, beforeEach } from 'vitest'

const request = vi.hoisted(() => vi.fn())
vi.mock('../jira-client.js', () => ({
  JiraClient: class {
    request = request
  },
}))

import { JiraTaskTracker } from '../jira-task-tracker.js'
import { noTicketShapes } from './no-ticket-shapes.js'
import { TicketStatusClassifier } from '../../ticket-status/ticket-status-classifier.js'

const makeTracker = () =>
  new JiraTaskTracker({ ticketShapes: noTicketShapes,
    token: 'tok',
    host: 'acme.atlassian.net',
    email: 'me@acme.com',
    project: 'PROJ',
    jpdProject: 'DISC',
  })

describe('JiraTaskTracker.ping', () => {
  beforeEach(() => {
    request.mockReset()
  })

  it('probes GET /myself for reachability', async () => {
    request.mockResolvedValueOnce({ accountId: '1' })
    await makeTracker().ping()
    expect(request).toHaveBeenCalledWith('GET', '/myself')
  })

  it('passes a readiness timeout signal to the read-only identity request', async () => {
    request.mockResolvedValueOnce({ accountId: '1' })
    const signal = new AbortController().signal
    await makeTracker().ping({ signal })
    expect(request).toHaveBeenCalledWith('GET', '/myself', undefined, undefined, signal)
  })

  it('propagates a failed probe so check reports unreachable', async () => {
    request.mockRejectedValueOnce(new Error('Unauthorized'))
    await expect(makeTracker().ping()).rejects.toThrow('Unauthorized')
  })
})

describe('JiraTaskTracker.getUsers', () => {
  beforeEach(() => {
    request.mockReset()
  })

  it('returns assignable users as accountId/displayName pairs', async () => {
    request.mockResolvedValueOnce([
      { accountId: 'a1', displayName: 'Ada Lovelace' },
      { accountId: 'a2', displayName: 'Alan Turing' },
    ])
    const users = await makeTracker().getUsers()
    expect(users).toEqual([
      { accountId: 'a1', displayName: 'Ada Lovelace' },
      { accountId: 'a2', displayName: 'Alan Turing' },
    ])
    expect(request).toHaveBeenCalledWith('GET', '/user/assignable/search', undefined, {
      project: 'PROJ',
      maxResults: 100,
    })
  })
})

describe('JiraTaskTracker.listTransitions', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns the target status names reachable from the current status', async () => {
    request.mockResolvedValueOnce({
      transitions: [
        { id: '11', to: { name: 'In Progress' } },
        { id: '21', to: { name: 'Done' } },
      ],
    })
    await expect(makeTracker().listTransitions('PROJ-35')).resolves.toEqual([
      'In Progress',
      'Done',
    ])
    expect(request).toHaveBeenCalledWith('GET', '/issue/PROJ-35/transitions')
  })

  it('returns an empty list when no transitions are reachable', async () => {
    request.mockResolvedValueOnce({ transitions: [] })
    await expect(makeTracker().listTransitions('PROJ-35')).resolves.toEqual([])
  })
})

describe('JiraTaskTracker.getTicket status', () => {
  beforeEach(() => vi.clearAllMocks())

  const issue = (status: { name: string; statusCategory?: { key: string } }) => ({
    id: '1',
    key: 'PROJ-1',
    fields: { summary: 'Do it', status, updated: '2026-01-01T00:00:00Z' },
  })

  const read = async (status: { name: string; statusCategory?: { key: string } }) => {
    request.mockImplementation((_method: string, path: string) =>
      Promise.resolve(path === '/issueLinkType' ? { issueLinkTypes: [{ name: 'Blocks' }] } : issue(status)),
    )
    return makeTracker().getTicket('PROJ-1')
  }

  it('requests the status category', async () => {
    await read({ name: 'To Do' })
    expect(request).toHaveBeenCalledWith('GET', '/issue/PROJ-1', undefined, {
      fields: expect.stringContaining('statusCategory'),
    })
  })

  it.each([
    ['Done', 'done'],
    ['Closed', 'done'],
    ['Shipped to Customers', 'done'],
  ])('reports the done-category status %j so the classifier returns done', async (name, expected) => {
    const ticket = await read({ name, statusCategory: { key: 'done' } })
    expect(new TicketStatusClassifier().classify(ticket.status)).toBe(expected)
  })

  it('keeps the display name for a status outside the done category', async () => {
    const ticket = await read({ name: 'In Review', statusCategory: { key: 'indeterminate' } })
    expect(ticket.status).toBe('In Review')
    expect(new TicketStatusClassifier({ inReviewStatus: 'In Review' }).classify(ticket.status)).toBe('in-review')
  })
})

describe('JiraTaskTracker construction', () => {
  const config = { ticketShapes: noTicketShapes, token: 'tok', host: 'acme.atlassian.net', email: 'me@acme.com', project: 'PROJ' }

  it('refuses a config with no project', () => {
    const withoutProject: Record<string, unknown> = { ...config, project: undefined }

    expect(() => Reflect.construct(JiraTaskTracker, [withoutProject])).toThrow('project')
  })

  it('accepts a config that carries keys of its own', () => {
    const wider = { ...config, accessToken: 'unused', team: 'platform' }

    expect(() => new JiraTaskTracker(wider)).not.toThrow()
  })
})
