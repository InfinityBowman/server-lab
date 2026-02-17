import { mixedWorkload } from './helpers.js'

export const options = {
  stages: [
    { duration: '10s', target: 10 },
    { duration: '10s', target: 200 },
    { duration: '20s', target: 200 },
    { duration: '10s', target: 10 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.05'],
  },
}

export default function () {
  mixedWorkload()
}
