import { useEffect, useState } from 'react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { InfoTip } from '@/components/ui/info-tip'
import { api, postApi } from '@/hooks/use-api'

interface StackConfig {
  framework: string
  orm: string
  database: string
}

export function StackSelector() {
  const [stack, setStack] = useState<StackConfig>({
    framework: 'fastify',
    orm: 'drizzle',
    database: 'postgres',
  })

  useEffect(() => {
    api<StackConfig>('/api/stack').then(setStack).catch(() => {})
  }, [])

  const update = async (field: keyof StackConfig, value: string) => {
    const updated = await postApi<StackConfig>('/api/stack', { [field]: value })
    setStack(updated)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-medium">Stack Configuration</CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-3 gap-3">
        <div className="space-y-1.5">
          <label className="text-xs text-muted-foreground flex items-center gap-1">Framework <InfoTip text="The HTTP framework that handles incoming requests. Express is the most popular, Fastify is optimized for speed with schema-based validation, and Hono is an ultralight framework built on Web Standards." /></label>
          <Select value={stack.framework} onValueChange={(v) => update('framework', v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="express">Express</SelectItem>
              <SelectItem value="fastify">Fastify</SelectItem>
              <SelectItem value="hono">Hono</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs text-muted-foreground flex items-center gap-1">ORM <InfoTip text="Object-Relational Mapper — translates between your code and SQL queries. Drizzle is a lightweight, SQL-like TypeScript ORM. Prisma uses a schema-first approach with its own query engine." /></label>
          <Select value={stack.orm} onValueChange={(v) => update('orm', v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="drizzle">Drizzle</SelectItem>
              <SelectItem value="prisma">Prisma</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs text-muted-foreground flex items-center gap-1">Database <InfoTip text="Postgres is a full-featured client-server relational database. SQLite is an embedded database that stores everything in a single file — no server process needed." /></label>
          <Select value={stack.database} onValueChange={(v) => update('database', v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="postgres">Postgres</SelectItem>
              <SelectItem value="sqlite">SQLite</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardContent>
    </Card>
  )
}
