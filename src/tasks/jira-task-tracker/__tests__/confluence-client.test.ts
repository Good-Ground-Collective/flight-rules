import { describe, it, expect, vi, afterEach } from 'vitest'
import { ConfluenceClient } from '../confluence-client.js'
import { UnapprovedConfluenceError } from '../jira-connection/jira-connection-errors.js'

const makeClient = () => new ConfluenceClient({ host: 'acme.atlassian.net', email: 'me@acme.com', token: 'tok' })

const gateway = 'https://api.atlassian.com/ex/confluence/11111111-2222-4333-8444-555555555555/wiki'

const makeOAuthClient = (accessToken: (refused?: string) => Promise<string> = () => Promise.resolve('oauth-token')) =>
  new ConfluenceClient({ host: 'acme.atlassian.net', cloudId: '11111111-2222-4333-8444-555555555555', accessToken })

const sent = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls.map((call) => {
    const [url, init] = call as [string, RequestInit]
    return { url, authorization: (init.headers as Record<string, string>)['Authorization'] }
  })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('ConfluenceClient.siteBaseUrl', () => {
  it('is the site address under OAuth', () => {
    expect(makeOAuthClient().siteBaseUrl).toBe('https://acme.atlassian.net/wiki')
  })
})

describe('ConfluenceClient with an API token', () => {
  it('sends page requests to the site with Basic auth', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response('{}'))
    vi.stubGlobal('fetch', fetchMock)

    await makeClient().request('GET', '/pages/1')

    expect(sent(fetchMock)).toEqual([
      {
        url: 'https://acme.atlassian.net/wiki/api/v2/pages/1',
        authorization: `Basic ${Buffer.from('me@acme.com:tok').toString('base64')}`,
      },
    ])
  })
})

describe('ConfluenceClient with an OAuth connection', () => {
  const calls = [
    {
      kind: 'a page request',
      call: (client: ConfluenceClient) => client.request('GET', '/pages/1'),
      url: `${gateway}/api/v2/pages/1`,
    },
    {
      kind: 'an upload',
      call: (client: ConfluenceClient) => client.upload('/content/1/child/attachment', []),
      url: `${gateway}/rest/api/content/1/child/attachment`,
    },
  ]

  it.each(calls)('sends $kind to the gateway with a Bearer token', async ({ call, url }) => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response('{}'))
    vi.stubGlobal('fetch', fetchMock)

    await call(makeOAuthClient())

    expect(sent(fetchMock)).toEqual([{ url, authorization: 'Bearer oauth-token' }])
  })

  it.each(calls)('retries $kind once with a renewed token after a 401', async ({ call, url }) => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(new Response('{}', { status: 401 })))
    vi.stubGlobal('fetch', fetchMock)
    const accessToken = (refused?: string) => Promise.resolve(refused === undefined ? 'stale-token' : 'renewed-token')

    await expect(call(makeOAuthClient(accessToken))).rejects.toThrow('Confluence API 401')

    expect(sent(fetchMock)).toEqual([
      { url, authorization: 'Bearer stale-token' },
      { url, authorization: 'Bearer renewed-token' },
    ])
  })

  it("keeps Atlassian's reason for a 401", async () => {
    const refusal = JSON.stringify({ code: 401, message: 'Unauthorized; scope does not match' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(refusal, { status: 401 })))

    await expect(makeOAuthClient().request('GET', '/pages/1')).rejects.toThrow(
      'Confluence API 401: Unauthorized; scope does not match',
    )
  })
})

describe('ConfluenceClient.upload', () => {
  it('puts multipart to the v1 content path with the XSRF header and no Content-Type', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ results: [{ id: '1' }] }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await makeClient().upload('/content/111/child/attachment', [
      new File([Buffer.from('png')], 'flow.png', { type: 'image/png' }),
    ])

    expect(result).toEqual({ results: [{ id: '1' }] })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://acme.atlassian.net/wiki/rest/api/content/111/child/attachment')
    expect(init.method).toBe('PUT')
    const headers = init.headers as Record<string, string>
    expect(headers['X-Atlassian-Token']).toBe('no-check')
    expect(headers['Content-Type']).toBeUndefined()
    const part = (init.body as FormData).get('file')
    expect(part).toBeInstanceOf(File)
    expect((part as File).name).toBe('flow.png')
  })

  it('throws a Confluence API error on a non-2xx response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ message: 'too big' }), { status: 413 })))
    await expect(makeClient().upload('/content/111/child/attachment', [])).rejects.toThrow('Confluence API 413: too big')
  })

  it('retries a 429 before succeeding', async () => {
    vi.useFakeTimers()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 429, headers: { 'Retry-After': '1' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ results: [] }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const pending = makeClient().upload('/content/111/child/attachment', [])
    await vi.advanceTimersByTimeAsync(2000)
    await expect(pending).resolves.toEqual({ results: [] })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('ConfluenceClient under a sign-in not approved for Confluence', () => {
  it.each([
    ['a request', (client: ConfluenceClient) => client.request('GET', '/pages/1')],
    ['an upload', (client: ConfluenceClient) => client.upload('/content/1/child/attachment', [])],
  ])('refuses %s without asking for a token or sending anything', async (_, act) => {
    const fetchMock = vi.fn()
    const accessToken = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const client = new ConfluenceClient({
      host: 'acme.atlassian.net',
      cloudId: '11111111-2222-4333-8444-555555555555',
      accessToken,
      confluenceApproved: false,
    })

    await expect(act(client)).rejects.toThrow(UnapprovedConfluenceError)
    expect(accessToken).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
