import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AssistantPage from './index'
import { apiClient } from '@/lib/api/client'
import { stubApi } from '@/test/api-stub'
import { mountAt, waitFor } from '@/test/test-utils'

describe('AssistantPage', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    document.body.innerHTML = ''
    apiClient.setToken('test-token')
    apiClient.setProjectId('prj_1')
  })

  it('opens live Gmail generative UI on "open mail" without persisting emails in web storage', async () => {
    const stub = stubApi([
      {
        match: (url) => url.pathname === '/api/v1/projects',
        respond: () => ({
          status: 200,
          body: { data: [{ id: 'prj_1', displayName: 'Test Project', platformId: 'plt_1' }] },
        }),
      },
      {
        match: (url, method) => url.pathname === '/api/v1/assistant/prompt' && method === 'POST',
        respond: () => ({
          status: 200,
          body: {
            mode: 'fallback',
            assistantMessage: 'Fetched 1 live email from Work Gmail. Nothing is stored on Inboxfm\'s server.',
            uiBlocks: [
              {
                type: 'mail_list',
                title: 'Inbox',
                connectionId: 'conn_gmail_1',
                connectionName: 'Work Gmail',
                provider: 'gmail',
                query: '',
                labelId: 'INBOX',
                nextPageToken: null,
                resultSizeEstimate: 1,
                messages: [
                  {
                    id: 'msg_1',
                    threadId: 'thr_1',
                    subject: 'Q4 Product Roadmap',
                    from: 'Alice <alice@example.com>',
                    to: 'me@example.com',
                    date: '2026-12-30T10:00:00.000Z',
                    snippet: 'Here is the updated roadmap for Q4.',
                    labelIds: ['INBOX', 'UNREAD'],
                    isUnread: true,
                    hasAttachments: false,
                  },
                ],
              },
            ],
          },
        }),
      },
      {
        match: (url, method) => url.pathname === '/api/v1/assistant/mail/message' && method === 'POST',
        respond: () => ({
          status: 200,
          body: {
            id: 'msg_1',
            threadId: 'thr_1',
            subject: 'Q4 Product Roadmap',
            from: 'Alice <alice@example.com>',
            to: 'me@example.com',
            cc: '',
            date: '2026-12-30T10:00:00.000Z',
            snippet: 'Here is the updated roadmap for Q4.',
            labelIds: ['INBOX', 'UNREAD'],
            isUnread: true,
            textBody: 'Full live body fetched on demand.',
            htmlBody: '',
            attachments: [],
          },
        }),
      },
    ])

    const container = mountAt(<AssistantPage />, { route: '/assistant' })
    const openMailBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Open mail')
    )
    expect(openMailBtn).toBeDefined()

    await act(async () => {
      openMailBtn?.click()
    })

    await waitFor(() => container.textContent?.includes('Q4 Product Roadmap') === true)
    expect(container.textContent).toContain('Work Gmail')
    expect(container.textContent).toContain('Live · Not stored')

    const messageRow = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Q4 Product Roadmap')
    )
    expect(messageRow).toBeDefined()

    await act(async () => {
      messageRow?.click()
    })

    await waitFor(() => container.textContent?.includes('Full live body fetched on demand.') === true)
    const assistantRequests = stub.requests.filter((req) => req.url.includes('/api/v1/assistant/'))
    expect(assistantRequests).toHaveLength(2)
    expect(JSON.stringify(localStorage)).not.toContain('Q4 Product Roadmap')
    expect(JSON.stringify(sessionStorage)).not.toContain('Q4 Product Roadmap')
    expect(JSON.stringify(localStorage)).not.toContain('Full live body fetched on demand.')
  })

  it('shows connect Gmail card when no Gmail connection is configured', async () => {
    stubApi([
      {
        match: (url) => url.pathname === '/api/v1/projects',
        respond: () => ({
          status: 200,
          body: { data: [{ id: 'prj_1', displayName: 'Test Project', platformId: 'plt_1' }] },
        }),
      },
      {
        match: (url, method) => url.pathname === '/api/v1/assistant/prompt' && method === 'POST',
        respond: () => ({
          status: 200,
          body: {
            mode: 'fallback',
            assistantMessage: 'No Gmail account is connected to this project yet.',
            uiBlocks: [
              {
                type: 'mail_connection_required',
                provider: 'gmail',
                message: 'No Gmail account is connected to this project yet.',
              },
            ],
          },
        }),
      },
    ])

    const container = mountAt(<AssistantPage />, { route: '/assistant' })
    const input = container.querySelector('input')
    expect(input).not.toBeNull()

    const form = container.querySelector('form')
    expect(form).not.toBeNull()

    const nativeInputSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value'
    )?.set

    await act(async () => {
      nativeInputSetter?.call(input, 'open mail')
      input?.dispatchEvent(new Event('input', { bubbles: true }))
    })

    await act(async () => {
      form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })

    await waitFor(() => container.textContent?.includes('Connect Gmail to view mail') === true)
    expect(container.querySelector('a[href="/connections/new"]')).not.toBeNull()
  })

  it('renders connection picker when multiple Gmail accounts exist', async () => {
    const stub = stubApi([
      {
        match: (url) => url.pathname === '/api/v1/projects',
        respond: () => ({
          status: 200,
          body: { data: [{ id: 'prj_1', displayName: 'Test Project', platformId: 'plt_1' }] },
        }),
      },
      {
        match: (url, method) => url.pathname === '/api/v1/assistant/prompt' && method === 'POST',
        respond: (_url, _method, body) => {
          const payload = typeof body === 'object' && body !== null ? body : {}
          if ('connectionId' in payload && payload.connectionId === 'conn_2') {
            return {
              status: 200,
              body: {
                mode: 'fallback',
                assistantMessage: 'Opened Personal Gmail.',
                uiBlocks: [],
              },
            }
          }
          return {
            status: 200,
            body: {
              mode: 'fallback',
              assistantMessage: 'Multiple Gmail accounts are connected.',
              uiBlocks: [
                {
                  type: 'mail_connection_picker',
                  provider: 'gmail',
                  originalPrompt: 'open mail',
                  connections: [
                    { id: 'conn_1', displayName: 'Work Gmail', pieceName: '@inboxfm-connect/piece-gmail', status: 'ACTIVE' },
                    { id: 'conn_2', displayName: 'Personal Gmail', pieceName: '@inboxfm-connect/piece-gmail', status: 'ACTIVE' },
                  ],
                },
              ],
            },
          }
        },
      },
    ])

    const container = mountAt(<AssistantPage />, { route: '/assistant' })
    const openMailBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Open mail')
    )

    await act(async () => {
      openMailBtn?.click()
    })

    await waitFor(() => container.textContent?.includes('Choose a Gmail account') === true)
    const personalBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Personal Gmail')
    )
    expect(personalBtn).toBeDefined()

    await act(async () => {
      personalBtn?.click()
    })

    await waitFor(() => container.textContent?.includes('Opened Personal Gmail.') === true)
    const assistantRequests = stub.requests.filter((req) => req.url.includes('/api/v1/assistant/'))
    expect(assistantRequests).toHaveLength(2)
    vi.restoreAllMocks()
  })

  it('retains SPAM label on refresh and exposes expected accessibility attributes', async () => {
    const listPayloads: Array<unknown> = []
    stubApi([
      {
        match: (url) => url.pathname === '/api/v1/projects',
        respond: () => ({
          status: 200,
          body: { data: [{ id: 'prj_1', displayName: 'Test Project', platformId: 'plt_1' }] },
        }),
      },
      {
        match: (url, method) => url.pathname === '/api/v1/assistant/prompt' && method === 'POST',
        respond: () => ({
          status: 200,
          body: {
            mode: 'fallback',
            assistantMessage: 'Opened Spam.',
            uiBlocks: [
              {
                type: 'mail_list',
                title: 'Spam',
                connectionId: 'conn_gmail_1',
                connectionName: 'Work Gmail',
                provider: 'gmail',
                query: '',
                labelId: 'SPAM',
                nextPageToken: null,
                resultSizeEstimate: 1,
                messages: [
                  {
                    id: 'msg_spam_1',
                    threadId: 'thr_spam_1',
                    subject: 'Suspicious offer',
                    from: 'Spammer <spam@example.com>',
                    to: 'me@example.com',
                    date: '2026-12-30T10:00:00.000Z',
                    snippet: 'Click here',
                    labelIds: ['SPAM', 'UNREAD'],
                    isUnread: true,
                    hasAttachments: false,
                  },
                ],
              },
            ],
          },
        }),
      },
      {
        match: (url, method) => url.pathname === '/api/v1/assistant/mail/list' && method === 'POST',
        respond: (_url, _method, body) => {
          listPayloads.push(body)
          return {
            status: 200,
            body: {
              connectionId: 'conn_gmail_1',
              connectionName: 'Work Gmail',
              provider: 'gmail',
              query: '',
              labelId: 'SPAM',
              nextPageToken: null,
              resultSizeEstimate: 0,
              messages: [],
            },
          }
        },
      },
    ])

    const container = mountAt(<AssistantPage />, { route: '/assistant' })
    const promptInput = container.querySelector('input[aria-label]')
    expect(promptInput).not.toBeNull()

    const openMailBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Open mail')
    )
    await act(async () => {
      openMailBtn?.click()
    })

    await waitFor(() => container.textContent?.includes('Suspicious offer') === true)

    const spamButton = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent?.trim() === 'Spam'
    )
    expect(spamButton?.getAttribute('aria-pressed')).toBe('true')
    expect(container.querySelector('span[role="img"][aria-label="Unread"]')).not.toBeNull()

    const refreshBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Refresh')
    )
    await act(async () => {
      refreshBtn?.click()
    })

    await waitFor(() => listPayloads.length === 1)
    expect(listPayloads[0]).toMatchObject({ labelId: 'SPAM' })
  })

  it('ignores stale message detail responses when switching selected emails quickly', async () => {
    let resolveFirst: ((response: Response) => void) | undefined
    let resolveSecond: ((response: Response) => void) | undefined

    const baseFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = new URL(String(input), 'http://localhost')
      const method = init?.method ?? 'GET'

      if (url.pathname === '/api/v1/projects') {
        return new Response(
          JSON.stringify({ data: [{ id: 'prj_1', displayName: 'Test Project', platformId: 'plt_1' }] }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }

      if (url.pathname === '/api/v1/assistant/prompt' && method === 'POST') {
        return new Response(
          JSON.stringify({
            mode: 'fallback',
            assistantMessage: 'Opened Inbox.',
            uiBlocks: [
              {
                type: 'mail_list',
                title: 'Inbox',
                connectionId: 'conn_gmail_1',
                connectionName: 'Work Gmail',
                provider: 'gmail',
                query: '',
                labelId: 'INBOX',
                nextPageToken: null,
                resultSizeEstimate: 2,
                messages: [
                  {
                    id: 'msg_1',
                    threadId: 'thr_1',
                    subject: 'First Email',
                    from: 'Alice <alice@example.com>',
                    to: 'me@example.com',
                    date: '2026-12-30T10:00:00.000Z',
                    snippet: 'First snippet',
                    labelIds: ['INBOX'],
                    isUnread: false,
                    hasAttachments: false,
                  },
                  {
                    id: 'msg_2',
                    threadId: 'thr_2',
                    subject: 'Second Email',
                    from: 'Bob <bob@example.com>',
                    to: 'me@example.com',
                    date: '2026-12-30T10:01:00.000Z',
                    snippet: 'Second snippet',
                    labelIds: ['INBOX'],
                    isUnread: false,
                    hasAttachments: false,
                  },
                ],
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }

      if (url.pathname === '/api/v1/assistant/mail/message' && method === 'POST') {
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {}
        if (body.messageId === 'msg_1') {
          return new Promise<Response>((resolve) => {
            resolveFirst = resolve
          })
        }
        return new Promise<Response>((resolve) => {
          resolveSecond = resolve
        })
      }

      return new Response(JSON.stringify({ message: `Unhandled: ${url.pathname}` }), {
        status: 404,
        headers: { 'content-type': 'application/json' },
      })
    })
    global.fetch = baseFetch

    const container = mountAt(<AssistantPage />, { route: '/assistant' })
    const openMailBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Open mail')
    )
    await act(async () => {
      openMailBtn?.click()
    })

    await waitFor(() => container.textContent?.includes('Second Email') === true)

    const firstRow = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('First Email')
    )
    const secondRow = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Second Email')
    )

    await act(async () => {
      firstRow?.click()
    })
    await act(async () => {
      secondRow?.click()
    })

    expect(secondRow?.getAttribute('aria-current')).toBe('true')
    expect(firstRow?.getAttribute('aria-current')).toBeNull()

    await act(async () => {
      resolveSecond?.(
        new Response(
          JSON.stringify({
            id: 'msg_2',
            threadId: 'thr_2',
            subject: 'Second Email',
            from: 'Bob <bob@example.com>',
            to: 'me@example.com',
            cc: '',
            date: '2026-12-30T10:01:00.000Z',
            snippet: 'Second snippet',
            labelIds: ['INBOX'],
            isUnread: false,
            textBody: 'Second email body wins',
            htmlBody: '',
            attachments: [],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      )
    })
    await waitFor(() => container.textContent?.includes('Second email body wins') === true)

    await act(async () => {
      resolveFirst?.(
        new Response(
          JSON.stringify({
            id: 'msg_1',
            threadId: 'thr_1',
            subject: 'First Email',
            from: 'Alice <alice@example.com>',
            to: 'me@example.com',
            cc: '',
            date: '2026-12-30T10:00:00.000Z',
            snippet: 'First snippet',
            labelIds: ['INBOX'],
            isUnread: false,
            textBody: 'Stale first email body',
            htmlBody: '',
            attachments: [],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      )
    })

    expect(container.textContent).toContain('Second email body wins')
    expect(container.textContent).not.toContain('Stale first email body')
  })
})
