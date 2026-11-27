import { MAX_PACK_BYTES, OSP_URL } from './osp-source'

export interface StoredPack { hash: string; name: string; source: 'osp' | 'file'; blob: Blob }

/** One selected archive per device, with content identity rather than URL-only identity. */
export class PackStore {
  private mutations: Promise<unknown> = Promise.resolve()
  private async database(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('orbrun.audio', 1)
      let finished = false
      const fail = (error: unknown) => { finished = true; clearTimeout(timer); reject(error) }
      const timer = setTimeout(() => fail(new Error('Audio cache unavailable')), 3000)
      request.onupgradeneeded = () => request.result.createObjectStore('packs')
      request.onsuccess = () => { clearTimeout(timer); if (finished) request.result.close(); else { finished = true; resolve(request.result) } }
      request.onerror = () => fail(request.error)
      request.onblocked = () => fail(new Error('Audio cache is blocked by another tab'))
    })
  }

  private async transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.database()
    return new Promise((resolve, reject) => {
      const tx = db.transaction('packs', mode)
      const request = run(tx.objectStore('packs'))
      const timer = setTimeout(() => tx.abort(), 5000)
      tx.oncomplete = () => { clearTimeout(timer); db.close(); resolve(request.result) }
      tx.onabort = tx.onerror = () => { clearTimeout(timer); db.close(); reject(tx.error ?? new Error('Audio cache failed')) }
    })
  }

  async read(): Promise<StoredPack | undefined> { return this.transaction('readonly', store => store.get('selected')) }
  async write(pack: StoredPack) {
    const write = this.mutations.catch(() => {}).then(() => this.transaction('readwrite', store => store.put(pack, 'selected')))
    this.mutations = write; await write
  }
  async clear() {
    const clear = this.mutations.catch(() => {}).then(() => this.transaction('readwrite', store => store.delete('selected')))
    this.mutations = clear; await clear
  }
}

export async function packHash(blob: Blob): Promise<string> {
  if (!blob.size || blob.size > MAX_PACK_BYTES) throw new Error('Choose a ZIP smaller than 64 MB')
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())), b => b.toString(16).padStart(2, '0')).join('')
}

const DOWNLOAD_IDLE_MS = 30_000
const DOWNLOAD_MAX_MS = 60 * 60_000
const PART_BYTES = 1024 * 1024
const PART_WORKERS = 6
const fetchOSP = (signal: AbortSignal, headers?: HeadersInit) => fetch(OSP_URL, { signal, headers, credentials: 'omit', redirect: 'error' })

async function downloadParts(signal: AbortSignal, progress: (bytes: number) => void): Promise<Blob> {
  const cancel = new AbortController()
  const shared = AbortSignal.any([signal, cancel.signal, AbortSignal.timeout(DOWNLOAD_MAX_MS)])
  try {
    // The full response exposes the size and Last-Modified over CORS even
    // when the origin does not expose Content-Range or ETag.
    const initial = await fetchOSP(AbortSignal.any([shared, AbortSignal.timeout(DOWNLOAD_IDLE_MS)]))
    void initial.body?.cancel().catch(() => {})
    const size = Number(initial.headers.get('content-length'))
    const version = initial.headers.get('last-modified')
    if (initial.status !== 200 || !version || !Number.isSafeInteger(size) || size <= PART_BYTES || size > MAX_PACK_BYTES) throw new Error('OSP ranges unavailable')
    const parts: Blob[] = Array.from({ length: Math.ceil(size / PART_BYTES) })
    let next = 0, downloaded = 0
    const readPart = async (part: number) => {
      const start = part * PART_BYTES, end = Math.min(size, start + PART_BYTES) - 1
      const attempt = new AbortController()
      const request = AbortSignal.any([shared, attempt.signal])
      let timer = setTimeout(() => attempt.abort(), DOWNLOAD_IDLE_MS)
      try {
        const range = await fetchOSP(request, { Range: `bytes=${start}-${end}` })
        const offset = range.headers.get('content-range')
        if (range.status !== 206 || range.headers.get('last-modified') !== version ||
            Number(range.headers.get('content-length')) !== end - start + 1 ||
            (offset && offset !== `bytes ${start}-${end}/${size}`) || !range.body) {
          void range.body?.cancel().catch(() => {})
          throw new Error('OSP range unavailable or archive changed')
        }
        const reader = range.body.getReader()
        const data = new Uint8Array(end - start + 1)
        let count = 0
        try {
          for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            if (!value.byteLength) continue
            clearTimeout(timer)
            timer = setTimeout(() => attempt.abort(), DOWNLOAD_IDLE_MS)
            data.set(value, count)
            count += value.byteLength
          }
        } finally { void reader.cancel().catch(() => {}); reader.releaseLock() }
        if (count !== data.length) throw new Error('Incomplete OSP range')
        return new Blob([data])
      } finally { clearTimeout(timer) }
    }
    // Prove range support first. A server that ignores Range gets only one
    // probe, not several simultaneous full downloads.
    parts[0] = await readPart(next++)
    progress(downloaded = parts[0].size)
    const worker = async () => {
      while (next < parts.length) {
        const part = next++
        try { parts[part] = await readPart(part) }
        catch (error) {
          shared.throwIfAborted()
          if (error instanceof Error && error.message === 'OSP range unavailable or archive changed') throw error
          parts[part] = await readPart(part)
        }
        progress(downloaded += parts[part].size)
      }
    }
    await Promise.all(Array.from({ length: PART_WORKERS }, worker))
    return new Blob(parts, { type: 'application/zip' })
  } finally { cancel.abort() }
}

