import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMockActionContext } from '@inboxfm-connect/pieces-framework'
import { httpClient, HttpMethod } from '@inboxfm-connect/pieces-common'
import { crawlResults } from '../src/lib/actions/crawl-results'
import { firecrawlAuth } from '../src/lib/auth'
import { FIRECRAWL_API_BASE_URL } from '../src/lib/common/common'

describe('firecrawl crawlResults action', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('fetches crawl results from the v2 endpoint instead of deprecated v1', async () => {
    const crawlId = '123e4567-e89b-12d3-a456-426614174000'
    const mockBody = { status: 'completed', data: [{ markdown: '# Hello' }] }
    const sendRequestSpy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: mockBody,
    })

    const ctx = createMockActionContext({
      auth: { secret_text: 'fc-test-key' },
      propsValue: { crawlId },
    })

    const result = await crawlResults.run(ctx)

    expect(sendRequestSpy).toHaveBeenCalledTimes(1)
    expect(sendRequestSpy).toHaveBeenCalledWith({
      method: HttpMethod.GET,
      url: `${FIRECRAWL_API_BASE_URL}/crawl/${crawlId}`,
      headers: {
        Authorization: 'Bearer fc-test-key',
      },
    })
    expect(sendRequestSpy.mock.calls[0]?.[0]?.url).toBe(`https://api.firecrawl.dev/v2/crawl/${crawlId}`)
    expect(result).toStrictEqual(mockBody)
  })

  it('validates API keys against the v2 team credit-usage endpoint', async () => {
    const sendRequestSpy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: { success: true },
    })

    const result = await firecrawlAuth.validate?.({
      auth: 'fc-test-key',
      server: { apiUrl: 'http://localhost:3000', publicUrl: 'http://localhost:3000' },
    })

    expect(result).toStrictEqual({ valid: true })
    expect(sendRequestSpy).toHaveBeenCalledWith({
      method: HttpMethod.GET,
      url: `${FIRECRAWL_API_BASE_URL}/team/credit-usage`,
      headers: {
        Authorization: 'Bearer fc-test-key',
      },
    })
  })
})
