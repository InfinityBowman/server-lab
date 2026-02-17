export interface K6Metrics {
  httpReqs: number
  reqsPerSec: number
  avgDuration: string
  p50: string
  p95: string
  p99: string
  errorRate: string
}

export function parseK6Output(text: string): K6Metrics | null {
  try {
    // http_reqs line: "http_reqs....: 18136  1812.7/s"
    const httpReqsMatch = text.match(/http_reqs[\s.]+:\s+(\d+)\s+([\d.]+)\/s/)
    if (!httpReqsMatch) return null

    // Try custom stats format first: p(50)=...p(95)=...p(99)=...
    const customDuration = text.match(
      /http_req_duration[\s.]+:.*?avg=([\d.]+[µm]?s).*?p\(50\)=([\d.]+[µm]?s).*?p\(95\)=([\d.]+[µm]?s).*?p\(99\)=([\d.]+[µm]?s)/,
    )

    // Fall back to default k6 format: avg=... med=... p(90)=... p(95)=...
    const defaultDuration = text.match(
      /http_req_duration[\s.]+:.*?avg=([\d.]+[µm]?s).*?med=([\d.]+[µm]?s).*?p\(90\)=([\d.]+[µm]?s).*?p\(95\)=([\d.]+[µm]?s)/,
    )

    // error rate: "http_req_failed....: 0.00%  0 out of 18136"
    const failedMatch = text.match(/http_req_failed[\s.]+:\s+([\d.]+%)/)

    let avgDuration = 'N/A'
    let p50 = 'N/A'
    let p95 = 'N/A'
    let p99 = 'N/A'

    if (customDuration) {
      avgDuration = customDuration[1]
      p50 = customDuration[2]
      p95 = customDuration[3]
      p99 = customDuration[4]
    } else if (defaultDuration) {
      avgDuration = defaultDuration[1]
      p50 = defaultDuration[2] // med ≈ p50
      p95 = defaultDuration[4]
      p99 = 'N/A' // not available in default format
    }

    return {
      httpReqs: parseInt(httpReqsMatch[1], 10),
      reqsPerSec: parseFloat(httpReqsMatch[2]),
      avgDuration,
      p50,
      p95,
      p99,
      errorRate: failedMatch?.[1] ?? 'N/A',
    }
  } catch {
    return null
  }
}
