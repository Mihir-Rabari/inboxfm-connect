import { apiClient } from './client'

function resolveProjectId(projectId?: string): string | undefined {
  return projectId ?? apiClient.getProjectId() ?? undefined
}

const assistantApi = {
  sendPrompt({
    prompt,
    connectionId,
    maxResults,
    projectId,
  }: AssistantPromptParams): Promise<AssistantPromptResponse> {
    const resolvedProjectId = resolveProjectId(projectId)
    return apiClient.post<AssistantPromptResponse>('/assistant/prompt', {
      ...(resolvedProjectId !== undefined ? { projectId: resolvedProjectId } : {}),
      prompt,
      ...(connectionId !== undefined ? { connectionId } : {}),
      ...(maxResults !== undefined ? { maxResults } : {}),
    })
  },

  listMailConnections({ projectId }: { projectId?: string } = {}): Promise<MailConnectionsResponse> {
    const resolvedProjectId = resolveProjectId(projectId)
    return apiClient.post<MailConnectionsResponse>('/assistant/mail/connections', {
      ...(resolvedProjectId !== undefined ? { projectId: resolvedProjectId } : {}),
    })
  },

  listMail({
    connectionId,
    query,
    labelId,
    pageToken,
    maxResults,
    projectId,
  }: MailListParams): Promise<MailListResponse> {
    const resolvedProjectId = resolveProjectId(projectId)
    return apiClient.post<MailListResponse>('/assistant/mail/list', {
      ...(resolvedProjectId !== undefined ? { projectId: resolvedProjectId } : {}),
      connectionId,
      ...(query !== undefined ? { query } : {}),
      ...(labelId !== undefined ? { labelId } : {}),
      ...(pageToken !== undefined ? { pageToken } : {}),
      ...(maxResults !== undefined ? { maxResults } : {}),
    })
  },

  getMailMessage({
    connectionId,
    messageId,
    projectId,
  }: MailMessageParams): Promise<MailDetail> {
    const resolvedProjectId = resolveProjectId(projectId)
    return apiClient.post<MailDetail>('/assistant/mail/message', {
      ...(resolvedProjectId !== undefined ? { projectId: resolvedProjectId } : {}),
      connectionId,
      messageId,
    })
  },

  getMailThread({
    connectionId,
    threadId,
    projectId,
  }: MailThreadParams): Promise<MailThread> {
    const resolvedProjectId = resolveProjectId(projectId)
    return apiClient.post<MailThread>('/assistant/mail/thread', {
      ...(resolvedProjectId !== undefined ? { projectId: resolvedProjectId } : {}),
      connectionId,
      threadId,
    })
  },
}

export { assistantApi }

export type MailLabelId = 'INBOX' | 'UNREAD' | 'STARRED' | 'SENT' | 'DRAFT' | 'SPAM' | 'TRASH'

export interface MailConnectionSummary {
  id: string
  displayName: string
  pieceName: string
  status: string
}

export interface MailAttachmentMeta {
  id: string
  filename: string
  mimeType: string
  size: number
}

export interface MailSummary {
  id: string
  threadId: string
  subject: string
  from: string
  to: string
  date: string
  snippet: string
  labelIds: string[]
  isUnread: boolean
  hasAttachments: boolean
}

export interface MailDetail {
  id: string
  threadId: string
  subject: string
  from: string
  to: string
  cc: string
  date: string
  snippet: string
  labelIds: string[]
  isUnread: boolean
  textBody: string
  htmlBody: string
  attachments: MailAttachmentMeta[]
}

export interface MailThread {
  id: string
  messages: MailDetail[]
}

export interface MailListResponse {
  connectionId: string
  connectionName: string
  provider: 'gmail'
  query: string
  labelId: string | null
  messages: MailSummary[]
  nextPageToken: string | null
  resultSizeEstimate: number
}

export interface AssistantMailListBlock extends MailListResponse {
  type: 'mail_list'
  title: string
}

export interface AssistantMailConnectionRequiredBlock {
  type: 'mail_connection_required'
  provider: 'gmail'
  message: string
}

export interface AssistantMailConnectionPickerBlock {
  type: 'mail_connection_picker'
  provider: 'gmail'
  originalPrompt: string
  connections: MailConnectionSummary[]
}

export type AssistantUiBlock =
  | AssistantMailListBlock
  | AssistantMailConnectionRequiredBlock
  | AssistantMailConnectionPickerBlock

export interface AssistantPromptResponse {
  mode: 'ai' | 'fallback'
  assistantMessage: string
  provider?: string
  model?: string
  uiBlocks: AssistantUiBlock[]
}

export interface AssistantPromptParams {
  prompt: string
  connectionId?: string
  maxResults?: number
  projectId?: string
}

export interface MailConnectionsResponse {
  connections: MailConnectionSummary[]
}

export interface MailListParams {
  connectionId: string
  query?: string
  labelId?: MailLabelId
  pageToken?: string
  maxResults?: number
  projectId?: string
}

export interface MailMessageParams {
  connectionId: string
  messageId: string
  projectId?: string
}

export interface MailThreadParams {
  connectionId: string
  threadId: string
  projectId?: string
}
