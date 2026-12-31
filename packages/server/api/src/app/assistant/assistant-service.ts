import { AIProviderName, tryCatch } from '@inboxfm-connect/core-utils'
import { chatAiUtils } from '@inboxfm-connect/server-utils'
import { AIProviderModelType, AppConnectionStatus } from '@inboxfm-connect/shared'
import { generateText, Output } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { aiProviderService } from '../ai/ai-provider-service'
import { assistantIntent } from './assistant-intent'
import {
    AssistantPromptRequest,
    AssistantPromptResponse,
    AssistantUiBlock,
    MailConnectionSummary,
    MailLabelId,
    MailLabelIdSchema,
} from './assistant-schemas'
import { gmailLiveClient } from './gmail-live-client'

export const assistantService = (log: FastifyBaseLogger): AssistantService => ({
    async handlePrompt({
        platformId,
        projectId,
        request,
    }: HandlePromptParams): Promise<AssistantPromptResponse> {
        const aiResult = await tryInterpretWithAi({
            platformId,
            prompt: request.prompt,
            log,
        })

        const fallback = assistantIntent.parse({ prompt: request.prompt })
        const interpreted = aiResult?.decision ?? fallback
        const mode: AssistantPromptResponse['mode'] = aiResult ? 'ai' : 'fallback'

        if (interpreted.intent !== 'open_mail') {
            return {
                mode,
                assistantMessage: aiResult?.decision.assistantMessage
                    ?? 'Try asking to open your mail, filter unread emails, or search Gmail by sender or subject.',
                ...(aiResult ? { provider: aiResult.provider, model: aiResult.model } : {}),
                uiBlocks: [],
            }
        }

        const gmailConnections = await gmailLiveClient(log).listConnections({ projectId, platformId })
        const resolved = resolveGmailConnection({
            connections: gmailConnections,
            requestedConnectionId: request.connectionId,
            originalPrompt: request.prompt,
        })

        if (resolved.block) {
            return {
                mode,
                assistantMessage: resolved.message,
                ...(aiResult ? { provider: aiResult.provider, model: aiResult.model } : {}),
                uiBlocks: [resolved.block],
            }
        }

        const maxResults = request.maxResults ?? interpreted.maxResults
        const mailList = await gmailLiveClient(log).listMessages({
            projectId,
            platformId,
            connectionId: resolved.connection.id,
            query: interpreted.query,
            labelId: interpreted.labelId,
            maxResults,
        })

        const count = mailList.messages.length
        const defaultMessage = count === 0
            ? `No emails matched your request in ${resolved.connection.displayName}.`
            : `Fetched ${count} live email${count === 1 ? '' : 's'} from ${resolved.connection.displayName}. Nothing is stored on Inboxfm's server.`

        return {
            mode,
            assistantMessage: aiResult?.decision.assistantMessage || defaultMessage,
            ...(aiResult ? { provider: aiResult.provider, model: aiResult.model } : {}),
            uiBlocks: [{
                type: 'mail_list',
                title: interpreted.title,
                connectionId: mailList.connectionId,
                connectionName: mailList.connectionName,
                provider: 'gmail',
                query: mailList.query,
                labelId: mailList.labelId,
                messages: mailList.messages,
                nextPageToken: mailList.nextPageToken,
                resultSizeEstimate: mailList.resultSizeEstimate,
            }],
        }
    },
})

function resolveGmailConnection({
    connections,
    requestedConnectionId,
    originalPrompt,
}: ResolveConnectionParams): ResolvedConnectionResult {
    const activeConnections = connections.filter((conn) => conn.status === AppConnectionStatus.ACTIVE)

    if (requestedConnectionId) {
        const match = connections.find((conn) => conn.id === requestedConnectionId)
        if (match) {
            if (match.status !== AppConnectionStatus.ACTIVE) {
                const message = 'Your Gmail connection is not active. Please reconnect Gmail in Connections to view your mail live.'
                return {
                    connection: undefined,
                    message,
                    block: {
                        type: 'mail_connection_required',
                        provider: 'gmail',
                        message,
                    },
                }
            }
            return { connection: match, block: undefined, message: '' }
        }
    }

    if (activeConnections.length === 0) {
        const message = connections.length === 0
            ? 'No Gmail account is connected to this project yet. Connect Gmail to view your mail live.'
            : 'Your Gmail connection is not active. Please reconnect Gmail in Connections to view your mail live.'
        return {
            connection: undefined,
            message,
            block: {
                type: 'mail_connection_required',
                provider: 'gmail',
                message,
            },
        }
    }

    if (activeConnections.length > 1) {
        const message = 'Multiple Gmail accounts are connected. Choose which inbox to open.'
        return {
            connection: undefined,
            message,
            block: {
                type: 'mail_connection_picker',
                provider: 'gmail',
                originalPrompt,
                connections: activeConnections,
            },
        }
    }

    return { connection: activeConnections[0], block: undefined, message: '' }
}

