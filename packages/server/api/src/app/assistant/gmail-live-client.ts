import { ActivepiecesError, ErrorCode, isNil, tryCatch } from '@inboxfm-connect/core-utils'
import { safeHttp } from '@inboxfm-connect/server-utils'
import { AppConnectionStatus } from '@inboxfm-connect/shared'
import { AxiosInstance } from 'axios'
import { FastifyBaseLogger } from 'fastify'
import { ArrayContains, In } from 'typeorm'
import { z } from 'zod'
import { appConnectionService, appConnectionsRepo } from '../app-connection/app-connection-service/app-connection-service'
import type {
    MailAttachmentMeta,
    MailConnectionSummary,
    MailDetail,
    MailLabelId,
    MailListResponse,
    MailSummary,
    MailThread,
} from './assistant-schemas'

export const gmailLiveClient = (log: FastifyBaseLogger): GmailLiveClient => ({
    async listConnections({ projectId, platformId }: ProjectScopeParams): Promise<MailConnectionSummary[]> {
        const connections = await appConnectionsRepo().find({
            where: {
                platformId,
                projectIds: ArrayContains([projectId]),
                pieceName: In(GMAIL_PIECE_NAMES),
            },
            order: {
                created: 'DESC',
            },
        })

        return connections.map((connection) => ({
            id: connection.id,
            displayName: connection.displayName,
            pieceName: connection.pieceName,
            status: connection.status,
        }))
    },

    async listMessages({
        projectId,
        platformId,
        connectionId,
        query,
        labelId,
        pageToken,
        maxResults,
    }: ListMessagesParams): Promise<MailListResponse> {
        const { accessToken, connectionName } = await resolveGmailAccessToken({
            projectId,
            platformId,
            connectionId,
            log,
        })
        const client = createGmailHttpClient()
        const limit = Math.min(Math.max(maxResults ?? DEFAULT_MAX_RESULTS, 1), MAX_RESULTS_LIMIT)
        const trimmedQuery = (query ?? '').trim()

        const listResult = await tryCatch(() =>
            client.get('/users/me/messages', {
                headers: { Authorization: `Bearer ${accessToken}` },
                params: {
                    maxResults: limit,
                    ...(trimmedQuery ? { q: trimmedQuery } : {}),
                    ...(labelId ? { labelIds: labelId } : {}),
                    ...(pageToken ? { pageToken } : {}),
                },
            }),
        )

        if (listResult.error) {
            throw mapGmailError({ error: listResult.error, log })
        }

        const parsedList = GmailMessagesListResponseSchema.safeParse(listResult.data.data)
        if (!parsedList.success) {
            throw new ActivepiecesError({
                code: ErrorCode.ENGINE_OPERATION_FAILURE,
                params: { message: 'Unexpected response format from Gmail list endpoint' },
            })
        }

        const messageRefs = parsedList.data.messages ?? []
        const summaries = await fetchMessageSummariesInBatches({
            client,
            accessToken,
            refs: messageRefs,
            log,
        })

        return {
            connectionId,
            connectionName,
            provider: 'gmail',
            query: trimmedQuery,
            labelId: labelId ?? null,
            messages: summaries,
            nextPageToken: parsedList.data.nextPageToken ?? null,
            resultSizeEstimate: parsedList.data.resultSizeEstimate ?? summaries.length,
        }
    },

    async getMessage({ projectId, platformId, connectionId, messageId }: GetMessageParams): Promise<MailDetail> {
        const { accessToken } = await resolveGmailAccessToken({
            projectId,
            platformId,
            connectionId,
            log,
        })
        const client = createGmailHttpClient()

        const result = await tryCatch(() =>
            client.get(`/users/me/messages/${encodeURIComponent(messageId)}`, {
                headers: { Authorization: `Bearer ${accessToken}` },
                params: { format: 'full' },
            }),
        )

        if (result.error) {
            throw mapGmailError({ error: result.error, log })
        }

        const parsed = GmailMessageSchema.safeParse(result.data.data)
        if (!parsed.success) {
            throw new ActivepiecesError({
                code: ErrorCode.ENGINE_OPERATION_FAILURE,
                params: { message: 'Unexpected response format from Gmail message endpoint' },
            })
        }

        return parseGmailMessageDetail({ message: parsed.data })
    },

    async getThread({ projectId, platformId, connectionId, threadId }: GetThreadParams): Promise<MailThread> {
        const { accessToken } = await resolveGmailAccessToken({
            projectId,
            platformId,
            connectionId,
            log,
        })
        const client = createGmailHttpClient()

        const result = await tryCatch(() =>
            client.get(`/users/me/threads/${encodeURIComponent(threadId)}`, {
                headers: { Authorization: `Bearer ${accessToken}` },
                params: { format: 'full' },
            }),
        )

        if (result.error) {
            throw mapGmailError({ error: result.error, log })
        }

        const parsed = GmailThreadResponseSchema.safeParse(result.data.data)
        if (!parsed.success) {
            throw new ActivepiecesError({
                code: ErrorCode.ENGINE_OPERATION_FAILURE,
                params: { message: 'Unexpected response format from Gmail thread endpoint' },
            })
        }

        return {
            id: parsed.data.id,
            messages: (parsed.data.messages ?? []).map((message) => parseGmailMessageDetail({ message })),
        }
    },
})

