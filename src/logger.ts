export const INSTANCE_ID = process.env.INSTANCE_ID || `inst-${Math.random().toString(36).slice(2, 8)}`

type Level = 'info' | 'warn' | 'error' | 'debug'

export function log(level: Level, message: string, data?: Record<string, unknown>) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    instanceId: INSTANCE_ID,
    message,
    ...data,
  }
  const line = JSON.stringify(entry)
  if (level === 'error') {
    console.error(line)
  } else {
    console.log(line)
  }
}
