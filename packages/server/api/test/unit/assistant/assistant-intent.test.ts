import { describe, expect, it } from 'vitest'
import { assistantIntent } from '../../../src/app/assistant/assistant-intent'

describe('assistantIntent.parse', () => {
    it('recognizes basic open mail prompt', () => {
        const result = assistantIntent.parse({ prompt: 'open mail' })

        expect(result).toEqual({
            intent: 'open_mail',
            query: '',
            labelId: 'INBOX',
            maxResults: 20,
            title: 'Inbox',
        })
    })

    it('maps unread, starred, sent, draft, spam, and trash prompts to Gmail labels', () => {
        expect(assistantIntent.parse({ prompt: 'show unread emails' }).labelId).toBe('UNREAD')
        expect(assistantIntent.parse({ prompt: 'check starred mail' }).labelId).toBe('STARRED')
        expect(assistantIntent.parse({ prompt: 'open sent mail' }).labelId).toBe('SENT')
        expect(assistantIntent.parse({ prompt: 'open my drafts' }).labelId).toBe('DRAFT')
        expect(assistantIntent.parse({ prompt: 'show spam' }).labelId).toBe('SPAM')
        expect(assistantIntent.parse({ prompt: 'check trash mail' }).labelId).toBe('TRASH')
    })

    it('extracts sender, subject keyword, attachment flag, and result limit', () => {
        const result = assistantIntent.parse({
            prompt: 'show latest 5 emails from alice@example.com about invoice with attachments',
        })

        expect(result.intent).toBe('open_mail')
        expect(result.maxResults).toBe(5)
        expect(result.query).toContain('from:alice@example.com')
        expect(result.query).toContain('invoice')
        expect(result.query).toContain('has:attachment')
    })

    it('returns unknown intent for unrelated prompts', () => {
        const result = assistantIntent.parse({ prompt: 'what is the weather today' })

        expect(result.intent).toBe('unknown')
        expect(result.labelId).toBeUndefined()
    })
})
