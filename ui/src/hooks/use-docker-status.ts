import { useState, useEffect, useCallback } from 'react'
import { api } from './use-api'

export interface Container {
  Name: string
  State: string
  Status: string
  Service: string
}

export function useDockerStatus(intervalMs = 3000) {
  const [containers, setContainers] = useState<Container[]>([])
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const data = await api<{ containers: Container[] }>('/api/docker/status')
      setContainers(data.containers)
    } catch {
      setContainers([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh()
    const id = setInterval(refresh, intervalMs)
    return () => clearInterval(id)
  }, [refresh, intervalMs])

  return { containers, loading, refresh }
}
