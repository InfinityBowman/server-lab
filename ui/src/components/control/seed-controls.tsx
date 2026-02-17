import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { InfoTip } from '@/components/ui/info-tip'
import { postApi } from '@/hooks/use-api'
import { toast } from 'sonner'

export function SeedControls() {
  const [count, setCount] = useState(100)
  const [seeding, setSeeding] = useState(false)

  const seed = async () => {
    setSeeding(true)
    try {
      const data = await postApi<{ seeded: number }>('/api/seed', { count })
      toast.success(`Seeded ${data.seeded} records`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Seed failed')
    } finally {
      setSeeding(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-medium flex items-center gap-1.5">Seed Data <InfoTip text="Generates fake users, posts, and comments using Faker.js. Each count splits into ~10% users, ~30% posts (with 2 paragraphs of body text), and ~60% comments. Approximate disk usage: 100 records ≈ 50 KB, 1,000 ≈ 500 KB, 10,000 ≈ 5 MB, 100,000 ≈ 50 MB. Load tests need realistic data volumes — query performance with 10 rows vs 10,000 rows can be very different." /></CardTitle>
      </CardHeader>
      <CardContent className="flex items-end gap-3">
        <div className="space-y-1.5">
          <label className="text-xs text-muted-foreground">Record count</label>
          <input
            type="number"
            min={1}
            max={100000}
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
            className="flex h-9 w-28 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>
        <Button size="sm" onClick={seed} disabled={seeding}>
          {seeding ? 'Seeding...' : 'Seed'}
        </Button>
      </CardContent>
    </Card>
  )
}
