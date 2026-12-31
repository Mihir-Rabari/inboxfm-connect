import { useRef, useState } from 'react'
import { Loader2, Mail, Paperclip, RefreshCw, Search, ShieldCheck, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  assistantApi,
  type AssistantMailListBlock,
  type MailDetail,
  type MailLabelId,
  type MailSummary,
  type MailThread,
} from '@/lib/api/assistant'
import { cn } from '@/lib/utils/cn'
import { MailMessageViewer } from './mail-message-viewer'

const LABEL_OPTIONS: Array<{ id: MailLabelId; label: string }> = [
  { id: 'INBOX', label: 'Inbox' },
  { id: 'UNREAD', label: 'Unread' },
  { id: 'STARRED', label: 'Starred' },
  { id: 'SENT', label: 'Sent' },
  { id: 'DRAFT', label: 'Drafts' },
  { id: 'SPAM', label: 'Spam' },
  { id: 'TRASH', label: 'Trash' },
]

function parseSenderName(from: string): string {
  const match = /^"?([^"<]+)"?\s*<.+>$/.exec(from.trim())
  return match ? match[1].trim() : from
}

function formatShortDate(value: string): string {
  if (!value) {
    return ''
  }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }
  const now = new Date()
  const isToday = date.toDateString() === now.toDateString()
  if (isToday) {
    return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  }
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function isMailLabelId(value: string | null): value is MailLabelId {
  return LABEL_OPTIONS.some((option) => option.id === value)
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message
  }
  return fallback
}

