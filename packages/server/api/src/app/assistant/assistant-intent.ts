import type { MailLabelId } from './assistant-schemas'

function parse({ prompt }: { prompt: string }): ParsedAssistantIntent {
    const trimmed = prompt.trim()
    const normalized = trimmed.toLowerCase()

    const isMailRequest = MAIL_TRIGGER_PATTERN.test(normalized)
    if (!isMailRequest) {
        return {
            intent: 'unknown',
            query: '',
            labelId: undefined,
            maxResults: DEFAULT_MAX_RESULTS,
            title: 'Inbox',
        }
    }

    const labelId = extractLabelId({ normalized })
    const maxResults = extractMaxResults({ normalized }) ?? DEFAULT_MAX_RESULTS
    const query = extractSearchQuery({ prompt: trimmed, normalized })
    const title = buildTitle({ labelId, query })

    return {
        intent: 'open_mail',
        query,
        labelId,
        maxResults,
        title,
    }
}

function extractLabelId({ normalized }: { normalized: string }): MailLabelId | undefined {
    if (/\b(unread)\b/.test(normalized)) {
        return 'UNREAD'
    }
    if (/\b(starred|favorite|favourite)\b/.test(normalized)) {
        return 'STARRED'
    }
    if (/\b(sent)\b/.test(normalized)) {
        return 'SENT'
    }
    if (/\b(draft|drafts)\b/.test(normalized)) {
        return 'DRAFT'
    }
    if (/\b(spam|junk)\b/.test(normalized)) {
        return 'SPAM'
    }
    if (/\b(trash|bin|deleted)\b/.test(normalized)) {
        return 'TRASH'
    }
    return 'INBOX'
}

function extractMaxResults({ normalized }: { normalized: string }): number | undefined {
    const match = /\b(?:top|last|latest|first|show)\s+(\d{1,2})\b/.exec(normalized)
    if (!match) {
        return undefined
    }
    const count = Number(match[1])
    if (!Number.isInteger(count) || count < 1) {
        return undefined
    }
    return Math.min(count, MAX_ALLOWED_RESULTS)
}

function extractSearchQuery({ prompt, normalized }: { prompt: string, normalized: string }): string {
    const parts: string[] = []

    const fromMatch = /\bfrom\s+([^\s,;]+(?:\s+[^\s,;]+)?)/i.exec(prompt)
    if (fromMatch && !STOP_WORDS.has(fromMatch[1].toLowerCase())) {
        const cleaned = cleanTrailingClauses(fromMatch[1])
        if (cleaned) {
            parts.push(`from:${cleaned}`)
        }
    }

    const subjectMatch = /\b(?:about|regarding|subject)\s+["']?([^"']+?)["']?(?:\s+(?:from|with|in|last|latest)\b|$)/i.exec(prompt)
    if (subjectMatch) {
        const cleaned = subjectMatch[1].trim()
        if (cleaned) {
            parts.push(cleaned)
        }
    }

    const quotedMatch = /"([^"]+)"/.exec(prompt)
    if (quotedMatch && quotedMatch[1].trim()) {
        parts.push(`"${quotedMatch[1].trim()}"`)
    }

    if (/\b(with\s+attachments?|has\s+attachments?|attached)\b/.test(normalized)) {
        parts.push('has:attachment')
    }

    return parts.join(' ').trim()
}

function cleanTrailingClauses(value: string): string {
    return value
        .replace(/\b(with|in|about|regarding|last|latest|today|yesterday|please)\b.*$/i, '')
        .replace(/^["']|["']$/g, '')
        .trim()
}

function buildTitle({ labelId, query }: { labelId: MailLabelId | undefined, query: string }): string {
    if (query) {
        return `Mail matching "${query}"`
    }
    switch (labelId) {
        case 'UNREAD':
            return 'Unread Mail'
        case 'STARRED':
            return 'Starred Mail'
        case 'SENT':
            return 'Sent Mail'
        case 'DRAFT':
            return 'Drafts'
        case 'SPAM':
            return 'Spam'
        case 'TRASH':
            return 'Trash'
        default:
            return 'Inbox'
    }
}

const DEFAULT_MAX_RESULTS = 20
const MAX_ALLOWED_RESULTS = 50
const MAIL_TRIGGER_PATTERN = /\b(mail|mails|email|emails|gmail|inbox|unread|starred|drafts?|sent\s+mail|spam|trash)\b/
const STOP_WORDS = new Set(['my', 'the', 'me', 'a', 'an', 'gmail', 'inbox', 'mail', 'email'])

export const assistantIntent = {
    parse,
}

export type ParsedAssistantIntent = {
    intent: 'open_mail' | 'unknown'
    query: string
    labelId: MailLabelId | undefined
    maxResults: number
    title: string
}
