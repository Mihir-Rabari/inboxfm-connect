import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMockActionContext } from '@inboxfm-connect/pieces-framework'
import { httpClient, HttpMethod } from '@inboxfm-connect/pieces-common'
import { crawl } from '../src/lib/actions/crawl'
import { extract } from '../src/lib/actions/extract'
import { scrape } from '../src/lib/actions/scrape'
import {
  downloadAndSaveScreenshot,
  FIRECRAWL_API_BASE_URL,
  forJsonOutputFormat,
  polling,
} from '../src/lib/common/common'

describe('firecrawl reliability fixes', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('scrape skips screenshot download when response omits screenshot', async () => {
    const sendRequestSpy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: {
        success: true,
        data: {
          markdown: '# Example',
          metadata: { title: 'Example' },
        },
      },
    })

    const ctx = createMockActionContext({
      auth: { secret_text: 'fc-test-key' },
      propsValue: {
        url: 'https://example.com',
        timeout: 60000,
        useActions: false,
        formats: 'markdown',
      },
    })

    const result = await scrape.run(ctx)

    expect(sendRequestSpy).toHaveBeenCalledTimes(1)
    expect(result.data).toStrictEqual({
      screenshot: undefined,
      markdown: '# Example',
      metadata: { title: 'Example' },
    })
  })

  it('scrape handles missing data object without throwing', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: { success: false },
    })

    const ctx = createMockActionContext({
      auth: { secret_text: 'fc-test-key' },
      propsValue: {
        url: 'https://example.com',
        timeout: 60000,
        useActions: false,
        formats: 'markdown',
      },
    })

    const result = await scrape.run(ctx)
    expect(result).toStrictEqual({ success: false })
  })

  it('downloadAndSaveScreenshot returns early when screenshot URL is missing', async () => {
    const sendRequestSpy = vi.spyOn(httpClient, 'sendRequest')
    const writeSpy = vi.fn()

    await downloadAndSaveScreenshot({}, { files: { write: writeSpy } })

    expect(sendRequestSpy).not.toHaveBeenCalled()
    expect(writeSpy).not.toHaveBeenCalled()
  })

  it('forJsonOutputFormat throws a clear error when simple mode fields is missing', () => {
    expect(() =>
      forJsonOutputFormat({
        mode: 'simple',
        schema: {},
      }),
    ).toThrow('fields array is required.')
  })

  it('polling fails immediately on cancelled status with readable label', async () => {
    vi.useFakeTimers()
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: { status: 'cancelled', id: 'job-1' },
    })

    const promise = polling('job-1', 'fc-test-key', 30, 'crawl')
    const assertion = expect(promise).rejects.toThrow('Crawl job cancelled:')
    await vi.advanceTimersByTimeAsync(5000)
    await assertion
  })

  it('polling formats failed error message with full action name', async () => {
    vi.useFakeTimers()
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: { status: 'failed', error: 'boom' },
    })

    const promise = polling('job-2', 'fc-test-key', 30, 'extract')
    const assertion = expect(promise).rejects.toThrow('Extract job failed:')
    await vi.advanceTimersByTimeAsync(5000)
    await assertion
  })

  it('polling executes at least one attempt when timeoutSeconds is below 5', async () => {
    vi.useFakeTimers()
    const sendRequestSpy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: { status: 'completed', data: [] },
    })

    const promise = polling('job-3', 'fc-test-key', 3, 'crawl')
    await vi.advanceTimersByTimeAsync(5000)
    const result = await promise

    expect(sendRequestSpy).toHaveBeenCalledTimes(1)
    expect(sendRequestSpy).toHaveBeenCalledWith({
      method: HttpMethod.GET,
      url: `${FIRECRAWL_API_BASE_URL}/crawl/job-3`,
      headers: {
        Authorization: 'Bearer fc-test-key',
      },
    })
    expect(result).toStrictEqual({ status: 'completed', data: [] })
  })

  it('crawl omits blank prompt and throws when job id is missing', async () => {
    const sendRequestSpy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: { success: false, error: 'missing id' },
    })

    const ctx = createMockActionContext({
      auth: { secret_text: 'fc-test-key' },
      propsValue: {
        url: 'https://example.com',
        prompt: '   ',
        limit: 5,
        formats: 'markdown',
        onlyMainContent: true,
        timeout: 30,
        useWebhook: false,
      },
    })

    await expect(crawl.run(ctx)).rejects.toThrow('Crawl job did not return a job ID:')
    const sentRequest = sendRequestSpy.mock.calls[0]?.[0]
    expect(sentRequest?.url).toBe(`${FIRECRAWL_API_BASE_URL}/crawl`)
    expect(sentRequest?.body).not.toHaveProperty('prompt')
  })

  it('extract throws when job id is missing', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: { success: false, error: 'missing id' },
    })

    const ctx = createMockActionContext({
      auth: { secret_text: 'fc-test-key' },
      propsValue: {
        urls: [{ url: 'https://example.com' }],
        prompt: 'Extract title',
        enableWebSearch: false,
        timeout: 30,
        mode: 'simple',
        schema: {
          fields: [{ name: 'title', description: 'Page title', type: 'string', isRequired: true }],
        },
      },
    })

    await expect(extract.run(ctx)).rejects.toThrow('Extract job did not return a job ID:')
  })
})
