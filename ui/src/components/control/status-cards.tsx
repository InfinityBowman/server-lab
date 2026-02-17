import { useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { InfoTip } from '@/components/ui/info-tip'
import { api } from '@/hooks/use-api'

interface HealthData {
  status: string
  instanceId: string
  uptime: number
  stack: {
    framework: string
    orm: string
    database: string
  }
}

export function StatusCards() {
  const [health, setHealth] = useState<HealthData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    const poll = async () => {
      try {
        const data = await api<HealthData>('/api/health')
        setHealth(data)
        setError(false)
      } catch {
        setHealth(null)
        setError(true)
      } finally {
        setLoading(false)
      }
    }
    poll()
    const id = setInterval(poll, 5000)
    return () => clearInterval(id)
  }, [])

  if (loading) {
    return (
      <Card>
        <CardHeader><CardTitle className="text-sm font-medium">App Status</CardTitle></CardHeader>
        <CardContent><Skeleton className="h-16 w-full" /></CardContent>
      </Card>
    )
  }

  if (error || !health) {
    return (
      <Card>
        <CardHeader><CardTitle className="text-sm font-medium">App Status</CardTitle></CardHeader>
        <CardContent>
          <Badge variant="secondary" className="bg-red-600/10 text-red-600">
            Unreachable
          </Badge>
          <p className="text-xs text-muted-foreground mt-2">Start the Docker stack to connect.</p>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader><CardTitle className="text-sm font-medium">App Status</CardTitle></CardHeader>
      <CardContent className="space-y-2 text-xs">
        <div className="flex items-center gap-2">
          <Badge className="bg-green-600 hover:bg-green-700 text-white">Healthy</Badge>
          <span className="text-muted-foreground flex items-center gap-1">Instance: {health.instanceId} <InfoTip text="Each app process gets a random ID at startup. In multi-instance mode, you'll see different IDs proving requests hit different replicas." /></span>
        </div>
        <div className="grid grid-cols-3 gap-2 text-muted-foreground">
          <div>
            <span className="block font-medium text-foreground">{health.stack.framework}</span>
            Framework
          </div>
          <div>
            <span className="block font-medium text-foreground">{health.stack.orm}</span>
            ORM
          </div>
          <div>
            <span className="block font-medium text-foreground">{health.stack.database}</span>
            Database
          </div>
        </div>
        <p className="text-muted-foreground flex items-center gap-1">Uptime: {health.uptime}s <InfoTip text="Seconds since the Node.js process started. Resets on container restart — useful for spotting rolling updates." /></p>
      </CardContent>
    </Card>
  )
}
