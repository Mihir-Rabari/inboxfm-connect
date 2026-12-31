import { Permission, PrincipalType } from '@inboxfm-connect/shared'
import { FastifyReply } from 'fastify'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { ProjectResourceType } from '../core/security/authorization/common'
import { securityAccess } from '../core/security/authorization/fastify-security'
import { syncExecutionRateLimitOptions } from '../core/security/rate-limit'
import {
    AssistantPromptRequestSchema,
    AssistantPromptResponseSchema,
    MailConnectionsRequestSchema,
    MailConnectionsResponseSchema,
    MailDetailSchema,
    MailListRequestSchema,
    MailListResponseSchema,
    MailMessageRequestSchema,
    MailThreadRequestSchema,
    MailThreadSchema,
} from './assistant-schemas'
import { assistantService } from './assistant-service'
import { gmailLiveClient } from './gmail-live-client'

export const assistantController: FastifyPluginAsyncZod = async (app) => {
    app.post('/prompt', PromptRoute, async (request, reply) => {
        setNoStoreHeaders(reply)
        return assistantService(request.log).handlePrompt({
            platformId: request.principal.platform.id,
            projectId: request.projectId,
            request: request.body,
        })
    })

    app.post('/mail/connections', MailConnectionsRoute, async (request, reply) => {
        setNoStoreHeaders(reply)
        const connections = await gmailLiveClient(request.log).listConnections({
            projectId: request.projectId,
            platformId: request.principal.platform.id,
        })
        return { connections }
    })

    app.post('/mail/list', MailListRoute, async (request, reply) => {
        setNoStoreHeaders(reply)
        return gmailLiveClient(request.log).listMessages({
            projectId: request.projectId,
            platformId: request.principal.platform.id,
            connectionId: request.body.connectionId,
            query: request.body.query,
            labelId: request.body.labelId,
            pageToken: request.body.pageToken,
            maxResults: request.body.maxResults,
        })
    })

    app.post('/mail/message', MailMessageRoute, async (request, reply) => {
        setNoStoreHeaders(reply)
        return gmailLiveClient(request.log).getMessage({
            projectId: request.projectId,
            platformId: request.principal.platform.id,
            connectionId: request.body.connectionId,
            messageId: request.body.messageId,
        })
    })

    app.post('/mail/thread', MailThreadRoute, async (request, reply) => {
        setNoStoreHeaders(reply)
        return gmailLiveClient(request.log).getThread({
            projectId: request.projectId,
            platformId: request.principal.platform.id,
            connectionId: request.body.connectionId,
            threadId: request.body.threadId,
        })
    })
}

function setNoStoreHeaders(reply: FastifyReply): void {
    void reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, private')
    void reply.header('Pragma', 'no-cache')
}

const projectReadSecurity = securityAccess.project(
    [PrincipalType.USER],
    Permission.READ_APP_CONNECTION,
    { type: ProjectResourceType.BODY },
)

const PromptRoute = {
    config: {
        security: projectReadSecurity,
        rateLimit: syncExecutionRateLimitOptions,
    },
    schema: {
        tags: ['assistant'],
        description: 'Interpret a prompt and return ephemeral generative UI blocks (e.g. live Gmail list fetched without storing email data).',
        body: AssistantPromptRequestSchema,
        response: {
            [StatusCodes.OK]: AssistantPromptResponseSchema,
        },
    },
}

const MailConnectionsRoute = {
    config: {
        security: projectReadSecurity,
        rateLimit: syncExecutionRateLimitOptions,
    },
    schema: {
        tags: ['assistant'],
        description: 'List Gmail connections available in the project for live mail access.',
        body: MailConnectionsRequestSchema,
        response: {
            [StatusCodes.OK]: MailConnectionsResponseSchema,
        },
    },
}

const MailListRoute = {
    config: {
        security: projectReadSecurity,
        rateLimit: syncExecutionRateLimitOptions,
    },
    schema: {
        tags: ['assistant'],
        description: 'Fetch a live page of Gmail message metadata without persisting any email data.',
        body: MailListRequestSchema,
        response: {
            [StatusCodes.OK]: MailListResponseSchema,
        },
    },
}

const MailMessageRoute = {
    config: {
        security: projectReadSecurity,
        rateLimit: syncExecutionRateLimitOptions,
    },
    schema: {
        tags: ['assistant'],
        description: 'Fetch a single Gmail message live without storing content or attachments.',
        body: MailMessageRequestSchema,
        response: {
            [StatusCodes.OK]: MailDetailSchema,
        },
    },
}

const MailThreadRoute = {
    config: {
        security: projectReadSecurity,
        rateLimit: syncExecutionRateLimitOptions,
    },
    schema: {
        tags: ['assistant'],
        description: 'Fetch a full Gmail thread live without storing content or attachments.',
        body: MailThreadRequestSchema,
        response: {
            [StatusCodes.OK]: MailThreadSchema,
        },
    },
}
