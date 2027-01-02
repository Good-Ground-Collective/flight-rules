import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it, expect, vi, beforeEach, afterEach, onTestFinished } from 'vitest'
import { adfBuilder } from '../adf.js'
import { JiraApiError } from '../jira-api-error.js'
import { JiraClient } from '../jira-client.js'
import { FileJiraAccessTokenSource } from '../jira-connection/access-token-source/file-jira-access-token-source.js'

const makeClient = () => new JiraClient({ host: 'acme.atlassian.net', email: 'me@acme.com', token: 'tok' })

const jsonResponse = (body: unknown, init: { status?: number; headers?: Record<string, string> } = {}) =>
  new Response(JSON.stringify(body), { status: init.status ?? 200, ...(init.headers ? { headers: init.headers } : {}) })

describe('JiraClient construction', () => {
  it('builds the base URL and Basic auth header from host/email/token', async () => {
    const client = makeClient()
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse({ ok: true }))
    vi.stubGlobal('fetch', fetchMock)

    await client.request('GET', '/issue/FOO-1')

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://acme.atlassian.net/rest/api/3/issue/FOO-1')
    const expectedAuth = `Basic ${Buffer.from('me@acme.com:tok').toString('base64')}`
    expect((init.headers as Record<string, string>)['Authorization']).toBe(expectedAuth)

    vi.unstubAllGlobals()
  })
})

describe('JiraClient.request', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  it('passes a probe abort signal and does not schedule rate-limit retries for bounded probes', async () => {
    const signal = new AbortController().signal
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse({ message: 'Limited' }, { status: 429, headers: { 'Retry-After': '60' } }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(makeClient().request('GET', '/myself', undefined, undefined, signal)).rejects.toMatchObject({ status: 429 })
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('https://acme.atlassian.net/rest/api/3/myself', expect.objectContaining({ signal }))
    vi.unstubAllGlobals()
  })

  it('sends method/body/params and parses a successful JSON response', async () => {
    const client = makeClient()
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse({ key: 'FOO-1', fields: { summary: 'hi' } }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await client.request<{ key: string }>('POST', '/issue', { fields: { summary: 'hi' } }, { foo: 1 })

    expect(result).toEqual({ key: 'FOO-1', fields: { summary: 'hi' } })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://acme.atlassian.net/rest/api/3/issue?foo=1')
    expect(init.method).toBe('POST')
    expect(init.body).toBe(JSON.stringify({ fields: { summary: 'hi' } }))
    const headers = init.headers as Record<string, string>
    expect(headers['Content-Type']).toBe('application/json')
    expect(headers['Accept']).toBe('application/json')
    expect(headers['Authorization']).toBe(`Basic ${Buffer.from('me@acme.com:tok').toString('base64')}`)
  })

  it('sends a refused API token request only once', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse({ message: 'Unauthorized' }, { status: 401 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(makeClient().request('GET', '/myself')).rejects.toMatchObject({ status: 401 })

    const authorization = `Basic ${Buffer.from('me@acme.com:tok').toString('base64')}`
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      'https://acme.atlassian.net/rest/api/3/myself',
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: authorization }) }),
    )
  })

  it('returns undefined on a 204 No Content response', async () => {
    const client = makeClient()
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await client.request('DELETE', '/issue/FOO-1')

    expect(result).toBeUndefined()
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://acme.atlassian.net/rest/api/3/issue/FOO-1')
    expect(init.method).toBe('DELETE')
  })

  it('normalizes the {errorMessages, errors} Atlassian error shape into a JiraApiError', async () => {
    const client = makeClient()
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonResponse(
        { errorMessages: ['You do not have permission'], errors: { summary: 'is required' } },
        { status: 400 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    const err = await client.request('GET', '/issue/FOO-1').then(
      () => undefined,
      (e: unknown) => e,
    )

    expect(err).toBeInstanceOf(JiraApiError)
    const apiErr = err as JiraApiError
    expect(apiErr.status).toBe(400)
    expect(apiErr.messages).toEqual(['You do not have permission'])
    expect(apiErr.fieldErrors).toEqual({ summary: 'is required' })
  })

  it('normalizes the {message} Atlassian error shape into a JiraApiError', async () => {
    const client = makeClient()
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse({ message: 'Not found' }, { status: 404 }))
    vi.stubGlobal('fetch', fetchMock)

    const err = await client.request('GET', '/issue/MISSING-1').then(
      () => undefined,
      (e: unknown) => e,
    )

    expect(err).toBeInstanceOf(JiraApiError)
    const apiErr = err as JiraApiError
    expect(apiErr.status).toBe(404)
    expect(apiErr.messages).toEqual(['Not found'])
    expect(apiErr.fieldErrors).toEqual({})
  })

  it('retries a 429 honoring Retry-After and succeeds on the second attempt', async () => {
    const client = makeClient()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ errorMessages: ['slow down'], errors: {} }, { status: 429, headers: { 'Retry-After': '0' } }))
      .mockResolvedValueOnce(jsonResponse({ key: 'FOO-2' }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await client.request<{ key: string }>('GET', '/issue/FOO-2')

    expect(result).toEqual({ key: 'FOO-2' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [firstUrl, firstInit] = fetchMock.mock.calls[0] as [string, RequestInit]
    const [secondUrl, secondInit] = fetchMock.mock.calls[1] as [string, RequestInit]
    expect(firstUrl).toBe('https://acme.atlassian.net/rest/api/3/issue/FOO-2')
    expect(secondUrl).toBe(firstUrl)
    expect(firstInit.method).toBe('GET')
    expect(secondInit.method).toBe('GET')
  }, 10000)
})