/** No credentials or redirects; enforce limits even without Content-Length. */
export async function downloadOSP(signal: AbortSignal, progress: (bytes: number) => void): Promise<Blob> {
  if (import.meta.env.VITE_ZH_DEMO_OSP === '1') {
    try { return await downloadParts(signal, progress) }
    catch { signal.throwIfAborted(); progress(0) }
  }
  return readDownload(signal, progress)
}

async function readDownload(signal: AbortSignal, progress: (bytes: number) => void): Promise<Blob> {
  const idle = new AbortController()
  const requestSignal = AbortSignal.any([signal, idle.signal])
  let timer: ReturnType<typeof setTimeout>
  const touch = () => { clearTimeout(timer); timer = setTimeout(() => idle.abort(), DOWNLOAD_IDLE_MS) }
  timer = setTimeout(() => idle.abort(), DOWNLOAD_IDLE_MS)
  const deadline = setTimeout(() => idle.abort(), DOWNLOAD_MAX_MS)
  try {
    const response = await fetchOSP(requestSignal)
    if (response.status !== 200 || !response.body || !/^(application\/(zip|x-zip-compressed|octet-stream))(?:;|$)/i.test(response.headers.get('content-type') ?? '')) {
      void response.body?.cancel().catch(() => {})
      throw new Error(`OSP download failed (${response.status})`)
    }
    const length = Number(response.headers.get('content-length'))
    if (length > MAX_PACK_BYTES) {
      void response.body.cancel().catch(() => {})
      throw new Error('Sound pack exceeds 64 MB')
    }
    touch()
    const reader = response.body.getReader()
    const chunks: ArrayBuffer[] = []
    let total = 0
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (!value.byteLength) continue
        touch()
        total += value.byteLength
        if (total > MAX_PACK_BYTES) throw new Error('Sound pack exceeds 64 MB')
        chunks.push(Uint8Array.from(value).buffer)
        progress(total)
      }
    } finally { void reader.cancel().catch(() => {}); reader.releaseLock() }
    if (!total || (length > 0 && !response.headers.get('content-encoding') && total !== length)) {
      throw new Error('OSP download was incomplete. Try again or import the ZIP.')
    }
    return new Blob(chunks, { type: 'application/zip' })
  } catch (error) {
    signal.throwIfAborted()
    if (idle.signal.aborted) throw new Error('OSP download timed out. Try again or import the ZIP.')
    if (error instanceof TypeError) throw new Error('Could not download OSP. Check your connection or import the ZIP.')
    throw error
  } finally { clearTimeout(timer); clearTimeout(deadline) }
}
