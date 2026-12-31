import { useEffect, useRef, useState } from 'react'
import { Loader2, Mail, Send, ShieldCheck, Sparkles, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/components/layout/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  assistantApi,
  type AssistantPromptResponse,
  type AssistantUiBlock,
} from '@/lib/api/assistant'
import { useAuth } from '@/lib/auth/auth-context'
import {
  MailConnectionPickerCard,
  MailConnectionRequiredCard,
} from './components/connection-blocks'
import { GenerativeMailCard } from './components/generative-mail-card'

interface EphemeralEntry {
  id: string
  prompt: string
  response: AssistantPromptResponse
}

const SUGGESTION_PROMPTS = [
  'Open mail',
  'Show unread emails',
  'Show starred mail',
  'Show emails with attachments',
  'Open sent mail',
]

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message
  }
  return fallback
}

function createEntryId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export default function AssistantPage() {
  const { t } = useTranslation()
  const { currentProject } = useAuth()
  const [promptInput, setPromptInput] = useState('')
  const [entries, setEntries] = useState<EphemeralEntry[]>([])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const previousProjectIdRef = useRef<string | undefined>(currentProject?.id)

  // Clear ephemeral mail data only when switching between loaded projects.
  useEffect(() => {
    const previousProjectId = previousProjectIdRef.current
    const nextProjectId = currentProject?.id
    if (previousProjectId !== undefined && nextProjectId !== undefined && previousProjectId !== nextProjectId) {
      setEntries([])
      setSubmitError(null)
    }
    previousProjectIdRef.current = nextProjectId
  }, [currentProject?.id])

  async function runPrompt({
    prompt,
    connectionId,
  }: {
    prompt: string
    connectionId?: string
  }) {
    const trimmed = prompt.trim()
    if (!trimmed) {
      return
    }

    setIsSubmitting(true)
    setSubmitError(null)

    try {
      const response = await assistantApi.sendPrompt({
        prompt: trimmed,
        connectionId,
      })
      setEntries((prev) => [
        ...prev,
        {
          id: createEntryId(),
          prompt: trimmed,
          response,
        },
      ])
      setPromptInput('')
    } catch (error) {
      setSubmitError(getErrorMessage(error, t('Failed to process your prompt.')))
    } finally {
      setIsSubmitting(false)
    }
  }

  function handleFormSubmit(event: React.FormEvent) {
    event.preventDefault()
    void runPrompt({ prompt: promptInput })
  }

  function handleClearBlock(entryId: string, blockIndex: number) {
    setEntries((prev) =>
      prev
        .map((entry) => {
          if (entry.id !== entryId) {
            return entry
          }
          const remaining = entry.response.uiBlocks.filter((_, index) => index !== blockIndex)
          return {
            ...entry,
            response: {
              ...entry.response,
              uiBlocks: remaining,
            },
          }
        })
    )
  }

  function handleClearAll() {
    setEntries([])
    setSubmitError(null)
  }

  function renderUiBlock({
    entryId,
    block,
    blockIndex,
  }: {
    entryId: string
    block: AssistantUiBlock
    blockIndex: number
  }) {
    switch (block.type) {
      case 'mail_list':
        return (
          <GenerativeMailCard
            key={`${entryId}-${blockIndex}`}
            block={block}
            onClear={() => handleClearBlock(entryId, blockIndex)}
          />
        )
      case 'mail_connection_required':
        return (
          <MailConnectionRequiredCard
            key={`${entryId}-${blockIndex}`}
            block={block}
          />
        )
      case 'mail_connection_picker':
        return (
          <MailConnectionPickerCard
            key={`${entryId}-${blockIndex}`}
            block={block}
            disabled={isSubmitting}
            onSelect={(connectionId) =>
              void runPrompt({
                prompt: block.originalPrompt,
                connectionId,
              })
            }
          />
        )
    }
  }

  return (
    <div className="flex flex-col gap-6 pb-8">
      <PageHeader
        title={t('Assistant')}
        description={t(
          'Prompt Inboxfm to open and inspect live data in generative UI without storing emails on the server.'
        )}
        actions={
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="gap-1.5 py-1 text-xs font-medium">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              {t('Zero server mail storage')}
            </Badge>
            {entries.length > 0 && (
              <Button type="button" variant="outline" size="sm" onClick={handleClearAll}>
                <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                {t('Clear session')}
              </Button>
            )}
          </div>
        }
      />

      <Card className="border-border shadow-xs">
        <CardContent className="p-4 space-y-3">
          <form onSubmit={handleFormSubmit} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Sparkles className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" />
              <Input
                value={promptInput}
                onChange={(event) => setPromptInput(event.target.value)}
                placeholder={t('Ask Inboxfm, e.g. "open mail" or "show unread emails from alice"...')}
                aria-label={t('Ask Inboxfm, e.g. "open mail" or "show unread emails from alice"...')}
                className="pl-9 text-sm"
                disabled={isSubmitting}
              />
            </div>
            <Button type="submit" disabled={isSubmitting || !promptInput.trim()}>
              {isSubmitting ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : (
                <Send className="mr-1.5 h-4 w-4" />
              )}
              {t('Run')}
            </Button>
          </form>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-muted-foreground">{t('Try:')}</span>
            {SUGGESTION_PROMPTS.map((suggestion) => (
              <Button
                key={suggestion}
                type="button"
                variant="outline"
                size="sm"
                disabled={isSubmitting}
                className="h-7 rounded-full px-2.5 text-[11px]"
                onClick={() => void runPrompt({ prompt: suggestion })}
              >
                <Mail className="mr-1 h-3 w-3 text-muted-foreground" />
                {t(suggestion)}
              </Button>
            ))}
          </div>

          {submitError && (
            <div
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
            >
              {submitError}
            </div>
          )}
        </CardContent>
      </Card>

      {entries.length === 0 ? (
        <Card className="border-dashed bg-muted/10">
          <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Mail className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-semibold text-foreground">
              {t('Prompt to open your live inbox')}
            </h3>
            <p className="max-w-md text-xs text-muted-foreground">
              {t(
                'Type "open mail" above. Messages are fetched straight from your connected Gmail account into this view and disappear when you clear or leave the page.'
              )}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {entries.map((entry) => (
            <section key={entry.id} className="space-y-3">
              <div className="flex justify-end">
                <div className="max-w-xl rounded-lg bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground shadow-xs">
                  {entry.prompt}
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-foreground">
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" />
                  <span>{entry.response.assistantMessage}</span>
                  <Badge variant="secondary" className="text-[10px] font-normal">
                    {entry.response.mode === 'ai'
                      ? t('AI router')
                      : t('Direct intent')}
                  </Badge>
                </div>

                {entry.response.uiBlocks.map((block, blockIndex) =>
                  renderUiBlock({
                    entryId: entry.id,
                    block,
                    blockIndex,
                  })
                )}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
