import { app } from 'electron'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Persistent key/value store backing the renderer's Zustand `persist`.
 *
 * Why this is more than readFile/writeFile:
 * - The old implementation returned `{}` on ANY read error. On Windows a read
 *   can fail transiently (EPERM while the file is being replaced by a rename,
 *   EBUSY while an antivirus scans it). The renderer then hydrated with
 *   defaults and its first `set()` overwrote the real profile — playlists,
 *   favorites and settings were wiped while songs survived (re-scanned from disk).
 * - Now the store is loaded once into memory, read errors are retried, a
 *   corrupt/unreadable file falls back to a backup, and if the real file exists
 *   but can't be read, writes are blocked for the session so it's never clobbered.
 * - Writes are debounced and skipped when the value didn't change (the player's
 *   250ms progress tick used to rewrite ~500KB to disk 4 times per second).
 */

type StoreData = Record<string, string>

const FLUSH_DELAY_MS = 800
const MAX_SNAPSHOTS = 7

let cache: StoreData | null = null
let writesBlocked = false
let flushTimer: NodeJS.Timeout | null = null

const storeFile = () => join(app.getPath('userData'), 'app-store.json')
const backupFile = () => `${storeFile()}.bak`
const snapshotDir = () => join(app.getPath('userData'), 'store-backups')

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

function errCode(err: unknown): string | undefined {
  return (err as NodeJS.ErrnoException)?.code
}

type ReadResult =
  | { ok: true; data: StoreData }
  | { ok: false; reason: 'missing' | 'corrupt' | 'unreadable' }

function tryReadFile(path: string, retries: number): ReadResult {
  for (let attempt = 0; ; attempt++) {
    let raw: string
    try {
      raw = readFileSync(path, 'utf8')
    } catch (err) {
      if (errCode(err) === 'ENOENT') return { ok: false, reason: 'missing' }
      if (attempt < retries) { sleepSync(100); continue }
      console.error(`[store] could not read ${path}:`, err)
      return { ok: false, reason: 'unreadable' }
    }
    try {
      const parsed = JSON.parse(raw) as unknown
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { ok: true, data: parsed as StoreData }
      }
    } catch { /* fall through */ }
    console.error(`[store] ${path} is corrupt`)
    return { ok: false, reason: 'corrupt' }
  }
}

function listSnapshots(): string[] {
  try {
    return readdirSync(snapshotDir())
      .filter((f) => /^app-store-\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .sort()
      .reverse()
      .map((f) => join(snapshotDir(), f))
  } catch {
    return []
  }
}

function loadFromBackups(): StoreData | null {
  for (const path of [backupFile(), ...listSnapshots()]) {
    const result = tryReadFile(path, 2)
    if (result.ok) {
      console.warn(`[store] restored from backup ${path}`)
      return result.data
    }
  }
  return null
}

/** Keeps the last-known-good file from the previous session + one snapshot per day. */
function backUpGoodFile(): void {
  try {
    copyFileSync(storeFile(), backupFile())
    mkdirSync(snapshotDir(), { recursive: true })
    const today = new Date().toISOString().slice(0, 10)
    const snapshot = join(snapshotDir(), `app-store-${today}.json`)
    if (!existsSync(snapshot)) copyFileSync(storeFile(), snapshot)
    for (const old of listSnapshots().slice(MAX_SNAPSHOTS)) rmSync(old, { force: true })
  } catch (err) {
    console.error('[store] backup failed:', err)
  }
}

function load(): StoreData {
  const main = tryReadFile(storeFile(), 10)
  if (main.ok) {
    backUpGoodFile()
    return main.data
  }

  const restored = loadFromBackups()

  if (main.reason === 'unreadable') {
    // The real file exists but we can't read it right now. Never overwrite it:
    // show the backup (or nothing) this session and keep the file intact.
    writesBlocked = true
    console.error('[store] store file unreadable — writes disabled for this session')
    return restored ?? {}
  }

  if (main.reason === 'corrupt') {
    try { copyFileSync(storeFile(), `${storeFile()}.corrupt-${Date.now()}`) } catch { /* ignore */ }
  }
  return restored ?? {}
}

function getCache(): StoreData {
  if (!cache) cache = load()
  return cache
}

function writeAtomic(data: StoreData): void {
  mkdirSync(app.getPath('userData'), { recursive: true })
  const target = storeFile()
  const tmp = `${target}.tmp`
  writeFileSync(tmp, JSON.stringify(data), 'utf8')
  // rename can fail transiently on Windows if another process holds the target
  for (let attempt = 0; ; attempt++) {
    try {
      renameSync(tmp, target)
      return
    } catch (err) {
      if (attempt >= 5) throw err
      sleepSync(50)
    }
  }
}

/** Writes pending changes to disk immediately. Safe to call at any time. */
export function flushStore(): void {
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null }
  if (!cache || writesBlocked) return
  try {
    writeAtomic(cache)
  } catch (err) {
    console.error('[store] write failed:', err)
  }
}

function scheduleFlush(): void {
  if (writesBlocked || flushTimer) return
  flushTimer = setTimeout(flushStore, FLUSH_DELAY_MS)
}

export function getStoreItem(key: string): string | null {
  return getCache()[key] ?? null
}

export function setStoreItem(key: string, value: string): void {
  const data = getCache()
  if (data[key] === value) return
  data[key] = value
  scheduleFlush()
}

export function removeStoreItem(key: string): void {
  const data = getCache()
  if (!(key in data)) return
  delete data[key]
  scheduleFlush()
}
