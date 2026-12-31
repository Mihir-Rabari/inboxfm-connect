import { useState } from 'react'
import { Loader2, Mail, MessageSquare, Paperclip, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { MailDetail, MailThread } from '@/lib/api/assistant'
import { useTheme } from '@/lib/theme/theme-provider'

function formatFullDate(value: string): string {
  if (!value) {
    return ''
  }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }
  return date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function buildSandboxedHtmlDocument({ html, isDark }: { html: string; isDark: boolean }): string {
  const textColor = isDark ? '#e5e7eb' : '#1f2937'
  const backgroundColor = isDark ? '#111827' : '#ffffff'
  const linkColor = isDark ? '#a78bfa' : '#6d28d9'
  const colorScheme = isDark ? 'dark' : 'light'

  // Restrictive CSP inside sandboxed iframe: no scripts, no forms, no same-origin access.
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; font-src https: data:;" />
<style>
  body {
    margin: 0;
    padding: 12px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 13px;
    line-height: 1.5;
    color-scheme: ${colorScheme};
    color: ${textColor};
    background: ${backgroundColor};
    overflow-wrap: break-word;
  }
  img { max-width: 100%; height: auto; }
  a { color: ${linkColor}; }
</style>
</head>
<body>${html}</body>
</html>`
}

function MessageBody({ message }: { message: MailDetail }) {
  const { t } = useTranslation()
  const { isDark } = useTheme()
  const hasHtml = message.htmlBody.trim().length > 0
  const hasText = message.textBody.trim().length > 0
  const [viewMode, setViewMode] = useState<'html' | 'text'>(hasHtml ? 'html' : 'text')

  return (
    <div className="space-y-3">
      {hasHtml && hasText && (
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant={viewMode === 'html' ? 'secondary' : 'ghost'}
            size="sm"
            aria-pressed={viewMode === 'html'}
            className="h-7 px-2.5 text-[11px]"
            onClick={() => setViewMode('html')}
          >
            {t('Formatted')}
          </Button>
          <Button
            type="button"
            variant={viewMode === 'text' ? 'secondary' : 'ghost'}
            size="sm"
            aria-pressed={viewMode === 'text'}
            className="h-7 px-2.5 text-[11px]"
            onClick={() => setViewMode('text')}
          >
            {t('Plain text')}
          </Button>
        </div>
      )}

      {viewMode === 'html' && hasHtml ? (
        <iframe
          title={message.subject || t('Email content')}
          sandbox=""
          referrerPolicy="no-referrer"
          srcDoc={buildSandboxedHtmlDocument({ html: message.htmlBody, isDark })}
          className="h-[340px] w-full rounded-md border border-border bg-background"
        />
      ) : (
        <pre className="max-h-[340px] overflow-auto whitespace-pre-wrap rounded-md border border-border bg-muted/30 p-3 font-sans text-xs leading-relaxed text-foreground">
          {hasText ? message.textBody : message.snippet || t('No message content.')}
        </pre>
      )}

      {message.attachments.length > 0 && (
        <div className="space-y-1.5">
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
            <Paperclip className="h-3 w-3" />
            {t('Attachments (metadata only, not stored on server)')}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {message.attachments.map((att) => (
              <Badge key={att.id} variant="outline" className="text-[11px] font-normal">
                {att.filename} ({formatFileSize(att.size)})
              </Badge>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export function MailMessageViewer({
  message,
  thread,
  isLoading,
  isLoadingThread,
  error,
  onLoadThread,
  onClose,
}: {
  message: MailDetail | null
  thread: MailThread | null
  isLoading: boolean
  isLoadingThread: boolean
  error: string | null
  onLoadThread: (threadId: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()

  if (isLoading) {
    return (
      <div className="flex h-full min-h-[240px] items-center justify-center rounded-md border border-border bg-muted/20 p-6">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>{t('Fetching email live...')}</span>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div
        role="alert"
        className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-6 text-center"
      >
        <p className="text-xs font-medium text-destructive">{error}</p>
      </div>
    )
  }

  if (!message) {
    return (
      <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border bg-muted/10 p-6 text-center">
        <Mail className="h-6 w-6 text-muted-foreground/60" />
        <p className="text-xs font-medium text-foreground">{t('Select an email to read')}</p>
        <p className="text-[11px] text-muted-foreground">
          {t('Messages are loaded directly from Gmail when selected.')}
        </p>
      </div>
    )
  }

  const displayedMessages = thread && thread.messages.length > 0 ? thread.messages : [message]

  return (
    <div className="flex flex-col rounded-md border border-border bg-card">
      <div className="flex items-start justify-between gap-2 border-b border-border p-3">
        <div className="min-w-0 space-y-1">
          <h4 className="truncate text-sm font-semibold text-foreground">
            {message.subject || t('(No subject)')}
          </h4>
          <p className="truncate text-xs text-muted-foreground">
            {t('From')}: {message.from}
          </p>
          {message.to && (
            <p className="truncate text-[11px] text-muted-foreground">
              {t('To')}: {message.to}
            </p>
          )}
          {message.cc && (
            <p className="truncate text-[11px] text-muted-foreground">
              {t('Cc')}: {message.cc}
            </p>
          )}
          {message.date && (
            <p className="text-[11px] text-muted-foreground">{formatFullDate(message.date)}</p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {!thread && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-[11px]"
              disabled={isLoadingThread}
              onClick={() => onLoadThread(message.threadId)}
            >
              {isLoadingThread ? (
                <Loader2 className="mr-1 h-3 w-3 animate-spin" />
              ) : (
                <MessageSquare className="mr-1 h-3 w-3" />
              )}
              {t('Load thread')}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={onClose}
            aria-label={t('Close email')}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="max-h-[480px] space-y-4 overflow-y-auto p-3">
        {displayedMessages.map((item, index) => (
          <div
            key={item.id}
            className={index > 0 ? 'border-t border-border pt-4 space-y-2' : 'space-y-2'}
          >
            {displayedMessages.length > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span className="font-medium text-foreground">{item.from}</span>
                <span>{formatFullDate(item.date)}</span>
              </div>
            )}
            <MessageBody message={item} />
          </div>
        ))}
      </div>
    </div>
  )
}