describe('JiraClient.upload', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  it('posts a multipart FormData with the XSRF header and no Content-Type', async () => {
    const client = makeClient()
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse([{ id: '10001', filename: 'shot.png' }]))
    vi.stubGlobal('fetch', fetchMock)

    const result = await client.upload<{ id: string }[]>('/issue/FOO-1/attachments', [
      new File([Buffer.from('png-bytes')], 'shot.png', { type: 'image/png' }),
    ])

    expect(result).toEqual([{ id: '10001', filename: 'shot.png' }])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://acme.atlassian.net/rest/api/3/issue/FOO-1/attachments')
    expect(init.method).toBe('POST')
    const headers = init.headers as Record<string, string>
    expect(headers['X-Atlassian-Token']).toBe('no-check')
    expect(headers['Content-Type']).toBeUndefined()
    expect(headers['Authorization']).toBe(`Basic ${Buffer.from('me@acme.com:tok').toString('base64')}`)
    expect(init.body).toBeInstanceOf(FormData)
    const form = init.body as FormData
    const filePart = form.get('file')
    expect(filePart).toBeInstanceOf(File)
    expect((filePart as File).name).toBe('shot.png')
    expect((filePart as File).type).toBe('image/png')
  })

  it('returns undefined on a 204 No Content response', async () => {
    const client = makeClient()
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await client.upload('/issue/FOO-1/attachments', [])

    expect(result).toBeUndefined()
  })

  it('throws a JiraApiError through the existing error path on a non-2xx response', async () => {
    const client = makeClient()
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse({ errorMessages: ['too big'] }, { status: 413 }))
    vi.stubGlobal('fetch', fetchMock)

    const err = await client.upload('/issue/FOO-1/attachments', []).then(
      () => undefined,
      (e: unknown) => e,
    )

    expect(err).toBeInstanceOf(JiraApiError)
    const apiErr = err as JiraApiError
    expect(apiErr.status).toBe(413)
    expect(apiErr.messages).toEqual(['too big'])
  })
})

