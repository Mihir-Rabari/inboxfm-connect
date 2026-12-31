import { AppConnectionStatus } from '@inboxfm-connect/shared'
import { FastifyBaseLogger } from 'fastify'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const listConnectionsMock = vi.fn()
const listMessagesMock = vi.fn()
const listProvidersMock = vi.fn()

vi.mock('../../../src/app/ai/ai-provider-service', () => ({
    aiProviderService: () => ({
        listProviders: listProvidersMock,
    }),
}))

vi.mock('../../../src/app/assistant/gmail-live-client', () => ({
    gmailLiveClient: () => ({
        listConnections: listConnectionsMock,
        listMessages: listMessagesMock,
    }),
}))

import { assistantService } from '../../../src/app/assistant/assistant-service'

const loggerStub = {
    warn: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
} as unknown as FastifyBaseLogger

describe('assistantService', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        listProvidersMock.mockResolvedValue([])
    })

    it('returns mail_connection_required when an explicitly requested Gmail connection is inactive', async () => {
        listConnectionsMock.mockResolvedValue([
            {
                id: 'conn_inactive',
                displayName: 'Expired Gmail',
                pieceName: '@inboxfm-connect/piece-gmail',
                status: AppConnectionStatus.ERROR,
            },
            {
                id: 'conn_active',
                displayName: 'Work Gmail',
                pieceName: '@inboxfm-connect/piece-gmail',
                status: AppConnectionStatus.ACTIVE,
            },
        ])

        const response = await assistantService(loggerStub).handlePrompt({
            platformId: 'plt_1',
            projectId: 'prj_1',
            request: {
                projectId: 'prj_1',
                prompt: 'open mail',
                connectionId: 'conn_inactive',
            },
        })

        expect(response.uiBlocks).toHaveLength(1)
        expect(response.uiBlocks[0].type).toBe('mail_connection_required')
        expect(listMessagesMock).not.toHaveBeenCalled()
    })

    it('lists messages when an explicitly requested Gmail connection is active', async () => {
        listConnectionsMock.mockResolvedValue([
            {
                id: 'conn_active',
                displayName: 'Work Gmail',
                pieceName: '@inboxfm-connect/piece-gmail',
                status: AppConnectionStatus.ACTIVE,
            },
        ])
        listMessagesMock.mockResolvedValue({
            connectionId: 'conn_active',
            connectionName: 'Work Gmail',
            provider: 'gmail',
            query: '',
            labelId: 'INBOX',
            messages: [],
            nextPageToken: null,
            resultSizeEstimate: 0,
        })

        const response = await assistantService(loggerStub).handlePrompt({
            platformId: 'plt_1',
            projectId: 'prj_1',
            request: {
                projectId: 'prj_1',
                prompt: 'open mail',
                connectionId: 'conn_active',
            },
        })

        expect(response.uiBlocks).toHaveLength(1)
        expect(response.uiBlocks[0].type).toBe('mail_list')
        expect(listMessagesMock).toHaveBeenCalledTimes(1)
    })
})
