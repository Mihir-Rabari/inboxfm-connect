import { formErrors } from '@inboxfm-connect/core-utils'
import { z } from 'zod'

const GMAIL_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/

export const MailLabelIdSchema = z.enum([
    'INBOX',
    'UNREAD',
    'STARRED',
    'SENT',
    'DRAFT',
    'SPAM',
    'TRASH',
])

export const MailConnectionSummarySchema = z.object({
    id: z.string(),
    displayName: z.string(),
    pieceName: z.string(),
    status: z.string(),
})

export const MailAttachmentMetaSchema = z.object({
    id: z.string(),
    filename: z.string(),
    mimeType: z.string(),
    size: z.number(),
})

export const MailSummarySchema = z.object({
    id: z.string(),
    threadId: z.string(),
    subject: z.string(),
    from: z.string(),
    to: z.string(),
    date: z.string(),
    snippet: z.string(),
    labelIds: z.array(z.string()),
    isUnread: z.boolean(),
    hasAttachments: z.boolean(),
})

export const MailDetailSchema = z.object({
    id: z.string(),
    threadId: z.string(),
    subject: z.string(),
    from: z.string(),
    to: z.string(),
    cc: z.string(),
    date: z.string(),
    snippet: z.string(),
    labelIds: z.array(z.string()),
    isUnread: z.boolean(),
    textBody: z.string(),
    htmlBody: z.string(),
    attachments: z.array(MailAttachmentMetaSchema),
})

export const MailThreadSchema = z.object({
    id: z.string(),
    messages: z.array(MailDetailSchema),
})

export const MailListResponseSchema = z.object({
    connectionId: z.string(),
    connectionName: z.string(),
    provider: z.literal('gmail'),
    query: z.string(),
    labelId: z.string().nullable(),
    messages: z.array(MailSummarySchema),
    nextPageToken: z.string().nullable(),
    resultSizeEstimate: z.number(),
})

export const AssistantMailListBlockSchema = z.object({
    type: z.literal('mail_list'),
    title: z.string(),
    connectionId: z.string(),
    connectionName: z.string(),
    provider: z.literal('gmail'),
    query: z.string(),
    labelId: z.string().nullable(),
    messages: z.array(MailSummarySchema),
    nextPageToken: z.string().nullable(),
    resultSizeEstimate: z.number(),
})

export const AssistantMailConnectionRequiredBlockSchema = z.object({
    type: z.literal('mail_connection_required'),
    provider: z.literal('gmail'),
    message: z.string(),
})

export const AssistantMailConnectionPickerBlockSchema = z.object({
    type: z.literal('mail_connection_picker'),
    provider: z.literal('gmail'),
    originalPrompt: z.string(),
    connections: z.array(MailConnectionSummarySchema),
})

export const AssistantUiBlockSchema = z.discriminatedUnion('type', [
    AssistantMailListBlockSchema,
    AssistantMailConnectionRequiredBlockSchema,
    AssistantMailConnectionPickerBlockSchema,
])

export const AssistantPromptRequestSchema = z.object({
    projectId: z.string().min(1, formErrors.required),
    prompt: z.string().trim().min(1, 'Please enter a prompt').max(1000),
    connectionId: z.string().min(1).optional(),
    maxResults: z.number().int().min(1).max(50).optional(),
})

export const AssistantPromptResponseSchema = z.object({
    mode: z.enum(['ai', 'fallback']),
    assistantMessage: z.string(),
    provider: z.string().optional(),
    model: z.string().optional(),
    uiBlocks: z.array(AssistantUiBlockSchema),
})

export const MailConnectionsRequestSchema = z.object({
    projectId: z.string().min(1, formErrors.required),
})

export const MailConnectionsResponseSchema = z.object({
    connections: z.array(MailConnectionSummarySchema),
})

export const MailListRequestSchema = z.object({
    projectId: z.string().min(1, formErrors.required),
    connectionId: z.string().min(1, formErrors.required),
    query: z.string().max(500).optional(),
    labelId: MailLabelIdSchema.optional(),
    pageToken: z.string().max(500).optional(),
    maxResults: z.number().int().min(1).max(50).optional(),
})

export const MailMessageRequestSchema = z.object({
    projectId: z.string().min(1, formErrors.required),
    connectionId: z.string().min(1, formErrors.required),
    messageId: z.string().regex(GMAIL_ID_PATTERN, 'Invalid mail identifier'),
})

export const MailThreadRequestSchema = z.object({
    projectId: z.string().min(1, formErrors.required),
    connectionId: z.string().min(1, formErrors.required),
    threadId: z.string().regex(GMAIL_ID_PATTERN, 'Invalid mail identifier'),
})

export type MailLabelId = z.infer<typeof MailLabelIdSchema>
export type MailConnectionSummary = z.infer<typeof MailConnectionSummarySchema>
export type MailAttachmentMeta = z.infer<typeof MailAttachmentMetaSchema>
export type MailSummary = z.infer<typeof MailSummarySchema>
export type MailDetail = z.infer<typeof MailDetailSchema>
export type MailThread = z.infer<typeof MailThreadSchema>
export type MailListResponse = z.infer<typeof MailListResponseSchema>
export type AssistantUiBlock = z.infer<typeof AssistantUiBlockSchema>
export type AssistantPromptRequest = z.infer<typeof AssistantPromptRequestSchema>
export type AssistantPromptResponse = z.infer<typeof AssistantPromptResponseSchema>
export type MailListRequest = z.infer<typeof MailListRequestSchema>
export type MailMessageRequest = z.infer<typeof MailMessageRequestSchema>
export type MailThreadRequest = z.infer<typeof MailThreadRequestSchema>
