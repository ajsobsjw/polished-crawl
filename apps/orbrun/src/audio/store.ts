import { MAX_PACK_BYTES, OSP_DEMO_PATH, OSP_URL } from './osp-source'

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

/** No credentials or redirects; enforce limits even without Content-Length. */
export async function downloadOSP(signal: AbortSignal, progress: (bytes: number) => void): Promise<Blob> {
  if (import.meta.env.VITE_ZH_DEMO_OSP === '1') {
    try { return await readDownload(OSP_DEMO_PATH, signal, progress) }
    catch { signal.throwIfAborted(); progress(0) }
  }
  return readDownload(OSP_URL, signal, progress)
}

async function readDownload(url: string, signal: AbortSignal, progress: (bytes: number) => void): Promise<Blob> {
  const idle = new AbortController()
  const requestSignal = AbortSignal.any([signal, idle.signal])
  let timer: ReturnType<typeof setTimeout>
  const touch = () => { clearTimeout(timer); timer = setTimeout(() => idle.abort(), DOWNLOAD_IDLE_MS) }
  timer = setTimeout(() => idle.abort(), DOWNLOAD_IDLE_MS)
  const deadline = setTimeout(() => idle.abort(), DOWNLOAD_MAX_MS)
  try {
    const response = await fetch(url, { signal: requestSignal, credentials: 'omit', redirect: 'error' })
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
