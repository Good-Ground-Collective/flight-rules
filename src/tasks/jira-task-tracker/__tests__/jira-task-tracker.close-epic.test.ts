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
import { EpicCloseTransitionError } from '../epic-close-transition-error.js'

const makeTracker = () =>
  new JiraTaskTracker({ ticketShapes: noTicketShapes, token: 'tok', host: 'acme.atlassian.net', email: 'me@acme.com', project: 'PROJ' })

const transition = (id: string, name: string, category: string) => ({ id, name, to: { name, statusCategory: { key: category } } })

const withTransitions = (transitions: unknown[]) =>
  request.mockImplementation((method: string, path: string) => {
    if (method === 'GET' && path === '/issue/PROJ-1/transitions') return Promise.resolve({ transitions })
    return Promise.resolve(undefined)
  })

describe('JiraTaskTracker.closeEpic', () => {
  beforeEach(() => {
    request.mockReset()
  })

  it('takes the single transition into a done status category', async () => {
    withTransitions([transition('11', 'In Progress', 'indeterminate'), transition('31', 'Done', 'done')])

    await makeTracker().closeEpic('PROJ-1')

    expect(request).toHaveBeenCalledWith('POST', '/issue/PROJ-1/transitions', { transition: { id: '31' } })
  })

  it('fails clearly when no transition reaches a done status', async () => {
    withTransitions([transition('11', 'In Progress', 'indeterminate')])

    const failure = makeTracker().closeEpic('PROJ-1')
    await expect(failure).rejects.toBeInstanceOf(EpicCloseTransitionError)
    await expect(failure).rejects.toThrow(/exactly one transition to a done status.*found 0/)
  })

  it('fails clearly when several transitions reach a done status', async () => {
    withTransitions([transition('31', 'Done', 'done'), transition('41', "Won't Do", 'done')])

    const failure = makeTracker().closeEpic('PROJ-1')
    await expect(failure).rejects.toBeInstanceOf(EpicCloseTransitionError)
    await expect(failure).rejects.toThrow(/found 2/)
    expect(request).not.toHaveBeenCalledWith('POST', '/issue/PROJ-1/transitions', expect.anything())
  })

  it('reports a done-category epic as closed in progress whatever the status is named', async () => {
    request.mockImplementation((method: string, path: string) => {
      if (method === 'GET' && path === '/issue/PROJ-1')
        return Promise.resolve({
          key: 'PROJ-1',
          fields: { summary: 'Epic', status: { name: 'Released', statusCategory: { key: 'done' } } },
        })
      if (path === '/issueLinkType') return Promise.resolve({ issueLinkTypes: [{ name: 'Blocks' }] })
      return Promise.resolve({ issues: [] })
    })

    const progress = await makeTracker().getEpicProgress('PROJ-1')

    expect(new TicketStatusClassifier().classify(progress.status)).toBe('done')
  })
})
