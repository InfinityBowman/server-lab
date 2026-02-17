import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { InfoTip } from '@/components/ui/info-tip'
import { postApi } from '@/hooks/use-api'
import type { Container } from '@/hooks/use-docker-status'

interface Props {
  containers: Container[]
  loading: boolean
  onRefresh: () => void
}

export function DockerControls({ containers, loading, onRefresh }: Props) {
  const [busy, setBusy] = useState<string | null>(null)

  const run = async (action: string, endpoint: string) => {
    setBusy(action)
    try {
      await postApi(endpoint)
      onRefresh()
    } catch {
      // errors are shown via container state
    } finally {
      setBusy(null)
    }
  }

  const hasContainers = containers.length > 0
  const isRunning = containers.some((c) => c.State === 'running')

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-medium flex items-center gap-1.5">Docker Controls <InfoTip text="Docker containers package your app and its dependencies into isolated, reproducible environments. Compose orchestrates multiple containers (app, database, load balancer) together." /></CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() => run('up', '/api/docker/up')}
            disabled={busy !== null}
          >
            {busy === 'up' ? 'Starting...' : 'Start'}
          </Button>
          <InfoTip text="Launches a single app instance + Postgres database using docker compose up." />
          <Button
            size="sm"
            variant="secondary"
            onClick={() => run('multi', '/api/docker/multi')}
            disabled={busy !== null}
          >
            {busy === 'multi' ? 'Starting...' : 'Start Multi'}
          </Button>
          <InfoTip text="Launches 3 app replicas behind an nginx load balancer. Requests are distributed round-robin across instances." />
          <Button
            size="sm"
            variant="secondary"
            onClick={() => run('rebuild', '/api/docker/rebuild')}
            disabled={busy !== null || !hasContainers}
          >
            {busy === 'rebuild' ? 'Rebuilding...' : 'Rebuild'}
          </Button>
          <InfoTip text="Rebuilds the app container image with the current stack config without recreating the database volume, so your data is preserved." />
          <Button
            size="sm"
            variant="destructive"
            onClick={() => run('down', '/api/docker/down')}
            disabled={busy !== null || !hasContainers}
          >
            {busy === 'down' ? 'Stopping...' : 'Stop'}
          </Button>
        </div>

        <div className="space-y-2">
          <p className="text-xs text-muted-foreground font-medium">Containers</p>
          {loading ? (
            <div className="space-y-1.5">
              <Skeleton className="h-6 w-full" />
              <Skeleton className="h-6 w-full" />
            </div>
          ) : !hasContainers ? (
            <p className="text-xs text-muted-foreground">No containers running</p>
          ) : (
            <div className="space-y-1.5">
              {containers.map((c) => (
                <div key={c.Name} className="flex items-center justify-between text-xs">
                  <span className="font-mono truncate mr-2">{c.Service || c.Name}</span>
                  <Badge
                    variant={c.State === 'running' ? 'default' : 'secondary'}
                    className={
                      c.State === 'running'
                        ? 'bg-green-600 hover:bg-green-700 text-white'
                        : c.State === 'exited'
                          ? 'bg-red-600 hover:bg-red-700 text-white'
                          : ''
                    }
                  >
                    {c.State}
                  </Badge>
                </div>
              ))}
            </div>
          )}
          {isRunning && (
            <p className="text-xs text-green-600">
              Stack is running
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
