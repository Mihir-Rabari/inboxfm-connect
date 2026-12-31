import { ArrowRight, KeyRound, MailWarning } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type {
  AssistantMailConnectionPickerBlock,
  AssistantMailConnectionRequiredBlock,
} from '@/lib/api/assistant'

export function MailConnectionRequiredCard({
  block,
}: {
  block: AssistantMailConnectionRequiredBlock
}) {
  const { t } = useTranslation()

  return (
    <Card className="border-dashed">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary/10 text-primary">
            <MailWarning className="h-4 w-4" />
          </div>
          <div>
            <CardTitle className="text-sm">{t('Connect Gmail to view mail')}</CardTitle>
            <CardDescription className="text-xs">
              {t('Emails are fetched live on demand and never stored on the server.')}
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">{block.message}</p>
        <Button asChild size="sm">
          <Link to="/connections/new">
            {t('Connect Gmail')}
            <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  )
}

export function MailConnectionPickerCard({
  block,
  onSelect,
  disabled,
}: {
  block: AssistantMailConnectionPickerBlock
  onSelect: (connectionId: string) => void
  disabled?: boolean
}) {
  const { t } = useTranslation()

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">{t('Choose a Gmail account')}</CardTitle>
        <CardDescription className="text-xs">
          {t('Select which connected inbox to open live.')}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2 sm:grid-cols-2">
        {block.connections.map((conn) => (
          <button
            key={conn.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(conn.id)}
            className="flex items-center justify-between rounded-md border border-border bg-card p-3 text-left transition-colors hover:border-primary/50 hover:bg-muted/50 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                <KeyRound className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-foreground">{conn.displayName}</p>
                <p className="truncate text-[11px] text-muted-foreground">{t('Gmail')}</p>
              </div>
            </div>
            <Badge variant="outline" className="ml-2 shrink-0 text-[10px]">
              {conn.status}
            </Badge>
          </button>
        ))}
      </CardContent>
    </Card>
  )
}