async function tryInterpretWithAi({
    platformId,
    prompt,
    log,
}: TryAiParams): Promise<AiInterpretationResult | null> {
    const providerService = aiProviderService(log)
    const providersResult = await tryCatch(() => providerService.listProviders(platformId))
    if (providersResult.error || providersResult.data.length === 0) {
        return null
    }

    const candidates = providersResult.data.filter((item) => item.provider !== AIProviderName.ACTIVEPIECES)
    const selected = candidates.find((item) => item.enabledForChat) ?? candidates[0]
    if (!selected) {
        return null
    }

    const configResult = await tryCatch(() =>
        providerService.getConfigOrThrow({ platformId, provider: selected.provider }),
    )
    if (configResult.error) {
        return null
    }

    const modelsResult = await tryCatch(() => providerService.listModels(platformId, selected.provider))
    if (modelsResult.error) {
        return null
    }

    const textModel = modelsResult.data.find((model) => model.type === AIProviderModelType.TEXT) ?? modelsResult.data[0]
    if (!textModel) {
        return null
    }

    const modelResult = await tryCatch(() =>
        Promise.resolve(
            chatAiUtils.createChatModel({
                provider: configResult.data.provider,
                auth: configResult.data.auth,
                config: configResult.data.config,
                modelId: textModel.id,
            }),
        ),
    )
    if (modelResult.error) {
        log.warn({ provider: selected.provider }, 'Failed to instantiate AI model for assistant; using deterministic fallback')
        return null
    }

    const generationResult = await tryCatch(() =>
        generateText({
            model: modelResult.data,
            system: INTENT_SYSTEM_PROMPT,
            prompt,
            output: Output.object({
                schema: AiIntentDecisionSchema,
            }),
        }),
    )

    if (generationResult.error) {
        log.warn({ provider: selected.provider }, 'AI intent interpretation failed; using deterministic fallback')
        return null
    }

    const parsed = generationResult.data.output
    return {
        provider: selected.provider,
        model: textModel.id,
        decision: {
            intent: parsed.intent,
            query: parsed.query.trim(),
            labelId: parsed.labelId ?? undefined,
            maxResults: parsed.maxResults,
            title: parsed.title.trim() || 'Inbox',
            assistantMessage: parsed.assistantMessage.trim(),
        },
    }
}

const INTENT_SYSTEM_PROMPT = [
    'You are the intent router for Inboxfm Mail Assistant.',
    'Given a user prompt, determine if they want to open, browse, list, or search their Gmail mailbox.',
    'Never fabricate email contents. Output only the structured routing intent and safe Gmail search syntax.',
    'Rules:',
    '- If the user asks to open/show/check/list/find/search mail, email, Gmail, inbox, unread, starred, sent, drafts, spam, or trash, set intent to "open_mail".',
    '- Map labels to one of: INBOX, UNREAD, STARRED, SENT, DRAFT, SPAM, TRASH (default INBOX).',
    '- Put sender/subject/keyword/attachment filters into query using standard Gmail search syntax (e.g. from:alice, has:attachment, invoice). Leave query empty for a general inbox view.',
    '- Keep maxResults between 1 and 50 (default 20).',
    '- Set assistantMessage to one concise sentence describing what you are opening, mentioning that emails are fetched live without storing them.',
    '- If the prompt is unrelated to mail, set intent to "unknown" and politely explain what you can help with.',
].join('\n')

const AiIntentDecisionSchema = z.object({
    intent: z.enum(['open_mail', 'unknown']),
    query: z.string().default(''),
    labelId: MailLabelIdSchema.nullable().optional(),
    maxResults: z.number().int().min(1).max(50).default(20),
    title: z.string().default('Inbox'),
    assistantMessage: z.string().default(''),
})

type AssistantService = {
    handlePrompt: (params: HandlePromptParams) => Promise<AssistantPromptResponse>
}

type HandlePromptParams = {
    platformId: string
    projectId: string
    request: AssistantPromptRequest
}

type ResolveConnectionParams = {
    connections: MailConnectionSummary[]
    requestedConnectionId: string | undefined
    originalPrompt: string
}

type ResolvedConnectionResult =
    | { connection: MailConnectionSummary, block: undefined, message: string }
    | { connection: undefined, block: AssistantUiBlock, message: string }

type TryAiParams = {
    platformId: string
    prompt: string
    log: FastifyBaseLogger
}

type AiInterpretationResult = {
    provider: string
    model: string
    decision: {
        intent: 'open_mail' | 'unknown'
        query: string
        labelId: MailLabelId | undefined
        maxResults: number
        title: string
        assistantMessage: string
    }
}