export function GenerativeMailCard({
  block,
  onClear,
}: {
  block: AssistantMailListBlock
  onClear: () => void
}) {
  const { t } = useTranslation()
  const [messages, setMessages] = useState<MailSummary[]>(block.messages)
  const [queryInput, setQueryInput] = useState(block.query)
  const [activeQuery, setActiveQuery] = useState(block.query)
  const [activeLabel, setActiveLabel] = useState<MailLabelId | undefined>(
    isMailLabelId(block.labelId) ? block.labelId : undefined
  )
  const [nextPageToken, setNextPageToken] = useState<string | null>(block.nextPageToken)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [listError, setListError] = useState<string | null>(null)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedMessage, setSelectedMessage] = useState<MailDetail | null>(null)
  const [selectedThread, setSelectedThread] = useState<MailThread | null>(null)
  const [isLoadingMessage, setIsLoadingMessage] = useState(false)
  const [isLoadingThread, setIsLoadingThread] = useState(false)
  const [messageError, setMessageError] = useState<string | null>(null)
  const listRequestIdRef = useRef(0)
  const messageRequestIdRef = useRef(0)
  const threadRequestIdRef = useRef(0)
  const isListBusy = isRefreshing || isLoadingMore

  async function fetchList({
    query,
    labelId,
    pageToken,
    append,
  }: {
    query: string
    labelId: MailLabelId | undefined
    pageToken?: string
    append: boolean
  }) {
    const requestId = ++listRequestIdRef.current
    if (append) {
      setIsLoadingMore(true)
    } else {
      setIsRefreshing(true)
    }
    setListError(null)

    try {
      const response = await assistantApi.listMail({
        connectionId: block.connectionId,
        query,
        labelId,
        pageToken,
        maxResults: 20,
      })
      if (requestId !== listRequestIdRef.current) {
        return
      }
      setMessages((prev) => (append ? [...prev, ...response.messages] : response.messages))
      setActiveQuery(query)
      setActiveLabel(labelId)
      setNextPageToken(response.nextPageToken)
      if (!append) {
        messageRequestIdRef.current += 1
        threadRequestIdRef.current += 1
        setSelectedId(null)
        setSelectedMessage(null)
        setSelectedThread(null)
        setIsLoadingMessage(false)
        setIsLoadingThread(false)
        setMessageError(null)
      }
    } catch (error) {
      if (requestId !== listRequestIdRef.current) {
        return
      }
      setListError(getErrorMessage(error, t('Failed to fetch emails from Gmail.')))
    } finally {
      if (requestId === listRequestIdRef.current) {
        setIsRefreshing(false)
        setIsLoadingMore(false)
      }
    }
  }

  async function handleSelectMessage(summary: MailSummary) {
    const requestId = ++messageRequestIdRef.current
    threadRequestIdRef.current += 1
    setSelectedId(summary.id)
    setSelectedMessage(null)
    setSelectedThread(null)
    setMessageError(null)
    setIsLoadingMessage(true)
    setIsLoadingThread(false)

    try {
      const detail = await assistantApi.getMailMessage({
        connectionId: block.connectionId,
        messageId: summary.id,
      })
      if (requestId !== messageRequestIdRef.current) {
        return
      }
      setSelectedMessage(detail)
    } catch (error) {
      if (requestId !== messageRequestIdRef.current) {
        return
      }
      setMessageError(getErrorMessage(error, t('Failed to load this email from Gmail.')))
    } finally {
      if (requestId === messageRequestIdRef.current) {
        setIsLoadingMessage(false)
      }
    }
  }

  async function handleLoadThread(threadId: string) {
    const requestId = ++threadRequestIdRef.current
    setIsLoadingThread(true)
    setMessageError(null)

    try {
      const thread = await assistantApi.getMailThread({
        connectionId: block.connectionId,
        threadId,
      })
      if (requestId !== threadRequestIdRef.current) {
        return
      }
      setSelectedThread(thread)
    } catch (error) {
      if (requestId !== threadRequestIdRef.current) {
        return
      }
      setMessageError(getErrorMessage(error, t('Failed to load thread from Gmail.')))
    } finally {
      if (requestId === threadRequestIdRef.current) {
        setIsLoadingThread(false)
      }
    }
  }

  function handleSearchSubmit(event: React.FormEvent) {
    event.preventDefault()
    void fetchList({
      query: queryInput.trim(),
      labelId: activeLabel,
      append: false,
    })
  }

  function handleClearViewer() {
    messageRequestIdRef.current += 1
    threadRequestIdRef.current += 1
    setSelectedId(null)
    setSelectedMessage(null)
    setSelectedThread(null)
    setIsLoadingMessage(false)
    setIsLoadingThread(false)
    setMessageError(null)
  }

  return (
    <Card className="overflow-hidden border-border shadow-xs">
      <CardHeader className="border-b border-border bg-muted/20 pb-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
              <Mail className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <CardTitle className="truncate text-sm">{block.title}</CardTitle>
              <p className="truncate text-[11px] text-muted-foreground">{block.connectionName}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <Badge variant="outline" className="gap-1 text-[10px] font-medium">
              <ShieldCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
              {t('Live · Not stored')}
            </Badge>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-[11px]"
              disabled={isListBusy}
              onClick={() =>
                void fetchList({ query: activeQuery, labelId: activeLabel, append: false })
              }
            >
              {isRefreshing ? (
                <Loader2 className="mr-1 h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="mr-1 h-3 w-3" />
              )}
              {t('Refresh')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-[11px] text-muted-foreground hover:text-destructive"
              onClick={onClear}
            >
              <Trash2 className="mr-1 h-3 w-3" />
              {t('Clear')}
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <form onSubmit={handleSearchSubmit} className="relative flex-1 flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={queryInput}
                onChange={(event) => setQueryInput(event.target.value)}
                placeholder={t('Filter mail (e.g. from:alice invoice)...')}
                aria-label={t('Filter mail (e.g. from:alice invoice)...')}
                className="h-8 pl-8 text-xs"
              />
            </div>
            <Button type="submit" size="sm" variant="secondary" className="h-8 text-xs" disabled={isListBusy}>
              {t('Search')}
            </Button>
          </form>

          <div className="flex flex-wrap items-center gap-1">
            {LABEL_OPTIONS.map((option) => (
              <Button
                key={option.id}
                type="button"
                size="sm"
                variant={activeLabel === option.id ? 'default' : 'outline'}
                aria-pressed={activeLabel === option.id}
                className="h-7 px-2 text-[11px]"
                disabled={isListBusy}
                onClick={() =>
                  void fetchList({
                    query: queryInput.trim(),
                    labelId: option.id,
                    append: false,
                  })
                }
              >
                {t(option.label)}
              </Button>
            ))}
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-3">
        {listError && (
          <div
            role="alert"
            className="mb-3 rounded-md border border-destructive/30 bg-destructive/5 p-2.5 text-xs text-destructive"
          >
            {listError}
          </div>
        )}

        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
          <div className="flex flex-col gap-2">
            {messages.length === 0 ? (
              <div className="flex min-h-[200px] flex-col items-center justify-center rounded-md border border-dashed border-border p-6 text-center">
                <Mail className="mb-2 h-5 w-5 text-muted-foreground/60" />
                <p className="text-xs font-medium text-foreground">{t('No emails found')}</p>
                <p className="text-[11px] text-muted-foreground">
                  {t('Try adjusting your search filter or switching labels.')}
                </p>
              </div>
            ) : (
              <div className="max-h-[520px] divide-y divide-border overflow-y-auto rounded-md border border-border">
                {messages.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={selectedId === item.id ? 'true' : undefined}
                    onClick={() => void handleSelectMessage(item)}
                    className={cn(
                      'flex w-full flex-col gap-1 px-3 py-2.5 text-left transition-colors hover:bg-muted/60 cursor-pointer',
                      selectedId === item.id && 'bg-primary/5 hover:bg-primary/10'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {item.isUnread && (
                          <span
                            role="img"
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                            aria-label={t('Unread')}
                          />
                        )}
                        <span
                          className={cn(
                            'truncate text-xs text-foreground',
                            item.isUnread ? 'font-semibold' : 'font-medium'
                          )}
                        >
                          {parseSenderName(item.from)}
                        </span>
                      </div>
                      <span className="shrink-0 text-[10px] text-muted-foreground">
                        {formatShortDate(item.date)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <p
                        className={cn(
                          'truncate text-xs',
                          item.isUnread ? 'font-medium text-foreground' : 'text-foreground/85'
                        )}
                      >
                        {item.subject || t('(No subject)')}
                      </p>
                      {item.hasAttachments && (
                        <Paperclip
                          className="h-3 w-3 shrink-0 text-muted-foreground"
                          aria-label={t('Has attachments')}
                        />
                      )}
                    </div>

                    {item.snippet && (
                      <p className="line-clamp-2 text-[11px] text-muted-foreground">{item.snippet}</p>
                    )}
                  </button>
                ))}
              </div>
            )}

            {nextPageToken && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full text-xs"
                disabled={isListBusy}
                onClick={() =>
                  void fetchList({
                    query: activeQuery,
                    labelId: activeLabel,
                    pageToken: nextPageToken,
                    append: true,
                  })
                }
              >
                {isLoadingMore && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                {t('Load more emails')}
              </Button>
            )}
          </div>

          <MailMessageViewer
            message={selectedMessage}
            thread={selectedThread}
            isLoading={isLoadingMessage}
            isLoadingThread={isLoadingThread}
            error={messageError}
            onLoadThread={(threadId) => void handleLoadThread(threadId)}
            onClose={handleClearViewer}
          />
        </div>
      </CardContent>
    </Card>
  )
}