describe('JiraClient.locationFor', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  it('reads the Location of a 303 with redirect: manual without following it', async () => {
    const client = makeClient()
    const mediaUrl = 'https://media.atlassian.net/file/abc-123'
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 303, headers: { Location: mediaUrl } }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await client.locationFor('/attachment/content/10001')

    expect(result).toBe(mediaUrl)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://acme.atlassian.net/rest/api/3/attachment/content/10001')
    expect(init.method).toBe('GET')
    expect(init.redirect).toBe('manual')
  })

  it('throws a JiraApiError carrying the status when there is no Location header', async () => {
    const client = makeClient()
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 404 }))
    vi.stubGlobal('fetch', fetchMock)

    const err = await client.locationFor('/attachment/content/missing').then(
      () => undefined,
      (e: unknown) => e,
    )

    expect(err).toBeInstanceOf(JiraApiError)
    const apiErr = err as JiraApiError
    expect(apiErr.status).toBe(404)
  })

  it('throws a JiraApiError with the redirect status when a 3xx carries no Location header', async () => {
    const client = makeClient()
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 303 }))
    vi.stubGlobal('fetch', fetchMock)

    const err = await client.locationFor('/attachment/content/no-location').then(
      () => undefined,
      (e: unknown) => e,
    )

    expect(err).toBeInstanceOf(JiraApiError)
    const apiErr = err as JiraApiError
    expect(apiErr.status).toBe(303)
  })
})

