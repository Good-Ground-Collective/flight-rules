import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { AdfDocNode } from '../adf.js'

const request = vi.hoisted(() => vi.fn())
const locationFor = vi.hoisted(() => vi.fn())
vi.mock('../jira-client.js', () => ({
  JiraClient: class {
    request = request
    locationFor = locationFor
  },
}))

import { JiraApiError } from '../jira-api-error.js'
import { JiraTaskTracker } from '../jira-task-tracker.js'
import { noTicketShapes } from './no-ticket-shapes.js'

const makeTracker = () =>
  new JiraTaskTracker({ ticketShapes: noTicketShapes, token: 'tok', host: 'acme.atlassian.net', email: 'me@acme.com', project: 'PROJ' })

const oldUuid = '11111111-1111-1111-1111-111111111111'
const newUuid = '22222222-2222-2222-2222-222222222222'
const media = (id: string, alt: string) => ({
  type: 'mediaSingle',
  attrs: { layout: 'center' },
  content: [{ type: 'media', attrs: { type: 'file', id, collection: '', alt } }],
})

const written = (method: string, path: string): AdfDocNode => {
  const call = request.mock.calls.find((args) => args[0] === method && args[1] === path)
  const sent = call?.[2] as { body?: AdfDocNode; fields?: { description: AdfDocNode } }
  const doc = sent.body ?? sent.fields?.description
  if (doc === undefined) throw new Error(`nothing written to ${path}`)
  return doc
}

describe('JiraTaskTracker inline media', () => {
  beforeEach(() => {
    request.mockReset()
    locationFor.mockReset()
    request.mockImplementation((method: string, path: string) => {
      if (path === '/issueLinkType') return Promise.resolve({ issueLinkTypes: [{ id: '1', name: 'Blocks' }] })
      return Promise.resolve(
        method === 'GET'
          ? {
              id: '1',
              key: 'PROJ-2',
              fields: {
                summary: 'A bug',
                description: null,
                attachment: [
                  { id: '1002', filename: 'before.png' },
                  { id: '999', filename: 'before.png' },
                  { id: '1003', filename: 'unrelated.png' },
                ],
              },
            }
          : { id: '50', created: '', updated: '' },
      )
    })
    locationFor.mockImplementation((path: string) =>
      Promise.resolve(`https://media.example.com/file/${path.endsWith('/1002') ? newUuid : oldUuid}/binary?token=t`),
    )
  })

  it('shows an attached image inline in a comment, using the newest file of that name', async () => {
    await makeTracker().addComment('PROJ-2', '![Before](attachment:before.png)')

    expect(written('POST', '/issue/PROJ-2/comment').content).toEqual([media(newUuid, 'Before')])
    expect(locationFor.mock.calls).toEqual([['/attachment/content/1002']])
  })

  it('shows an attached image inline in an edited ticket body', async () => {
    await makeTracker().updateTicketDescription('PROJ-2', { body: '![Before](./before.png)' })

    expect(written('PUT', '/issue/PROJ-2').content).toContainEqual(media(newUuid, 'Before'))
    const put = request.mock.calls.findIndex(([method]) => method === 'PUT')
    expect(request.mock.calls.slice(0, put).map(([method, path]) => `${method} ${path}`)).toEqual(['GET /issue/PROJ-2'])
  })

  it('keeps an image that was read back by its media UUID', async () => {
    await makeTracker().updateTicketDescription('PROJ-2', { body: `![Pasted](attachment:${oldUuid})` })

    expect(written('PUT', '/issue/PROJ-2').content).toContainEqual(media(oldUuid, 'Pasted'))
  })

  it('leaves the image as text when Jira does not serve it from its media store', async () => {
    locationFor.mockResolvedValue('https://acme.atlassian.net/login')

    await makeTracker().addComment('PROJ-2', '![Before](attachment:before.png)')

    expect(written('POST', '/issue/PROJ-2/comment').content[0]?.type).toBe('paragraph')
  })

  it.each([403, 404])('still writes the comment, with the image as text, when the attachment lookup gets a %i', async (status) => {
    locationFor.mockRejectedValue(new JiraApiError(status, ['refused'], {}))

    await makeTracker().addComment('PROJ-2', '![Before](attachment:before.png)')

    expect(written('POST', '/issue/PROJ-2/comment').content[0]?.type).toBe('paragraph')
  })

  it('reports a refused sign-in during the attachment lookup instead of writing the comment', async () => {
    locationFor.mockRejectedValue(new JiraApiError(401, ['Unauthorized'], {}))

    await expect(makeTracker().addComment('PROJ-2', '![Before](attachment:before.png)')).rejects.toMatchObject({ status: 401 })
    expect(request.mock.calls.map(([method]) => method)).not.toContain('POST')
  })

  it('looks up only files shown as images, not files named in prose', async () => {
    await makeTracker().addComment('PROJ-2', '![Before](attachment:before.png)\n\nCompare with unrelated.png.')

    expect(locationFor.mock.calls).toEqual([['/attachment/content/1002']])
  })

  it('reads no attachments for a comment without an image', async () => {
    await makeTracker().addComment('PROJ-2', 'Looks good, see before.png')

    expect(request.mock.calls.map(([method]) => method)).toEqual(['POST'])
    expect(locationFor).not.toHaveBeenCalled()
  })
})