function parseGmailMessageSummary({ message }: { message: GmailMessage }): MailSummary {
    const headers = extractHeaderMap({ headers: message.payload?.headers })
    const labelIds = message.labelIds ?? []
    const attachments = extractAttachments({ part: message.payload })

    return {
        id: message.id,
        threadId: message.threadId ?? message.id,
        subject: headers.get('subject') ?? '(No subject)',
        from: headers.get('from') ?? 'Unknown sender',
        to: headers.get('to') ?? '',
        date: resolveMessageDate({ headerDate: headers.get('date'), internalDate: message.internalDate }),
        snippet: message.snippet ?? '',
        labelIds,
        isUnread: labelIds.includes('UNREAD'),
        hasAttachments: attachments.length > 0,
    }
}

function parseGmailMessageDetail({ message }: { message: GmailMessage }): MailDetail {
    const headers = extractHeaderMap({ headers: message.payload?.headers })
    const labelIds = message.labelIds ?? []
    const bodies = extractBodies({ part: message.payload })
    const attachments = extractAttachments({ part: message.payload })

    return {
        id: message.id,
        threadId: message.threadId ?? message.id,
        subject: headers.get('subject') ?? '(No subject)',
        from: headers.get('from') ?? 'Unknown sender',
        to: headers.get('to') ?? '',
        cc: headers.get('cc') ?? '',
        date: resolveMessageDate({ headerDate: headers.get('date'), internalDate: message.internalDate }),
        snippet: message.snippet ?? '',
        labelIds,
        isUnread: labelIds.includes('UNREAD'),
        textBody: bodies.textBody,
        htmlBody: bodies.htmlBody,
        attachments,
    }
}

function extractHeaderMap({ headers }: { headers: GmailHeader[] | undefined }): Map<string, string> {
    return (headers ?? []).reduce((map, header) => {
        if (header.name) {
            map.set(header.name.toLowerCase(), header.value ?? '')
        }
        return map
    }, new Map<string, string>())
}

function extractBodies({ part }: { part: GmailMessagePart | undefined }): { textBody: string, htmlBody: string } {
    if (!part) {
        return { textBody: '', htmlBody: '' }
    }

    const mimeType = (part.mimeType ?? '').toLowerCase()
    const isAttachment = Boolean(part.filename)
    if (!isAttachment && part.body?.data) {
        const decoded = decodeBase64Url(part.body.data)
        if (mimeType === 'text/plain') {
            return { textBody: decoded, htmlBody: '' }
        }
        if (mimeType === 'text/html') {
            return { textBody: '', htmlBody: decoded }
        }
    }

    return (part.parts ?? []).reduce<{ textBody: string, htmlBody: string }>((acc, child) => {
        const nested = extractBodies({ part: child })
        return {
            textBody: acc.textBody || nested.textBody,
            htmlBody: acc.htmlBody || nested.htmlBody,
        }
    }, { textBody: '', htmlBody: '' })
}

function extractAttachments({ part }: { part: GmailMessagePart | undefined }): MailAttachmentMeta[] {
    if (!part) {
        return []
    }

    const current: MailAttachmentMeta[] = part.filename
        ? [{
            id: part.body?.attachmentId ?? part.partId ?? part.filename,
            filename: part.filename,
            mimeType: part.mimeType ?? 'application/octet-stream',
            size: part.body?.size ?? 0,
        }]
        : []

    const children = (part.parts ?? []).flatMap((child) => extractAttachments({ part: child }))
    return [...current, ...children]
}

function decodeBase64Url(data: string): string {
    const normalized = data.replace(/-/g, '+').replace(/_/g, '/')
    const paddingLength = (4 - (normalized.length % 4)) % 4
    const padded = normalized + '='.repeat(paddingLength)
    return Buffer.from(padded, 'base64').toString('utf-8')
}

