import { useState, useEffect, useRef, useCallback } from 'react'

export function useSSE(url: string | null) {
  const [lines, setLines] = useState<string[]>([])
  const [connected, setConnected] = useState(false)
  const [done, setDone] = useState(false)
  const esRef = useRef<EventSource | null>(null)

  const connect = useCallback(() => {
    if (!url) return
    setLines([])
    setDone(false)

    const es = new EventSource(url)
    esRef.current = es

    es.onopen = () => setConnected(true)
    es.onmessage = (e) => setLines((prev) => [...prev, e.data])
    es.addEventListener('done', () => {
      setDone(true)
      setConnected(false)
      es.close()
    })
    es.onerror = () => {
      setConnected(false)
      es.close()
    }
  }, [url])

  const disconnect = useCallback(() => {
    esRef.current?.close()
    esRef.current = null
    setConnected(false)
  }, [])

  useEffect(() => {
    connect()
    return disconnect
  }, [connect, disconnect])

  return { lines, connected, done, disconnect }
}
