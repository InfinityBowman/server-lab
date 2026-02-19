import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { TooltipProvider } from '@/components/ui/tooltip'
import { StackSelector } from '@/components/control/stack-selector'
import { DockerControls } from '@/components/control/docker-controls'
import { StatusCards } from '@/components/control/status-cards'
import { ScenarioLauncher } from '@/components/control/scenario-launcher'
import { SeedControls } from '@/components/control/seed-controls'
import { ResultsList } from '@/components/results/results-list'
import { LogViewer } from '@/components/logs/log-viewer'
import { ChaosWorkbench } from '@/components/chaos/chaos-workbench'
import { useDockerStatus } from '@/hooks/use-docker-status'

export default function App() {
  const { containers, loading, refresh } = useDockerStatus()

  return (
    <TooltipProvider delayDuration={200}>
      <div className="min-h-screen bg-background">
        <header className="border-b px-6 py-3">
          <h1 className="text-lg font-semibold tracking-tight">ServerForge</h1>
          <p className="text-xs text-muted-foreground">Dashboard Control Panel</p>
        </header>

        <main className="mx-auto max-w-6xl p-6">
          <Tabs defaultValue="control">
            <TabsList>
              <TabsTrigger value="control">Control</TabsTrigger>
              <TabsTrigger value="chaos">Chaos</TabsTrigger>
              <TabsTrigger value="results">Results</TabsTrigger>
              <TabsTrigger value="logs">Logs</TabsTrigger>
            </TabsList>

            <TabsContent value="control" className="space-y-4 mt-4" forceMount>
              <div className="grid gap-4 md:grid-cols-2">
                <StackSelector />
                <StatusCards />
              </div>
              <DockerControls
                containers={containers}
                loading={loading}
                onRefresh={refresh}
              />
              <div className="grid gap-4 md:grid-cols-2">
                <SeedControls />
              </div>
              <ScenarioLauncher />
            </TabsContent>

            <TabsContent value="chaos" className="mt-4" forceMount>
              <ChaosWorkbench />
            </TabsContent>

            <TabsContent value="results" className="mt-4" forceMount>
              <ResultsList />
            </TabsContent>

            <TabsContent value="logs" className="mt-4" forceMount>
              <LogViewer />
            </TabsContent>
          </Tabs>
        </main>
      </div>
    </TooltipProvider>
  )
}