function resolveMessageDate({ headerDate, internalDate }: { headerDate: string | undefined, internalDate: string | undefined }): string {
    if (headerDate) {
        const parsedHeader = new Date(headerDate)
        if (!Number.isNaN(parsedHeader.getTime())) {
            return parsedHeader.toISOString()
        }
    }
    if (internalDate) {
        const numeric = Number(internalDate)
        if (!Number.isNaN(numeric)) {
            return new Date(numeric).toISOString()
        }
    }
    return ''
}

function createGmailHttpClient(): AxiosInstance {
    return safeHttp.createAxios({
        baseURL: GMAIL_API_BASE_URL,
        timeout: GMAIL_TIMEOUT_MS,
        maxContentLength: MAX_GMAIL_RESPONSE_BYTES,
    })
}

async function fetchMessageSummariesInBatches({
    client,
    accessToken,
    refs,
    log,
}: FetchSummariesParams): Promise<MailSummary[]> {
    const results: MailSummary[] = []
    for (let index = 0; index < refs.length; index += METADATA_BATCH_SIZE) {
        const batch = refs.slice(index, index + METADATA_BATCH_SIZE)
        const batchResults = await Promise.all(
            batch.map(async (ref) => {
                const detailResult = await tryCatch(() =>
                    client.get(`/users/me/messages/${encodeURIComponent(ref.id)}`, {
                        headers: { Authorization: `Bearer ${accessToken}` },
                        params: {
                            format: 'full',
                            fields: GMAIL_SUMMARY_FIELDS,
                        },
                    }),
                )

                if (detailResult.error) {
                    log.warn({ messageId: ref.id }, 'Failed to fetch Gmail message metadata')
                    return null
                }
                const parsed = GmailMessageSchema.safeParse(detailResult.data.data)
                if (!parsed.success) {
                    return null
                }
                return parseGmailMessageSummary({ message: parsed.data })
            }),
        )
        for (const item of batchResults) {
            if (item !== null) {
                results.push(item)
            }
        }
    }
    return results
}

async function resolveGmailAccessToken({
    projectId,
    platformId,
    connectionId,
    log,
}: ResolveTokenParams): Promise<{ accessToken: string, connectionName: string }> {
    const connection = await appConnectionsRepo().findOneBy({
        id: connectionId,
        platformId,
        projectIds: ArrayContains([projectId]),
    })

    if (isNil(connection) || !GMAIL_PIECE_NAMES.includes(connection.pieceName)) {
        throw new ActivepiecesError({
            code: ErrorCode.ENTITY_NOT_FOUND,
            params: {
                entityType: 'app_connection',
                entityId: connectionId,
                message: 'Gmail connection not found in this project',
            },
        })
    }

    if (connection.status !== AppConnectionStatus.ACTIVE) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: {
                message: 'Selected Gmail connection is not active. Please reconnect it in Connections.',
            },
        })
    }

    const decrypted = await appConnectionService(log).decryptAndRefreshConnection(
        connection,
        projectId,
        log,
    )

    const tokenCandidate = extractAccessToken(decrypted?.value)
    if (!tokenCandidate) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: {
                message: 'Unable to retrieve a valid OAuth access token for this Gmail connection.',
            },
        })
    }

    return {
        accessToken: tokenCandidate,
        connectionName: connection.displayName,
    }
}

function extractAccessToken(value: unknown): string | null {
    if (typeof value !== 'object' || value === null) {
        return null
    }
    const parsed = OAuthAccessTokenSchema.safeParse(value)
    if (!parsed.success) {
        return null
    }
    return parsed.data.access_token
}

function mapGmailError({ error, log }: { error: unknown, log: FastifyBaseLogger }): ActivepiecesError {
    const status = extractHttpStatus(error)
    // Log only status code, never response body or headers (which could carry mail content or tokens).
    log.warn({ status }, 'Gmail live request failed')

    if (status === 401) {
        return new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: 'Gmail authorization expired. Please reconnect your Gmail account.' },
        })
    }
    if (status === 403) {
        return new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: 'Insufficient Gmail permissions. Ensure the gmail.readonly scope is granted.' },
        })
    }
    if (status === 404) {
        return new ActivepiecesError({
            code: ErrorCode.ENTITY_NOT_FOUND,
            params: { entityType: 'mail_message', message: 'The requested email was not found in Gmail.' },
        })
    }
    if (status === 429) {
        return new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: 'Gmail API rate limit reached. Please try again shortly.' },
        })
    }
    return new ActivepiecesError({
        code: ErrorCode.ENGINE_OPERATION_FAILURE,
        params: { message: 'Failed to fetch mail from Gmail.' },
    })
}

