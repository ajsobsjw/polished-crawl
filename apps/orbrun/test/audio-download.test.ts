import { afterEach, expect, it, vi } from 'vitest'
import { downloadOSP } from '../src/audio/store'
import { MAX_PACK_BYTES, OSP_DEMO_PATH, OSP_URL } from '../src/audio/osp-source'
import { serveOSP } from '../worker/zh-demo'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

it('falls back to CNC when the demo relay is unavailable', async () => {
  vi.stubEnv('VITE_ZH_DEMO_OSP', '1')
  const fetcher = vi.fn().mockResolvedValueOnce(new Response('Unavailable', { status: 502 }))
    .mockResolvedValueOnce(new Response(new Uint8Array([1, 2]), { headers: { 'content-type': 'application/zip' } }))
  vi.stubGlobal('fetch', fetcher)
  const pack = await downloadOSP(new AbortController().signal, () => {})
  expect(pack.size).toBe(2)
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([OSP_DEMO_PATH, OSP_URL])
})

it('allows a slow transfer to exceed two minutes as long as bytes still arrive', async () => {
  vi.useFakeTimers()
  let stream!: ReadableStreamDefaultController<Uint8Array>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(new ReadableStream({ start: c => { stream = c } }),
    { headers: { 'content-type': 'application/zip', 'content-length': '6' } })))
  const progress = vi.fn()
  const pack = downloadOSP(new AbortController().signal, progress)
  for (let i = 0; i < 6; i++) {
    await vi.advanceTimersByTimeAsync(25_000)
    stream.enqueue(new Uint8Array([i]))
  }
  stream.close()
  expect((await pack).size).toBe(6)
  expect(progress).toHaveBeenLastCalledWith(6)
})

it('aborts a stalled request and reports a download timeout', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', vi.fn((_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })))
  const check = expect(downloadOSP(new AbortController().signal, () => {})).rejects.toThrow('download timed out')
  await vi.advanceTimersByTimeAsync(30_000)
  await check
})

it('relays only the fixed ZIP and rejects oversized or incomplete upstream bodies', async () => {
  const req = new Request(`https://demo.test${OSP_DEMO_PATH}?url=https://other.test`, { headers: { Authorization: 'private' } })
  const zipped = (size: number) => new Response(new Uint8Array([1, 2]), { headers: { 'content-type': 'application/zip', 'content-length': String(size) } })
  const upstream = vi.fn<typeof fetch>().mockResolvedValueOnce(zipped(2)).mockResolvedValueOnce(zipped(MAX_PACK_BYTES + 1)).mockResolvedValueOnce(zipped(3))
  const response = await serveOSP(req, upstream)
  expect(await response.arrayBuffer()).toEqual(new Uint8Array([1, 2]).buffer)
  expect(upstream).toHaveBeenCalledWith(OSP_URL, expect.objectContaining({ redirect: 'error' }))
  expect(upstream.mock.calls[0][1]?.headers).toEqual({ 'Accept-Encoding': 'identity' })
  expect((await serveOSP(req, upstream)).status).toBe(502)
  await expect((await serveOSP(req, upstream)).arrayBuffer()).rejects.toThrow('Incomplete')
})
