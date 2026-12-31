import { describe, expect, it } from 'vitest'
import { gmailMimeParser } from '../../../src/app/assistant/gmail-live-client'

function encodeBase64Url(value: string): string {
    return Buffer.from(value, 'utf-8')
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '')
}

describe('gmailMimeParser', () => {
    it('decodes base64url content accurately', () => {
        const sample = 'Hello Inboxfm — live mail fetch!'
        expect(gmailMimeParser.decodeBase64Url(encodeBase64Url(sample))).toBe(sample)
    })

    it('parses Gmail metadata summary including unread and attachment flags', () => {
        const summary = gmailMimeParser.parseGmailMessageSummary({
            message: {
                id: 'msg_123',
                threadId: 'thr_456',
                labelIds: ['INBOX', 'UNREAD'],
                snippet: 'Monthly invoice attached',
                internalDate: '1735555200000',
                payload: {
                    headers: [
                        { name: 'Subject', value: 'December Invoice' },
                        { name: 'From', value: 'Billing <billing@example.com>' },
                        { name: 'To', value: 'me@example.com' },
                    ],
                    parts: [
                        {
                            partId: '1',
                            mimeType: 'application/pdf',
                            filename: 'invoice.pdf',
                            body: { attachmentId: 'att_1', size: 2048 },
                        },
                    ],
                },
            },
        })

        expect(summary).toEqual({
            id: 'msg_123',
            threadId: 'thr_456',
            subject: 'December Invoice',
            from: 'Billing <billing@example.com>',
            to: 'me@example.com',
            date: new Date(1735555200000).toISOString(),
            snippet: 'Monthly invoice attached',
            labelIds: ['INBOX', 'UNREAD'],
            isUnread: true,
            hasAttachments: true,
        })
    })

    it('extracts nested plain/html bodies and attachment metadata only', () => {
        const detail = gmailMimeParser.parseGmailMessageDetail({
            message: {
                id: 'msg_789',
                threadId: 'thr_789',
                labelIds: ['INBOX'],
                snippet: 'Preview text',
                payload: {
                    mimeType: 'multipart/mixed',
                    headers: [
                        { name: 'Subject', value: 'Welcome' },
                        { name: 'From', value: 'Alice <alice@example.com>' },
                        { name: 'To', value: 'bob@example.com' },
                        { name: 'Cc', value: 'team@example.com' },
                        { name: 'Date', value: 'Mon, 30 Dec 2026 10:00:00 GMT' },
                    ],
                    parts: [
                        {
                            mimeType: 'multipart/alternative',
                            parts: [
                                {
                                    mimeType: 'text/plain',
                                    body: { data: encodeBase64Url('Plain hello') },
                                },
                                {
                                    mimeType: 'text/html',
                                    body: { data: encodeBase64Url('<p>HTML hello</p>') },
                                },
                            ],
                        },
                        {
                            partId: '2',
                            mimeType: 'text/csv',
                            filename: 'report.csv',
                            body: { attachmentId: 'att_2', size: 512 },
                        },
                    ],
                },
            },
        })

        expect(detail.textBody).toBe('Plain hello')
        expect(detail.htmlBody).toBe('<p>HTML hello</p>')
        expect(detail.cc).toBe('team@example.com')
        expect(detail.attachments).toEqual([
            {
                id: 'att_2',
                filename: 'report.csv',
                mimeType: 'text/csv',
                size: 512,
            },
        ])
    })
})