function extractHttpStatus(error: unknown): number | undefined {
    const parsed = HttpErrorLikeSchema.safeParse(error)
    if (!parsed.success) {
        return undefined
    }
    return parsed.data.response?.status
}

const GMAIL_API_BASE_URL = 'https://gmail.googleapis.com/gmail/v1'
const GMAIL_TIMEOUT_MS = 15_000
const MAX_GMAIL_RESPONSE_BYTES = 15 * 1024 * 1024
const DEFAULT_MAX_RESULTS = 20
const MAX_RESULTS_LIMIT = 50
const METADATA_BATCH_SIZE = 10
// Partial response mask: fetches headers and attachment metadata across nested MIME parts while omitting body.data.
const GMAIL_SUMMARY_FIELDS = 'id,threadId,labelIds,snippet,internalDate,payload(headers,filename,partId,mimeType,body(attachmentId,size),parts(partId,mimeType,filename,body(attachmentId,size),parts(partId,mimeType,filename,body(attachmentId,size),parts(partId,mimeType,filename,body(attachmentId,size)))))'

const GMAIL_PIECE_NAMES = [
    '@inboxfm-connect/piece-gmail',
    '@activepieces/piece-gmail',
    'piece-gmail',
    'gmail',
]

const GmailHeaderSchema = z.object({
    name: z.string().optional(),
    value: z.string().optional(),
})

const GmailBodySchema = z.object({
    data: z.string().optional(),
    attachmentId: z.string().optional(),
    size: z.number().optional(),
})

type GmailMessagePart = {
    partId?: string
    mimeType?: string
    filename?: string
    headers?: Array<{ name?: string, value?: string }>
    body?: { data?: string, attachmentId?: string, size?: number }
    parts?: GmailMessagePart[]
}

const GmailMessagePartSchema: z.ZodType<GmailMessagePart> = z.lazy(() =>
    z.object({
        partId: z.string().optional(),
        mimeType: z.string().optional(),
        filename: z.string().optional(),
        headers: z.array(GmailHeaderSchema).optional(),
        body: GmailBodySchema.optional(),
        parts: z.array(GmailMessagePartSchema).optional(),
    }),
)

const GmailMessageSchema = z.object({
    id: z.string(),
    threadId: z.string().optional(),
    labelIds: z.array(z.string()).optional(),
    snippet: z.string().optional(),
    internalDate: z.string().optional(),
    payload: GmailMessagePartSchema.optional(),
})

const GmailMessagesListResponseSchema = z.object({
    messages: z.array(z.object({
        id: z.string(),
        threadId: z.string().optional(),
    })).optional(),
    nextPageToken: z.string().optional(),
    resultSizeEstimate: z.number().optional(),
})

const GmailThreadResponseSchema = z.object({
    id: z.string(),
    messages: z.array(GmailMessageSchema).optional(),
})

const OAuthAccessTokenSchema = z.object({
    access_token: z.string().min(1),
})

const HttpErrorLikeSchema = z.object({
    response: z.object({
        status: z.number().optional(),
    }).optional(),
})

export const gmailMimeParser = {
    parseGmailMessageSummary,
    parseGmailMessageDetail,
    extractBodies,
    extractAttachments,
    decodeBase64Url,
}

type GmailHeader = z.infer<typeof GmailHeaderSchema>
type GmailMessage = z.infer<typeof GmailMessageSchema>

type GmailLiveClient = {
    listConnections: (params: ProjectScopeParams) => Promise<MailConnectionSummary[]>
    listMessages: (params: ListMessagesParams) => Promise<MailListResponse>
    getMessage: (params: GetMessageParams) => Promise<MailDetail>
    getThread: (params: GetThreadParams) => Promise<MailThread>
}

type ProjectScopeParams = {
    projectId: string
    platformId: string
}

type ListMessagesParams = {
    projectId: string
    platformId: string
    connectionId: string
    query?: string
    labelId?: MailLabelId
    pageToken?: string
    maxResults?: number
}

type GetMessageParams = {
    projectId: string
    platformId: string
    connectionId: string
    messageId: string
}

type GetThreadParams = {
    projectId: string
    platformId: string
    connectionId: string
    threadId: string
}

type ResolveTokenParams = {
    projectId: string
    platformId: string
    connectionId: string
    log: FastifyBaseLogger
}

type FetchSummariesParams = {
    client: ReturnType<typeof createGmailHttpClient>
    accessToken: string
    refs: Array<{ id: string, threadId?: string }>
    log: FastifyBaseLogger
}