describe('JiraClient with an OAuth connection', () => {
  const cloudId = '11111111-2222-4333-8444-555555555555'
  const gateway = `https://api.atlassian.com/ex/jira/${cloudId}/rest/api/3`

  const oauthClient = (accessToken: (refused?: string) => Promise<string> = () => Promise.resolve('first-token')) =>
    new JiraClient({ host: 'acme.atlassian.net', cloudId, accessToken })

  const authorizations = (fetchMock: ReturnType<typeof vi.fn>) =>
    fetchMock.mock.calls.map(([, init]) => (init as RequestInit & { headers: Record<string, string> }).headers['Authorization'])

  const renewingToken = () => vi.fn(async (refused?: string) => (refused === undefined ? 'first-token' : 'second-token'))

  const unauthorized = () => jsonResponse({ message: 'Unauthorized' }, { status: 401 })

  beforeEach(() => {
    vi.unstubAllGlobals()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it.each([
    ['requests', (client: JiraClient) => client.request('GET', '/issue/FOO-1'), '/issue/FOO-1'],
    ['uploads', (client: JiraClient) => client.upload('/issue/FOO-1/attachments', []), '/issue/FOO-1/attachments'],
    ['redirects', (client: JiraClient) => client.locationFor('/attachment/content/1'), '/attachment/content/1'],
  ])('sends %s to the gateway with a Bearer token', async (_, call, path) => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response('{}', { status: 200, headers: { Location: 'https://media.example.test' } }))
    vi.stubGlobal('fetch', fetchMock)

    await call(oauthClient())

    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${gateway}${path}`)
    expect(authorizations(fetchMock)).toEqual(['Bearer first-token'])
  })

  it.each([
    ['request', (client: JiraClient) => client.request('GET', '/issue/FOO-1')],
    ['upload', (client: JiraClient) => client.upload('/issue/FOO-1/attachments', [])],
    ['redirect', (client: JiraClient) => client.locationFor('/attachment/content/1')],
  ])('sends a refused %s once more with a renewed token, naming the refused one', async (_, call) => {
    const accessToken = renewingToken()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(unauthorized())
      .mockResolvedValueOnce(new Response('{}', { status: 200, headers: { Location: 'https://media.example.test' } }))
    vi.stubGlobal('fetch', fetchMock)

    await call(oauthClient(accessToken))

    expect(authorizations(fetchMock)).toEqual(['Bearer first-token', 'Bearer second-token'])
    expect(accessToken).toHaveBeenLastCalledWith('first-token')
  })

  it('retries a 401 with the token written to the file since the refused request', async () => {
    const root = mkdtempSync(join(tmpdir(), 'fr-jira-client-token-'))
    onTestFinished(() => rmSync(root, { recursive: true, force: true }))
    const tokenFile = join(root, 'token')
    writeFileSync(tokenFile, 'first-token\n')
    const source = new FileJiraAccessTokenSource({ tokenFile })
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(async () => {
        writeFileSync(tokenFile, 'second-token\n')
        return unauthorized()
      })
      .mockResolvedValueOnce(jsonResponse({ key: 'FOO-1' }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(oauthClient(() => source.accessToken()).request('GET', '/issue/FOO-1')).resolves.toEqual({
      key: 'FOO-1',
    })

    expect(authorizations(fetchMock)).toEqual(['Bearer first-token', 'Bearer second-token'])
  })

  it('cancels the refused response and reports why the token could not be read again', async () => {
    const unreadable = new Error('token cannot be read')
    const accessToken = vi
      .fn<(refused?: string) => Promise<string>>()
      .mockResolvedValueOnce('first-token')
      .mockRejectedValueOnce(unreadable)
    const refused = unauthorized()
    const cancel = vi.spyOn(refused.body as ReadableStream, 'cancel')
    const fetchMock = vi.fn().mockResolvedValueOnce(refused)
    vi.stubGlobal('fetch', fetchMock)

    await expect(oauthClient(accessToken).request('GET', '/myself')).rejects.toBe(unreadable)

    expect(cancel).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('does not resend a refused request when the token has not changed', async () => {
    const accessToken = vi.fn<(refused?: string) => Promise<string>>().mockResolvedValue('first-token')
    const fetchMock = vi.fn().mockResolvedValueOnce(unauthorized())
    vi.stubGlobal('fetch', fetchMock)

    await expect(oauthClient(accessToken).request('GET', '/myself')).rejects.toMatchObject({ status: 401 })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(accessToken).toHaveBeenLastCalledWith('first-token')
  })

  it('gives up on a second 401 even if the token changed again', async () => {
    let issued = 0
    const fetchMock = vi.fn().mockResolvedValueOnce(unauthorized()).mockResolvedValueOnce(unauthorized())
    vi.stubGlobal('fetch', fetchMock)

    const client = oauthClient(() => Promise.resolve(`token-${++issued}`))

    await expect(client.request('GET', '/myself')).rejects.toMatchObject({ status: 401 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('keeps all its rate limit retries after a 401, reading the token again for each', async () => {
    vi.useFakeTimers()
    const accessToken = renewingToken().mockResolvedValueOnce('first-token')
    const limited = () => jsonResponse({}, { status: 429, headers: { 'Retry-After': '0' } })
    const fetchMock = vi.fn().mockResolvedValueOnce(unauthorized())
    for (let attempt = 0; attempt < 4; attempt += 1) fetchMock.mockResolvedValueOnce(limited())
    fetchMock.mockResolvedValueOnce(jsonResponse({ key: 'FOO-1' }))
    vi.stubGlobal('fetch', fetchMock)

    const pending = oauthClient(accessToken).request('GET', '/issue/FOO-1')
    await vi.runAllTimersAsync()

    await expect(pending).resolves.toEqual({ key: 'FOO-1' })
    expect(fetchMock).toHaveBeenCalledTimes(6)
    expect(accessToken).toHaveBeenCalledTimes(6)
  })

  it('resends a 401 for a request with a signal, but not a 429', async () => {
    const signal = new AbortController().signal
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(unauthorized())
      .mockResolvedValueOnce(jsonResponse({ message: 'Limited' }, { status: 429 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      oauthClient(renewingToken()).request('GET', '/myself', undefined, undefined, signal),
    ).rejects.toMatchObject({ status: 429 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['empty', ''],
    ['spaced', 'secret token'],
    ['broken over lines', 'secret\ntoken'],
    ['non-ASCII', 'secret-tok\u00e9n'],
  ])('refuses a token that is %s without sending or quoting it', async (_, token) => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const error = await oauthClient(() => Promise.resolve(token))
      .request('GET', '/myself')
      .catch((caught: unknown) => caught)

    expect(error).toMatchObject({ name: 'UnusableJiraAccessTokenError' })
    expect(String(error)).not.toContain('secret')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('AdfBuilder', () => {
  it('doc builds a doc/paragraph node from plain text', () => {
    expect(adfBuilder.doc('hello world')).toEqual({
      version: 1,
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hello world' }] }],
    })
  })

  it('expand wraps a child node in a collapsible expand node with a title', () => {
    const child = { type: 'paragraph', content: [{ type: 'text', text: 'details' }] }
    expect(adfBuilder.expand('Metadata', child)).toEqual({
      type: 'expand',
      attrs: { title: 'Metadata' },
      content: [child],
    })
  })
})
