import Database from 'better-sqlite3'
import { app } from 'electron'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { SearchHit, Session, Utterance } from '../shared/types'

let db: Database.Database | null = null

function cosine(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length)
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  if (na === 0 || nb === 0) return 0
  return dot / (Math.sqrt(na) * Math.sqrt(nb))
}

export function openDb(): Database.Database {
  if (db) return db
  const dir = app.getPath('userData')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  db = new Database(join(dir, 'memory.sqlite'))
  db.pragma('journal_mode = WAL')
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      world_name TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS utterances (
      id INTEGER PRIMARY KEY,
      session_id INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      text TEXT NOT NULL,
      embedding TEXT,
      FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
    );
  `)
  return db
}

export function createSession(worldName: string): Session {
  const startedAt = new Date().toISOString()
  const result = openDb()
    .prepare('INSERT INTO sessions (started_at, world_name) VALUES (?, ?)')
    .run(startedAt, worldName)
  return {
    id: Number(result.lastInsertRowid),
    startedAt,
    endedAt: null,
    worldName,
  }
}

export function endSession(id: number): void {
  openDb()
    .prepare('UPDATE sessions SET ended_at = ? WHERE id = ? AND ended_at IS NULL')
    .run(new Date().toISOString(), id)
}

export function getSession(id: number): Session | null {
  const row = openDb()
    .prepare(
      'SELECT id, started_at as startedAt, ended_at as endedAt, world_name as worldName FROM sessions WHERE id = ?',
    )
    .get(id) as Session | undefined
  return row ?? null
}

export function listSessions(): Session[] {
  return openDb()
    .prepare(
      'SELECT id, started_at as startedAt, ended_at as endedAt, world_name as worldName FROM sessions ORDER BY id DESC',
    )
    .all() as Session[]
}

export function insertUtterance(
  sessionId: number,
  text: string,
  embedding: number[] | null,
): Utterance {
  const createdAt = new Date().toISOString()
  const result = openDb()
    .prepare(
      'INSERT INTO utterances (session_id, created_at, text, embedding) VALUES (?, ?, ?, ?)',
    )
    .run(sessionId, createdAt, text, embedding ? JSON.stringify(embedding) : null)
  return {
    id: Number(result.lastInsertRowid),
    sessionId,
    createdAt,
    text,
  }
}

export function listUtterances(sessionId: number): Utterance[] {
  return openDb()
    .prepare(
      `SELECT id, session_id as sessionId, created_at as createdAt, text
       FROM utterances WHERE session_id = ? ORDER BY id ASC`,
    )
    .all(sessionId) as Utterance[]
}

export function recentUtterances(limit = 40): Utterance[] {
  return openDb()
    .prepare(
      `SELECT id, session_id as sessionId, created_at as createdAt, text
       FROM utterances ORDER BY id DESC LIMIT ?`,
    )
    .all(limit)
    .reverse() as Utterance[]
}

export function searchByEmbedding(query: number[], limit = 8): SearchHit[] {
  const rows = openDb()
    .prepare(
      `SELECT u.id, u.session_id as sessionId, u.created_at as createdAt, u.text,
              u.embedding, s.world_name as worldName
       FROM utterances u
       JOIN sessions s ON s.id = u.session_id
       WHERE u.embedding IS NOT NULL`,
    )
    .all() as Array<Utterance & { embedding: string; worldName: string }>

  return rows
    .map((row) => {
      let vector: number[] = []
      try {
        vector = JSON.parse(row.embedding) as number[]
      } catch {
        vector = []
      }
      return {
        utterance: {
          id: row.id,
          sessionId: row.sessionId,
          createdAt: row.createdAt,
          text: row.text,
        },
        worldName: row.worldName,
        score: cosine(query, vector),
      }
    })
    .filter((hit) => hit.score > 0.2)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}

export function keywordSearch(query: string, limit = 20): SearchHit[] {
  const like = `%${query}%`
  const rows = openDb()
    .prepare(
      `SELECT u.id, u.session_id as sessionId, u.created_at as createdAt, u.text,
              s.world_name as worldName
       FROM utterances u
       JOIN sessions s ON s.id = u.session_id
       WHERE u.text LIKE ?
       ORDER BY u.id DESC
       LIMIT ?`,
    )
    .all(like, limit) as Array<Utterance & { worldName: string }>

  return rows.map((row) => ({
    utterance: {
      id: row.id,
      sessionId: row.sessionId,
      createdAt: row.createdAt,
      text: row.text,
    },
    worldName: row.worldName,
    score: 1,
  }))
}

export function deleteSession(id: number): void {
  const database = openDb()
  database.prepare('DELETE FROM utterances WHERE session_id = ?').run(id)
  database.prepare('DELETE FROM sessions WHERE id = ?').run(id)
}

export function deleteAll(): void {
  const database = openDb()
  database.exec('DELETE FROM utterances; DELETE FROM sessions;')
}
