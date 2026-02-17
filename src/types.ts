export interface User {
  id: number
  name: string
  email: string
  createdAt: Date
}

export interface Post {
  id: number
  title: string
  body: string
  authorId: number
  createdAt: Date
}

export interface Comment {
  id: number
  body: string
  postId: number
  authorId: number
  createdAt: Date
}

export interface FeedItem {
  postId: number
  title: string
  body: string
  authorName: string
  authorEmail: string
  commentCount: number
  createdAt: Date
}

export interface Repository {
  createUser(data: { name: string; email: string }): Promise<User>
  getUser(id: number): Promise<User | null>
  listUsers(limit?: number, offset?: number): Promise<User[]>

  createPost(data: { title: string; body: string; authorId: number }): Promise<Post>
  getPost(id: number): Promise<Post | null>

  createComment(data: { body: string; postId: number; authorId: number }): Promise<Comment>

  getFeed(limit?: number): Promise<FeedItem[]>

  close(): Promise<void>
  runMigrations(): Promise<void>
  seed(count?: number): Promise<void>
}

export interface FrameworkAdapter {
  start(port: number, repo: Repository): Promise<void>
  stop(): Promise<void>
}
