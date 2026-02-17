import http from 'k6/http'
import { check } from 'k6'

const BASE_URL = __ENV.BASE_URL || 'http://app:3000'

export function getFeed() {
  const res = http.get(`${BASE_URL}/feed?limit=50`)
  check(res, { 'feed 200': (r) => r.status === 200 })
  return res
}

export function getUsers() {
  const res = http.get(`${BASE_URL}/users?limit=20`)
  check(res, { 'users 200': (r) => r.status === 200 })
  return res
}

export function createUser() {
  const payload = JSON.stringify({
    name: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    email: `${Math.random().toString(36).slice(2, 8)}@test.com`,
  })
  const res = http.post(`${BASE_URL}/users`, payload, {
    headers: { 'Content-Type': 'application/json' },
  })
  check(res, { 'create user 200': (r) => r.status === 200 })
  return res
}

export function createPost(authorId) {
  const payload = JSON.stringify({
    title: `Post ${Date.now()}`,
    body: 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.',
    authorId: authorId || 1,
  })
  const res = http.post(`${BASE_URL}/posts`, payload, {
    headers: { 'Content-Type': 'application/json' },
  })
  check(res, { 'create post 200': (r) => r.status === 200 })
  return res
}

export function healthCheck() {
  const res = http.get(`${BASE_URL}/health`)
  check(res, { 'health 200': (r) => r.status === 200 })
  return res
}

// Weighted random selection: 60% feed, 20% users, 10% create user, 10% create post
export function mixedWorkload() {
  const rand = Math.random()
  if (rand < 0.6) {
    return getFeed()
  } else if (rand < 0.8) {
    return getUsers()
  } else if (rand < 0.9) {
    return createUser()
  } else {
    return createPost(1)
  }
}
